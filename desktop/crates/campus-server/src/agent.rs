//! `/__campus/agent`: the student's own Claude Code and Codex, read-only over
//! the opened vault, a model running on this computer, and dictation. docs/desktop/AGENTES.md is the contract.
//!
//! Mounted next to the Vault API behind the same gate (`api::admit`). A run
//! starts only from a POST, names a vault by session id (never a path), and is
//! bounded in time and output. Reads are by long polling because the desktop's
//! custom protocol does not stream.

use std::collections::{HashMap, HashSet};
use std::io::Write;
use std::path::PathBuf;
use std::process::ChildStdin;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

use campus_core::VaultSessions;
use campus_core::errors::ErrorCode;
use campus_core::sessions::{home_dir, random_token};
use serde_json::{Map, Value, json};

use crate::api::{ApiOptions, Request, Response, admit, json_response, refusal};

mod cli;
mod dictation;
mod events;
mod local;
mod paint;
pub(crate) mod process;

use cli::{Cli, Reach};
use events::EventLog;
pub use paint::{Painter, prompt};
use process::{End, Limits, Running};
pub use process::{hold_termination_signals, on_termination};

pub const PREFIX: &str = "/__campus/agent";

const MAX_PROMPT: usize = 200_000;
/// All the text one run may put in the page.
const MAX_TEXT: usize = 2_000_000;
const MAX_EVENTS: usize = 50_000;
/// Finished jobs stay readable this long, for a page that polls late.
const KEEP_FINISHED: Duration = Duration::from_secs(600);

#[derive(Debug, Clone)]
pub struct AgentConfig {
    pub home: PathBuf,
    pub cli_dirs: Vec<PathBuf>,
    /// The dictation helper, if this build has one.
    pub helper: Option<PathBuf>,
    /// Where a model on this computer would be listening.
    pub local: Vec<local::Server>,
    pub run_wall: Duration,
    pub dictation_wall: Duration,
    /// After `stop`, how long the last transcript may take.
    pub finish_wall: Duration,
    /// A job nobody reads is stopped: a closed page must not leave the
    /// microphone open, nor spend quota on an answer no one will see.
    pub run_unread: Duration,
    pub dictation_unread: Duration,
    pub poll_wait: Duration,
    pub grace: Duration,
}

impl AgentConfig {
    pub fn new(home: PathBuf, cli_dirs: Vec<PathBuf>, helper: Option<PathBuf>) -> Self {
        Self {
            home,
            cli_dirs,
            helper,
            local: local::known(),
            run_wall: Duration::from_secs(600),
            // The helper stops by itself at 10 minutes and still has to transcribe.
            dictation_wall: Duration::from_secs(720),
            finish_wall: Duration::from_secs(90),
            run_unread: Duration::from_secs(120),
            dictation_unread: Duration::from_secs(15),
            poll_wait: Duration::from_secs(20),
            grace: Duration::from_secs(2),
        }
    }

    pub fn from_env() -> Self {
        let home = home_dir();
        // Next to our own executable, which is where the bundle puts it.
        let helper = std::env::current_exe()
            .ok()
            .filter(|_| cfg!(target_os = "macos"))
            .and_then(|exe| Some(exe.canonicalize().ok()?.parent()?.join(dictation::HELPER)))
            .filter(|p| p.is_file());
        let dirs = cli::known_dirs(&home);
        Self::new(home, dirs, helper)
    }
}

/// What may not run twice at once.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Slot {
    Vault(PathBuf),
    Microphone,
}

struct Job {
    slot: Slot,
    log: EventLog,
    interrupt: Mutex<Option<&'static str>>,
    stopped: Mutex<Option<Instant>>,
    /// Dictation only: where `stop` is written.
    stdin: Mutex<Option<ChildStdin>>,
}

impl Job {
    fn interrupt(&self, reason: &'static str) {
        self.interrupt
            .lock()
            .expect("job lock")
            .get_or_insert(reason);
    }

    fn interrupted(&self, unread: Duration, finish: Duration) -> Option<&'static str> {
        if let Some(reason) = *self.interrupt.lock().expect("job lock") {
            return Some(reason);
        }
        if self.log.unread_for() > unread {
            return Some("abandoned");
        }
        let stopped = *self.stopped.lock().expect("job lock");
        stopped
            .filter(|at| at.elapsed() > finish)
            .map(|_| "timeout")
    }

    fn finish(&self, ok: bool, reason: &str) {
        self.log
            .finish(json!({ "type": "done", "ok": ok, "reason": reason }));
    }
}

#[derive(Default)]
struct Jobs {
    by_id: HashMap<String, Arc<Job>>,
    closing: bool,
}

/// What `--version` said, for one build of one CLI.
#[derive(Clone)]
struct Probe {
    version: Option<String>,
    features_off: Vec<&'static str>,
    /// Codex only: what to turn off as well when it goes out to the web.
    hands: Vec<&'static str>,
}

type ProbeKey = (PathBuf, Option<SystemTime>);

pub struct Agent {
    config: AgentConfig,
    jobs: Mutex<Jobs>,
    probes: Mutex<HashMap<ProbeKey, Probe>>,
    local: Arc<Mutex<local::Sessions>>,
    /// The conversations that have been out to the web.
    on_the_web: Arc<Mutex<HashSet<String>>>,
}

struct Refused(u16, &'static str, &'static str);

const NO_WEB: Refused = Refused(409, "web_unavailable", "this one cannot go out to the web");
const LOST: Refused = Refused(
    409,
    "session_lost",
    "that conversation is not here any more",
);
const UNAVAILABLE: Refused = Refused(409, "agent_unavailable", "that CLI is not installed");

impl Agent {
    pub fn new(config: AgentConfig) -> Self {
        Self {
            config,
            jobs: Mutex::default(),
            probes: Mutex::default(),
            local: Arc::default(),
            on_the_web: Arc::default(),
        }
    }

    /// Kill every child and wait for it. For app exit; nothing starts after.
    pub fn shutdown(&self) {
        let running: Vec<Arc<Job>> = {
            let mut jobs = self.jobs.lock().expect("jobs lock");
            jobs.closing = true;
            jobs.by_id.values().cloned().collect()
        };
        for job in &running {
            job.interrupt("shutdown");
        }
        let deadline = Instant::now() + self.config.grace + Duration::from_secs(1);
        for job in &running {
            job.log
                .wait_finished(deadline.saturating_duration_since(Instant::now()));
        }
    }

    fn cli_command(&self, program: &std::path::Path) -> std::process::Command {
        let path = cli::child_path(&self.config.cli_dirs);
        let mut cmd = process::command(program, &self.config.home, &path);
        cmd.env("TERM", "dumb")
            // The vault may hold a repository someone else made, and git runs
            // programs named in its config. No answer here needs git.
            .env("GIT_DIR", "/var/empty")
            .env("DISABLE_AUTOUPDATER", "1");
        cmd
    }

    /// Where the CLI is and what it says it is. Asked once per installed build.
    fn probe(&self, cli: Cli) -> Option<(PathBuf, Probe)> {
        let program = cli::find(cli, &self.config.cli_dirs)?;
        let real = program.canonicalize().ok()?;
        let modified = real.metadata().and_then(|m| m.modified()).ok();
        let key = (real, modified);
        if let Some(known) = self.probes.lock().expect("probes lock").get(&key) {
            return Some((program, known.clone()));
        }
        let ask = |args: &[&str]| {
            let mut cmd = self.cli_command(&program);
            cmd.args(args).current_dir("/");
            process::capture(cmd, b"", Duration::from_secs(10))
        };
        let version = cli::version_number(&ask(&["--version"])?);
        let (features_off, hands) = match cli {
            Cli::Claude => (vec![], vec![]),
            // Not knowing what to turn off is a reason not to run it.
            Cli::Codex => cli::codex_features(&ask(&["features", "list"])?),
        };
        let probe = Probe {
            version,
            features_off,
            hands,
        };
        self.probes
            .lock()
            .expect("probes lock")
            .insert(key, probe.clone());
        Some((program, probe))
    }

    fn status(&self) -> Value {
        let cli = |which| match self.probe(which) {
            Some((_, p)) => json!({ "available": true, "version": p.version }),
            None => json!({ "available": false, "version": null }),
        };
        std::thread::scope(|s| {
            let claude = s.spawn(|| cli(Cli::Claude));
            let codex = s.spawn(|| cli(Cli::Codex));
            let local = s.spawn(|| local::models(&self.config.local));
            let dictation = dictation::status(self.config.helper.as_deref(), &self.config.home);
            let models = local.join().unwrap_or_default();
            json!({
                "agents": {
                    "claude": claude.join().unwrap_or(Value::Null),
                    "codex": codex.join().unwrap_or(Value::Null),
                    "local": {
                        "available": !models.is_empty(), "version": null, "models": models,
                    },
                },
                "dictation": dictation,
            })
        })
    }

    /// Take the slot, or say who has it. The job is registered before anything
    /// is spawned, so two requests cannot both win.
    fn claim(&self, slot: Slot, busy: Refused) -> Result<(String, Arc<Job>), Refused> {
        let mut jobs = self.jobs.lock().expect("jobs lock");
        if jobs.closing {
            return Err(Refused(503, "closing", "Campus is closing"));
        }
        jobs.by_id.retain(|_, j| {
            j.log
                .finished_at()
                .is_none_or(|at| at.elapsed() < KEEP_FINISHED)
        });
        if jobs
            .by_id
            .values()
            .any(|j| j.slot == slot && j.log.finished_at().is_none())
        {
            return Err(busy);
        }
        let id = random_token(16);
        let job = Arc::new(Job {
            slot,
            log: EventLog::default(),
            interrupt: Mutex::default(),
            stopped: Mutex::default(),
            stdin: Mutex::default(),
        });
        jobs.by_id.insert(id.clone(), job.clone());
        Ok((id, job))
    }

    fn job(&self, id: &str, dictation: bool) -> Option<Arc<Job>> {
        let jobs = self.jobs.lock().expect("jobs lock");
        jobs.by_id
            .get(id)
            .filter(|j| (j.slot == Slot::Microphone) == dictation)
            .cloned()
    }

    /// Where a run that goes out to the web works from: always the same one, because
    /// Claude looks a conversation up by its directory, and with nothing in it.
    fn empty_dir(&self) -> Option<PathBuf> {
        let caches = if cfg!(target_os = "macos") {
            "Library/Caches/ar.campus.desktop"
        } else {
            ".cache/campus"
        };
        let dir = self.config.home.join(caches).join("investigar");
        std::fs::create_dir_all(&dir).ok()?;
        let nothing = std::fs::read_dir(&dir).ok()?.next().is_none();
        nothing.then_some(dir)
    }

    fn run(
        &self,
        cli: Cli,
        reach: Reach,
        vault: PathBuf,
        prompt: String,
        model: Option<&str>,
        resume: Option<&str>,
    ) -> Result<String, Refused> {
        // Codex finds a conversation from any directory: one that read the notes cannot go
        // on with the web at hand, nor the other way round.
        let web = reach == Reach::Web;
        if resume.is_some_and(|id| self.on_the_web.lock().expect("web lock").contains(id) != web) {
            return Err(LOST);
        }
        let (program, probe) = self.probe(cli).ok_or(UNAVAILABLE)?;
        let mut off = probe.features_off;
        let dir = match reach {
            Reach::Folder => vault.clone(),
            Reach::Web => {
                if cli == Cli::Codex && !probe.hands.contains(&"shell_tool") {
                    return Err(NO_WEB);
                }
                off.extend(probe.hands);
                self.empty_dir().ok_or(NO_WEB)?
            }
        };
        let (id, job) = self.claim(
            Slot::Vault(vault.clone()),
            Refused(
                409,
                "run_in_progress",
                "a run is already going in this vault",
            ),
        )?;
        let mut cmd = self.cli_command(&program);
        cmd.args(cli::arguments(cli, reach, &dir, model, resume, &off))
            .current_dir(&dir);
        let limits = Limits {
            wall: self.config.run_wall,
            line_bytes: 4 << 20,
            total_bytes: 64 << 20,
            grace: self.config.grace,
        };
        let Ok((running, mut stdin)) = Running::spawn(cmd, limits) else {
            job.finish(false, "failed");
            return Err(UNAVAILABLE);
        };
        // On its own thread: a child that never reads must not hang us. It
        // ends when the child does.
        std::thread::spawn(move || stdin.write_all(prompt.as_bytes()));
        let (config, on_the_web) = (self.config.clone(), self.on_the_web.clone());
        std::thread::spawn(move || {
            let mut reader = cli::Reader::new(cli, &vault);
            let (mut count, mut bytes) = (0usize, 0usize);
            let end = running.supervise(
                &|| job.interrupted(config.run_unread, config.finish_wall),
                &mut |line| {
                    for event in reader.read(line) {
                        count += 1;
                        bytes += event["text"].as_str().map_or(0, str::len);
                        if count > MAX_EVENTS || bytes > MAX_TEXT {
                            return Some("output_limit");
                        }
                        if web && let Some(id) = event["sessionId"].as_str() {
                            on_the_web.lock().expect("web lock").insert(id.to_owned());
                        }
                        job.log.push(event);
                    }
                    None
                },
            );
            match end {
                End::Exited { ok: true, .. } if reader.completed => job.finish(true, "completed"),
                End::Exited { stderr, .. } => {
                    job.log.push(reader.failure(&stderr));
                    job.finish(false, "failed");
                }
                End::Stopped(reason) => {
                    if reason != "cancelled" {
                        job.log
                            .push(json!({ "type": "error", "code": reason, "message": "" }));
                    }
                    job.finish(false, reason);
                }
            }
        });
        Ok(id)
    }

    /// The same conversation as with a program, with whatever answers on this computer.
    /// It is given what it needs in the prompt: it has no hands to read the vault.
    fn run_local(
        &self,
        vault: PathBuf,
        prompt: &str,
        model: Option<&str>,
        resume: Option<&str>,
    ) -> Result<String, Refused> {
        const NONE: Refused = Refused(
            409,
            "local_unavailable",
            "no model is running on this computer",
        );
        let listed = |id: &Value| id["id"].as_str().map(str::to_owned);
        let model = match model {
            Some(id) => id.to_owned(),
            None => local::models(&self.config.local)
                .first()
                .and_then(listed)
                .ok_or(NONE)?,
        };
        let Some((server, name)) = local::find(&self.config.local, &model) else {
            return Err(NONE);
        };
        let mut messages = match resume {
            None => vec![],
            Some(id) => self.local.lock().expect("local lock").of(id).ok_or(LOST)?,
        };
        local::ask(&mut messages, prompt);
        local::trim(&mut messages);
        let (id, job) = self.claim(
            Slot::Vault(vault),
            Refused(
                409,
                "run_in_progress",
                "a run is already going in this vault",
            ),
        )?;
        let session = resume.map_or_else(random_uuid, str::to_owned);
        job.log
            .push(json!({ "type": "session", "sessionId": session }));
        let (server, name) = (server.clone(), name.to_owned());
        let (config, sessions) = (self.config.clone(), self.local.clone());
        std::thread::spawn(move || {
            let started = Instant::now();
            let stop = || {
                job.interrupted(config.run_unread, config.finish_wall)
                    .or_else(|| (started.elapsed() > config.run_wall).then_some("timeout"))
            };
            let mut said = String::new();
            let end = local::chat(&server, &name, &messages, &stop, &mut |text| {
                said.push_str(text);
                job.log.push(json!({ "type": "text", "text": text }));
                (said.len() > MAX_TEXT).then_some("output_limit")
            });
            // Also what was cut short, or never answered: the page goes on from there.
            if !said.is_empty() {
                messages.push(json!({ "role": "assistant", "content": said }));
            }
            sessions
                .lock()
                .expect("local lock")
                .keep(&session, messages);
            let error = |code: &str, message: &str| {
                job.log
                    .push(json!({ "type": "error", "code": code, "message": message }));
            };
            match end {
                local::End::Completed => job.finish(true, "completed"),
                local::End::Failed(code, message) => {
                    error(code, &message.chars().take(500).collect::<String>());
                    job.finish(false, "failed");
                }
                local::End::Stopped(reason) => {
                    if reason != "cancelled" {
                        error(reason, "");
                    }
                    job.finish(false, reason);
                }
            }
        });
        Ok(id)
    }

    fn dictate(&self, engine: &str, locale: &str) -> Result<String, Refused> {
        const MISSING: Refused = Refused(
            409,
            "dictation_unavailable",
            "this build has no dictation helper",
        );
        let helper = self.config.helper.as_deref().ok_or(MISSING)?;
        let (id, job) = self.claim(
            Slot::Microphone,
            Refused(409, "dictation_in_progress", "already dictating"),
        )?;
        let cmd = dictation::command(helper, &self.config.home, &["record", engine, locale]);
        let limits = Limits {
            wall: self.config.dictation_wall,
            line_bytes: 1 << 20,
            total_bytes: 64 << 20,
            grace: self.config.grace,
        };
        let Ok((running, stdin)) = Running::spawn(cmd, limits) else {
            job.finish(false, "failed");
            return Err(MISSING);
        };
        // Kept open: the helper takes a closed stdin as "Campus died" and
        // lets go of the microphone.
        *job.stdin.lock().expect("job lock") = Some(stdin);
        let config = self.config.clone();
        std::thread::spawn(move || {
            let (mut transcribed, mut failed) = (false, false);
            let end = running.supervise(
                &|| job.interrupted(config.dictation_unread, config.finish_wall),
                &mut |line| {
                    match dictation::read(line) {
                        dictation::Said::Latest(e) => job.log.push_latest(e),
                        dictation::Said::Event(e) => job.log.push(e),
                        dictation::Said::Final(e) => {
                            transcribed = true;
                            job.log.push(e);
                        }
                        dictation::Said::Error(e) => {
                            failed = true;
                            job.log.push(e);
                        }
                        dictation::Said::Nothing => {}
                    }
                    None
                },
            );
            job.stdin.lock().expect("job lock").take();
            let error = |code| job.log.push(json!({ "type": "error", "code": code }));
            match end {
                End::Exited { .. } if transcribed && !failed => job.finish(true, "completed"),
                End::Exited { .. } => {
                    if !failed {
                        error("dictation_failed");
                    }
                    job.finish(false, "failed");
                }
                End::Stopped(reason) => {
                    if reason != "cancelled" {
                        error(reason);
                    }
                    job.finish(false, reason);
                }
            }
        });
        Ok(id)
    }

    fn set_key(&self, key: Option<&str>) -> bool {
        let Some(helper) = self.config.helper.as_deref() else {
            return false;
        };
        let action = if key.is_some() {
            "key-set"
        } else {
            "key-delete"
        };
        let cmd = dictation::command(helper, &self.config.home, &[action]);
        process::capture(
            cmd,
            key.unwrap_or("").as_bytes(),
            // The Keychain may be locked and asking for the password.
            Duration::from_secs(60),
        )
        .is_some()
    }
}

/// A version 4 UUID, which is how the programs name theirs.
fn random_uuid() -> String {
    let mut hex: Vec<char> = random_token(48)
        .bytes()
        .map(|b| char::from(b"0123456789abcdef"[usize::from(b & 15)]))
        .take(32)
        .collect();
    hex[12] = '4';
    hex[16] = 'a';
    let part = |from: usize, to: usize| hex[from..to].iter().collect::<String>();
    [
        part(0, 8),
        part(8, 12),
        part(12, 16),
        part(16, 20),
        part(20, 32),
    ]
    .join("-")
}

enum Route<'a> {
    Status,
    Run,
    Poll { id: &'a str, dictation: bool },
    Cancel { id: &'a str, dictation: bool },
    Dictate,
    Stop(&'a str),
    KeyPut,
    KeyDelete,
}

/// `Err` is the status to refuse with: 404 for no such endpoint, 405 for a
/// real one asked with the wrong verb.
fn route<'a>(method: &str, path: &'a str) -> Result<Route<'a>, u16> {
    let rest = path.strip_prefix(PREFIX).and_then(|r| r.strip_prefix('/'));
    let segments: Vec<&str> = rest.ok_or(404u16)?.split('/').collect();
    let (verb, route) = match segments[..] {
        ["status"] => ("GET", Route::Status),
        ["run"] => ("POST", Route::Run),
        ["dictation", "start"] => ("POST", Route::Dictate),
        ["groq-key"] if method == "DELETE" => ("DELETE", Route::KeyDelete),
        ["groq-key"] => ("PUT", Route::KeyPut),
        [kind @ ("run" | "dictation"), id] => {
            let dictation = kind == "dictation";
            ("GET", Route::Poll { id, dictation })
        }
        [kind @ ("run" | "dictation"), id, "cancel"] => {
            let dictation = kind == "dictation";
            ("POST", Route::Cancel { id, dictation })
        }
        ["dictation", id, "stop"] => ("POST", Route::Stop(id)),
        _ => return Err(404),
    };
    if method == verb { Ok(route) } else { Err(405) }
}

fn after(url: &str) -> Option<u64> {
    let query = url.split_once('?').map_or("", |(_, q)| q);
    match query.split('&').find_map(|p| p.strip_prefix("after=")) {
        None => Some(0),
        Some(n) => n.parse().ok(),
    }
}

/// Handle one request. Blocks up to `poll_wait` on a long poll, so callers
/// give each request its own thread.
pub fn handle(
    req: &Request,
    sessions: &VaultSessions,
    options: &ApiOptions,
    agent: &Agent,
) -> Response {
    let echo = match admit(req, options, "GET, POST, PUT, DELETE") {
        Ok(echo) => echo,
        Err(answer) => return answer,
    };
    let reply = |status: u16, value: Value| json_response(status, &value, echo);
    let refuse = |Refused(status, code, error): Refused| {
        reply(status, json!({ "ok": false, "code": code, "error": error }))
    };
    let bad = |error| refuse(Refused(400, "bad_request", error));

    let route = match route(&req.method, req.path()) {
        Ok(route) => route,
        Err(405) => return refusal(405, ErrorCode::BadRequest, "method not allowed", echo),
        Err(status) => return refusal(status, ErrorCode::BadRequest, "unknown endpoint", echo),
    };
    let payload: Map<String, Value> = if req.body.is_empty() {
        Map::new()
    } else {
        match serde_json::from_slice(&req.body) {
            Ok(Value::Object(m)) => m,
            Ok(_) => Map::new(),
            Err(_) => return bad("invalid JSON"),
        }
    };
    let text = |name: &str| payload.get(name).and_then(Value::as_str);
    let unknown = || refuse(Refused(404, "unknown_run", "unknown run"));

    match route {
        Route::Status => reply(200, agent.status()),
        Route::Run => {
            let local = text("agent") == Some("local");
            let cli = text("agent").and_then(Cli::parse);
            if !local && cli.is_none() {
                return bad("agent must be claude, codex or local");
            }
            let prompt = match text("prompt") {
                Some(p) if p.trim().is_empty() => return bad("prompt required"),
                Some(p) if p.len() > MAX_PROMPT => {
                    return refuse(Refused(413, "prompt_too_long", "prompt too long"));
                }
                Some(p) => p.to_owned(),
                None => return bad("prompt required"),
            };
            let model = match payload.get("model") {
                None | Some(Value::Null) => None,
                Some(Value::String(id)) if cli::is_model_id(id) => Some(id.as_str()),
                Some(Value::String(id)) if local && local::is_model_id(id) => Some(id.as_str()),
                Some(_) => return bad("model must be a model id"),
            };
            let resume = match payload.get("resume") {
                None | Some(Value::Null) => None,
                Some(Value::String(id)) if cli::is_session_id(id) => Some(id.as_str()),
                Some(_) => return bad("resume must be a session id"),
            };
            let reach = match payload.get("web") {
                None | Some(Value::Null | Value::Bool(false)) => Reach::Folder,
                Some(Value::Bool(true)) => Reach::Web,
                Some(_) => return bad("web must be true or false"),
            };
            let Some(repo) = text("vault").and_then(|id| sessions.get(id)) else {
                return refuse(Refused(404, "unknown_vault", "unknown vault"));
            };
            // The vault was resolved when it was opened. If that path leads
            // somewhere else now, it is not the folder the student chose.
            let root = repo.root().to_path_buf();
            if campus_core::fs::realpath(&root).ok().as_ref() != Some(&root) || !root.is_dir() {
                return refuse(Refused(
                    404,
                    "root_unreadable",
                    "vault root is not readable",
                ));
            }
            let started = match cli {
                Some(cli) => agent.run(cli, reach, root, prompt, model, resume),
                None if reach == Reach::Web => Err(NO_WEB),
                None => agent.run_local(root, &prompt, model, resume),
            };
            match started {
                Ok(id) => reply(200, json!({ "runId": id })),
                Err(refused) => refuse(refused),
            }
        }
        Route::Poll { id, dictation } => {
            let Some(after) = after(&req.url) else {
                return bad("after must be a number");
            };
            let Some(job) = agent.job(id, dictation) else {
                return unknown();
            };
            let (events, done) = job.log.poll(after, agent.config.poll_wait);
            reply(200, json!({ "events": events, "done": done }))
        }
        Route::Cancel { id, dictation } => {
            let Some(job) = agent.job(id, dictation) else {
                return unknown();
            };
            job.interrupt("cancelled");
            // Answer once it is true: the process is gone, the microphone free.
            job.log
                .wait_finished(agent.config.grace + Duration::from_secs(1));
            reply(200, json!({ "ok": true }))
        }
        Route::Dictate => {
            let Some(engine @ ("local" | "groq")) = text("engine") else {
                return bad("engine must be local or groq");
            };
            let locale = text("locale").unwrap_or("es-AR");
            if !dictation::is_locale(locale) {
                return bad("locale must be a language tag");
            }
            match agent.dictate(engine, locale) {
                Ok(id) => reply(200, json!({ "id": id })),
                Err(refused) => refuse(refused),
            }
        }
        Route::Stop(id) => {
            let Some(job) = agent.job(id, true) else {
                return unknown();
            };
            job.stopped
                .lock()
                .expect("job lock")
                .get_or_insert_with(Instant::now);
            if let Some(stdin) = job.stdin.lock().expect("job lock").as_mut() {
                let _ = stdin.write_all(b"stop\n");
            }
            reply(200, json!({ "ok": true }))
        }
        Route::KeyPut | Route::KeyDelete => {
            let key = match route {
                Route::KeyPut => match text("key").map(str::trim) {
                    Some(key) if dictation::is_key(key) => Some(key),
                    _ => return bad("key is not valid"),
                },
                _ => None,
            };
            if agent.set_key(key) {
                reply(200, json!({ "ok": true }))
            } else {
                refuse(Refused(500, "keychain_failed", "the Keychain refused"))
            }
        }
    }
}

#[cfg(all(test, unix))]
mod tests;
