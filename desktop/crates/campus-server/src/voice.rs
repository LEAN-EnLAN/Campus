//! `/__campus/voice`: a script for two, said out loud on this computer and kept in the
//! student's folder.
//!
//! The Mac's own voices work from the first minute. Ana and Leo, who sound like people
//! from here, need a model that is brought once, when the student asks for it. What is
//! said never leaves the computer: whoever says it runs without a network.
//! With scenes it is a film as well (`film`). docs/desktop/AUDIO.md is the contract.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use campus_core::VaultSessions;
use campus_core::errors::ErrorCode;
use campus_core::repo::VaultRepository;
use campus_core::sessions::home_dir;
use serde_json::{Value, json};

use crate::agent::Painter;
use crate::agent::process::{self, End, Limits, Running};
use crate::api::{ApiOptions, Request, Response, admit, json_response, refusal};

pub mod film;

use film::{Commons, Picture, Scene};

pub const PREFIX: &str = "/__campus/voice";
pub const HELPER: &str = "campus-voice";
/// Where recordings go, in the student's folder.
pub const FOLDER: &str = "Audios";

const MOST_LINES: usize = 400;
const MOST_TEXT: usize = 600;
/// One line is a few seconds of work; the first ever also prepares the graphics card.
const LINE_WALL: Duration = Duration::from_secs(180);
const BRING_WALL: Duration = Duration::from_secs(6 * 3600);
const TRIES: usize = 3;
/// Times in a row the download may give nothing before it is said that there is no network.
const DRY: usize = 3;
/// How long what is running may take to end once it is told to.
const END_WALL: Duration = Duration::from_secs(3);

/// One file of Ana and Leo's voices, exactly this one and no other.
#[derive(Debug, Clone)]
pub struct Part {
    pub name: &'static str,
    pub url: String,
    pub size: u64,
    pub sha256: String,
}

const ENGINE: &str = "motor.tar.gz";
const ENGINE_DIR: &str = "motor";
/// The engine while it is unpacked.
const OPENING: &str = "motor.part";
/// In the engine's folder: the SHA-256 of what it came in, which says which one it is.
const ENGINE_MARK: &str = "campus-version";
const SPEECH: &str = "habla.gguf";
const SOUND: &str = "sonido.gguf";
const PEOPLE: [(&str, &[u8]); 2] = [
    (
        "ana.wav",
        include_bytes!("../../../native/voice/people/ana.wav"),
    ),
    (
        "leo.wav",
        include_bytes!("../../../native/voice/people/leo.wav"),
    ),
];

/// llama.cpp's own build (MIT) and Chatterbox Multilingual (Resemble AI, MIT), pinned.
fn parts() -> Vec<Part> {
    let model = "https://huggingface.co/ggml-org/chatterbox-GGUF/resolve/a5c19d4a1377a265a3488d13d9ef53314cc06e81";
    let part = |name, url: String, size, sha256: &str| Part {
        name,
        url,
        size,
        sha256: sha256.into(),
    };
    vec![
        part(
            ENGINE,
            "https://github.com/ggml-org/llama.cpp/releases/download/b13368/llama-b13368-bin-macos-arm64.tar.gz".into(),
            17_629_551,
            "615d610946ca893197d29d6fe4fced29db4a65aafc06c6883617902cdf8b066c",
        ),
        part(
            SPEECH,
            format!("{model}/chatterbox-Q8_0.gguf"),
            558_520_640,
            "8fb23a4008577f4fab96083b04da83789934624b0675aafeb7ed72c2bfa5f8d5",
        ),
        part(
            SOUND,
            format!("{model}/mmproj-chatterbox-F16.gguf"),
            595_185_120,
            "e2bc7506753d8f4ad6f66afe8fb27fdea4256c9a88a37386303e97e0c4a9f492",
        ),
    ]
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Line {
    who: usize,
    text: String,
}

#[derive(Debug, Clone, Default)]
struct Job {
    id: u64,
    vault: String,
    title: String,
    done: usize,
    total: usize,
    /// Where it is in the folder, once it is.
    path: Option<String>,
    seconds: f64,
    marks: Vec<f64>,
    /// How much of the film is drawn, once its turn comes.
    drawing: Option<f64>,
    pictures: Vec<Picture>,
    problem: Option<&'static str>,
}

#[derive(Default)]
struct State {
    job: Option<Job>,
    jobs: u64,
    /// Why bringing the voices stopped.
    problem: Option<&'static str>,
}

struct Inner {
    home: PathBuf,
    helper: Option<PathBuf>,
    /// Where Ana and Leo live; `None` where they cannot.
    store: Option<PathBuf>,
    parts: Vec<Part>,
    /// What says a line; its own folder except in tests.
    schemes: &'static str,
    commons: Commons,
    painter: Painter,
    /// Before asking again somewhere that said it was busy.
    breath: Duration,
    state: Mutex<State>,
    recording: AtomicBool,
    bringing: AtomicBool,
    stop_recording: AtomicBool,
    stop_bringing: AtomicBool,
    closing: AtomicBool,
}

#[derive(Clone)]
pub struct Voice(Arc<Inner>);

impl Voice {
    fn new(
        home: PathBuf,
        helper: Option<PathBuf>,
        store: Option<PathBuf>,
        parts: Vec<Part>,
        schemes: &'static str,
    ) -> Self {
        Self(Arc::new(Inner {
            painter: Painter::from_env(&home),
            commons: Commons::default(),
            breath: Duration::from_millis(1200),
            home,
            helper,
            store,
            parts,
            schemes,
            state: Mutex::default(),
            recording: AtomicBool::default(),
            bringing: AtomicBool::default(),
            stop_recording: AtomicBool::default(),
            stop_bringing: AtomicBool::default(),
            closing: AtomicBool::default(),
        }))
    }

    pub fn from_env() -> Self {
        let home = home_dir();
        let mac = cfg!(target_os = "macos");
        let helper = std::env::current_exe()
            .ok()
            .filter(|_| mac)
            .and_then(|exe| Some(exe.canonicalize().ok()?.parent()?.join(HELPER)))
            .filter(|p| p.is_file());
        // On a processor alone one line takes minutes.
        let store = (mac && cfg!(target_arch = "aarch64"))
            .then(|| home.join("Library/Application Support/ar.campus.desktop/voces"));
        Self::new(home, helper, store, parts(), "=https")
    }

    /// Nothing starts from now on, and what is running is told to end.
    pub fn close(&self) {
        self.0.closing.store(true, Ordering::SeqCst);
    }

    /// Close, and wait until its programs are gone and its papers off the desk.
    pub fn shutdown(&self) {
        self.close();
        self.settle(&self.0.recording);
        self.settle(&self.0.bringing);
    }

    /// Wait for something that was told to stop, so that saying so is true.
    fn settle(&self, busy: &AtomicBool) {
        let until = Instant::now() + END_WALL;
        while busy.load(Ordering::Acquire) && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    /// One at a time, and none while Campus closes. Whoever takes it lets go of it.
    fn take(&self, busy: &AtomicBool) -> bool {
        if busy.swap(true, Ordering::SeqCst) {
            return false;
        }
        let closing = self.0.closing.load(Ordering::SeqCst);
        if closing {
            busy.store(false, Ordering::Release);
        }
        !closing
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.0.state.lock().expect("voice lock")
    }

    fn change(&self, change: impl FnOnce(&mut Job)) {
        if let Some(job) = &mut self.state().job {
            change(job);
        }
    }

    /// The folder of the voices, when every piece of them is there.
    fn local(&self) -> Option<&Path> {
        let store = self.0.store.as_deref()?;
        let whole = self.0.parts.iter().all(|part| is_here(store, part));
        whole.then_some(store)
    }

    fn status(&self) -> Value {
        let inner = &self.0;
        let total: u64 = inner.parts.iter().map(|p| p.size).sum();
        let bringing = inner.bringing.load(Ordering::Acquire);
        let ready = !bringing && self.local().is_some();
        let bytes = match &inner.store {
            Some(_) if ready => total,
            Some(store) => inner
                .parts
                .iter()
                .map(|p| {
                    if is_here(store, p) {
                        p.size
                    } else {
                        size_of(&store.join(format!("{}.part", p.name))).min(p.size)
                    }
                })
                .sum(),
            None => 0,
        };
        let state = self.state();
        json!({
            "speaks": inner.helper.is_some(),
            "local": {
                "state": if inner.store.is_none() || inner.helper.is_none() { "unsupported" }
                    else if bringing { "bringing" } else if ready { "ready" } else { "absent" },
                "bytes": bytes, "total": total, "problem": state.problem,
            },
            "recording": inner.recording.load(Ordering::Acquire),
            "job": state.job.as_ref().map(|j| json!({
                "id": j.id, "vault": j.vault, "title": j.title, "done": j.done, "total": j.total,
                "path": j.path, "seconds": j.seconds, "marks": j.marks, "problem": j.problem,
                "drawing": j.drawing,
                "pictures": j.pictures.iter().map(Picture::json).collect::<Vec<_>>(),
            })),
        })
    }

    fn command(&self, program: &Path) -> Command {
        let path =
            std::env::join_paths(["/usr/bin", "/bin"].map(PathBuf::from)).unwrap_or_default();
        let mut cmd = process::command(program, &self.0.home, &path);
        cmd.current_dir("/");
        cmd
    }

    /// Run a program to its end. The error is its last words, or why it was stopped.
    fn run(
        &self,
        cmd: Command,
        input: Vec<u8>,
        wall: Duration,
        stop: &AtomicBool,
        on_line: &mut dyn FnMut(&str),
    ) -> Result<(), String> {
        let limits = Limits {
            wall,
            line_bytes: 1 << 20,
            total_bytes: 64 << 20,
            grace: Duration::from_millis(300),
        };
        let (running, mut stdin) = Running::spawn(cmd, limits).map_err(|e| e.to_string())?;
        std::thread::spawn(move || stdin.write_all(&input));
        let closing = &self.0.closing;
        let end = running.supervise(
            &|| {
                (stop.load(Ordering::Relaxed) || closing.load(Ordering::Relaxed))
                    .then_some("stopped")
            },
            &mut |line| {
                on_line(line);
                None
            },
        );
        match end {
            End::Exited { ok: true, .. } => Ok(()),
            End::Exited { stderr, .. } => Err(stderr),
            End::Stopped(why) => Err(why.into()),
        }
    }

    // --- Ana and Leo -------------------------------------------------------------------

    /// Bring what is missing, in the background. Asking again changes nothing.
    fn bring(&self) {
        let Some(store) = self.0.store.clone() else {
            return;
        };
        if !self.take(&self.0.bringing) {
            return;
        }
        self.0.stop_bringing.store(false, Ordering::Relaxed);
        self.state().problem = None;
        let me = self.clone();
        std::thread::spawn(move || {
            let result = std::fs::create_dir_all(&store)
                .map_err(|_| "no_space")
                .and_then(|()| {
                    me.0.parts
                        .iter()
                        .try_for_each(|part| me.bring_part(&store, part))
                });
            // Stopping it is not a problem: it goes on from there another day.
            me.state().problem = result.err().filter(|why| *why != "stopped");
            me.0.bringing.store(false, Ordering::Release);
        });
    }

    fn bring_part(&self, store: &Path, part: &Part) -> Result<(), &'static str> {
        if is_here(store, part) {
            return Ok(());
        }
        let whole = store.join(part.name);
        let engine = store.join(ENGINE_DIR);
        let half = store.join(format!("{}.part", part.name));
        let stop = &self.0.stop_bringing;
        // More than there is: it is not a half of this one.
        if size_of(&half) > part.size {
            let _ = std::fs::remove_file(&half);
        }
        self.bring_half(&half, part)?;
        let mut sum = self.command(Path::new("/usr/bin/shasum"));
        sum.args(["-a", "256"]).arg(&half);
        let mut said = String::new();
        self.run(sum, Vec::new(), LINE_WALL, stop, &mut |line| {
            said.push_str(line);
        })
        .map_err(|why| {
            if why == "stopped" {
                "stopped"
            } else {
                "damaged"
            }
        })?;
        if said.split_whitespace().next() != Some(part.sha256.as_str()) {
            let _ = std::fs::remove_file(&half);
            return Err("damaged");
        }
        if part.name != ENGINE {
            return std::fs::rename(&half, &whole).map_err(|_| "no_space");
        }
        // Whole or not at all: an engine without a piece fails in the middle of a sentence.
        let opening = store.join(OPENING);
        let _ = std::fs::remove_dir_all(&opening);
        std::fs::create_dir_all(&opening).map_err(|_| "no_space")?;
        let mut tar = self.command(Path::new("/usr/bin/tar"));
        tar.arg("-xzf")
            .arg(&half)
            .args(["--strip-components", "1", "-C"])
            .arg(&opening);
        self.run(tar, Vec::new(), LINE_WALL, stop, &mut |_| {})
            .map_err(|why| {
                if why == "stopped" {
                    "stopped"
                } else if why.contains("No space left") {
                    "no_space"
                } else {
                    "damaged"
                }
            })?;
        std::fs::write(opening.join(ENGINE_MARK), &part.sha256).map_err(|_| "no_space")?;
        let _ = std::fs::remove_dir_all(&engine);
        std::fs::rename(&opening, &engine).map_err(|_| "damaged")?;
        let _ = std::fs::remove_file(&half);
        Ok(())
    }

    /// All the bytes of a file, from where it was left. curl's own `--retry` starts again
    /// from where it started, and after a cut it says that all went well.
    fn bring_half(&self, half: &Path, part: &Part) -> Result<(), &'static str> {
        let mut dry = 0;
        loop {
            let before = size_of(half);
            if before == part.size {
                return Ok(());
            }
            let mut curl = self.command(Path::new("/usr/bin/curl"));
            curl.args(["--fail", "--silent", "--show-error", "--location"])
                .args(["--proto", self.0.schemes, "--proto-redir", self.0.schemes])
                // A network that goes away without saying so: a minute of nothing is a cut.
                .args(["--connect-timeout", "20"])
                .args(["--speed-limit", "1000", "--speed-time", "60"])
                .args(["--max-filesize", &part.size.to_string()])
                .args(["--continue-at", "-", "--output"])
                .arg(half)
                .arg("--url")
                .arg(&part.url);
            let stop = &self.0.stop_bringing;
            let ended = self.run(curl, Vec::new(), BRING_WALL, stop, &mut |_| {});
            match ended {
                Err(why) if why == "stopped" => return Err("stopped"),
                Err(why) if why.contains("(23)") || why.contains("(56) Failure writing") => {
                    return Err("no_space");
                }
                _ => {}
            }
            let now = size_of(half);
            if now > part.size {
                let _ = std::fs::remove_file(half);
                return Err("damaged");
            }
            dry = if now > before { 0 } else { dry + 1 };
            if dry == DRY {
                return Err("no_network");
            }
            if now < part.size {
                std::thread::sleep(self.0.breath);
            }
        }
    }

    /// Give the space back. Only the files this module put there.
    fn forget(&self) {
        let Some(store) = self.0.store.as_deref() else {
            return;
        };
        // Both, so that neither starts while its files are going away.
        if !self.take(&self.0.recording) {
            return;
        }
        if self.take(&self.0.bringing) {
            self.clear(store);
            self.0.bringing.store(false, Ordering::Release);
        }
        self.0.recording.store(false, Ordering::Release);
    }

    fn clear(&self, store: &Path) {
        for part in &self.0.parts {
            let _ = std::fs::remove_file(store.join(part.name));
            let _ = std::fs::remove_file(store.join(format!("{}.part", part.name)));
        }
        for (name, _) in PEOPLE {
            let _ = std::fs::remove_file(store.join(name));
        }
        let _ = std::fs::remove_dir_all(store.join(ENGINE_DIR));
        let _ = std::fs::remove_dir_all(store.join(OPENING));
        let _ = std::fs::remove_dir(store);
        self.state().problem = None;
    }

    // --- Recording ---------------------------------------------------------------------

    /// Say it and keep it, in the background. `None` while it is busy with another one.
    fn record(
        &self,
        repo: Arc<VaultRepository>,
        vault: &str,
        title: &str,
        lines: Vec<Line>,
        scenes: Vec<Scene>,
        codex: bool,
    ) -> Option<u64> {
        if !self.take(&self.0.recording) {
            return None;
        }
        self.0.stop_recording.store(false, Ordering::Relaxed);
        let id = {
            let mut state = self.state();
            state.jobs += 1;
            state.job = Some(Job {
                id: state.jobs,
                vault: vault.into(),
                title: title.into(),
                total: lines.len(),
                ..Job::default()
            });
            state.jobs
        };
        let (me, title) = (self.clone(), title.to_owned());
        std::thread::spawn(move || {
            let desk = std::env::temp_dir().join(format!(
                "campus-voz-{}",
                campus_core::sessions::random_token(8)
            ));
            let result = make_desk(&desk)
                .map_err(|_| "no_space")
                .and_then(|()| me.say(&desk, &lines))
                .and_then(|(seconds, marks)| {
                    let path = if scenes.is_empty() {
                        keep(&repo, (FOLDER, "m4a"), &title, &desk.join("todo.m4a"))?
                    } else {
                        me.change(|job| job.done = job.total);
                        me.film(&desk, &lines, &marks, &scenes, codex)?;
                        keep(&repo, (film::FOLDER, "mp4"), &title, &desk.join("todo.mp4"))?
                    };
                    me.change(|job| {
                        job.seconds = seconds;
                        job.marks = marks;
                        job.done = job.total;
                        job.path = Some(path);
                    });
                    Ok(())
                });
            let _ = std::fs::remove_dir_all(&desk);
            if let Err(problem) = result {
                me.change(|job| job.problem = Some(problem));
            }
            me.0.recording.store(false, Ordering::Release);
        });
        Some(id)
    }

    fn say(&self, desk: &Path, lines: &[Line]) -> Result<(f64, Vec<f64>), &'static str> {
        let helper = self.0.helper.as_deref().ok_or("unsupported")?;
        let stop = &self.0.stop_recording;
        let local = self.local();
        let mut clips = Vec::new();
        if let Some(store) = local {
            for (name, bytes) in PEOPLE {
                if size_of(&store.join(name)) != bytes.len() as u64 {
                    std::fs::write(store.join(name), bytes).map_err(|_| "no_space")?;
                }
            }
            for (at, line) in lines.iter().enumerate() {
                clips.push(self.say_line(store, desk, at, line)?);
                self.change(|job| job.done = at + 1);
            }
        }
        let script: Vec<Value> = lines
            .iter()
            .enumerate()
            .map(|(at, l)| json!({ "who": l.who, "text": l.text, "clip": clips.get(at) }))
            .collect();
        let input = json!({ "out": desk.join("todo.m4a"), "lines": script });
        let mut cmd = self.command(helper);
        cmd.arg("speak");
        let mut whole = None;
        let mut problem = None;
        let ended = self.run(
            cmd,
            input.to_string().into_bytes(),
            LINE_WALL * 10,
            stop,
            &mut |line| {
                let Ok(said) = serde_json::from_str::<Value>(line) else {
                    return;
                };
                if let Some(n) = said["line"].as_u64().and_then(|n| usize::try_from(n).ok())
                    && local.is_none()
                {
                    self.change(|job| job.done = n);
                }
                problem = match said["error"].as_str() {
                    Some("no_voice") => Some("no_voice"),
                    Some("cannot_write") => Some("no_space"),
                    _ => problem,
                };
                if let (Some(seconds), Some(marks)) =
                    (said["seconds"].as_f64(), said["marks"].as_array())
                {
                    let marks = marks.iter().filter_map(Value::as_f64).collect();
                    whole = Some((seconds, marks));
                }
            },
        );
        match ended {
            Err(why) if why == "stopped" => Err("stopped"),
            Err(_) => Err(problem.unwrap_or("voice_failed")),
            Ok(()) => whole.ok_or("voice_failed"),
        }
    }

    /// One line by Ana or Leo. A model like this one sometimes eats a word or goes on by
    /// itself; how long it took to say it gives that away, and then it says it again.
    fn say_line(
        &self,
        store: &Path,
        desk: &Path,
        at: usize,
        line: &Line,
    ) -> Result<PathBuf, &'static str> {
        let letters = line.text.chars().filter(|c| c.is_alphanumeric()).count();
        let mut best: Option<(f64, PathBuf)> = None;
        for attempt in 0..TRIES {
            let out = desk.join(format!("{at}-{attempt}.wav"));
            // Whatever it is asked to say, it has nowhere to send it.
            let mut cmd = self.command(Path::new("/usr/bin/sandbox-exec"));
            cmd.args(["-p", "(version 1)(allow default)(deny network*)"])
                .arg(store.join(ENGINE_DIR).join("llama-tts"))
                .arg("-m")
                .arg(store.join(SPEECH))
                .arg("-mm")
                .arg(store.join(SOUND))
                .args(["-c", "2048", "--tts-lang", "es", "--tts-speaker-file"])
                .arg(store.join(PEOPLE[line.who].0))
                .args(["--seed", &(attempt + 1).to_string(), "--output"])
                .arg(&out)
                .arg("-p")
                .arg(&line.text);
            let ended = self.run(
                cmd,
                Vec::new(),
                LINE_WALL,
                &self.0.stop_recording,
                &mut |_| {},
            );
            if ended.is_err_and(|why| why == "stopped") {
                return Err("stopped");
            }
            let Some(seconds) = seconds_of(&out) else {
                continue;
            };
            let off = strange(letters, seconds);
            if best.as_ref().is_none_or(|(before, _)| off < *before) {
                best = Some((off, out));
            }
            if off == 0.0 {
                break;
            }
        }
        best.map(|(_, path)| path).ok_or("voice_failed")
    }
}

/// How far from how long people take to say that many letters. Zero is believable.
fn strange(letters: usize, seconds: f64) -> f64 {
    let letters = f64::from(u32::try_from(letters).unwrap_or(u32::MAX));
    let (least, most) = (letters * 0.045, letters * 0.11 + 1.5);
    (least - seconds).max(seconds - most).max(0.0)
}

/// How long a plain WAV lasts, by what its header says.
fn seconds_of(path: &Path) -> Option<f64> {
    let bytes = std::fs::read(path).ok()?;
    let rate = u32::from_le_bytes(bytes.get(28..32)?.try_into().ok()?);
    let sound = u32::try_from(bytes.len().checked_sub(44)?).ok()?;
    (rate > 0 && sound > 0).then(|| f64::from(sound) / f64::from(rate))
}

/// For this user only: it holds what the script says.
fn make_desk(path: &Path) -> std::io::Result<()> {
    let mut maker = std::fs::DirBuilder::new();
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut maker, 0o700);
    maker.create(path)
}

/// Whole and in its place. An engine of another version is not this one: it is brought
/// again, and the voices, which are most of it, stay.
fn is_here(store: &Path, part: &Part) -> bool {
    if part.name == ENGINE {
        let engine = store.join(ENGINE_DIR);
        engine.join("llama-tts").is_file()
            && std::fs::read_to_string(engine.join(ENGINE_MARK))
                .is_ok_and(|which| which == part.sha256)
    } else {
        size_of(&store.join(part.name)) == part.size
    }
}

fn size_of(path: &Path) -> u64 {
    std::fs::metadata(path).map_or(0, |m| m.len())
}

/// Into the folder, beside the others and over none.
fn keep(
    repo: &VaultRepository,
    (folder, extension): (&str, &str),
    title: &str,
    made: &Path,
) -> Result<String, &'static str> {
    let mut sound = std::fs::File::open(made).map_err(|_| "voice_failed")?;
    repo.mkdir(folder).map_err(|_| "cannot_save")?;
    for number in 1..=99 {
        let name = if number == 1 {
            format!("{folder}/{title}.{extension}")
        } else {
            format!("{folder}/{title} ({number}).{extension}")
        };
        // The vault's own check, as with any other file.
        let absolute = repo.resolve(&name).map_err(|_| "cannot_save")?;
        // Its words go beside it, with the same name: that one has to be free too.
        if absolute.with_extension("md").exists() {
            continue;
        }
        let file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&absolute);
        match file {
            Ok(mut file) => {
                let copied = std::io::copy(&mut sound, &mut file).and_then(|_| file.sync_all());
                if copied.is_err() {
                    let _ = std::fs::remove_file(&absolute);
                    return Err("no_space");
                }
                return Ok(name);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(_) => return Err("cannot_save"),
        }
    }
    Err("cannot_save")
}

fn lines_of(value: Option<&Value>) -> Option<Vec<Line>> {
    let list = value?.as_array()?;
    if list.is_empty() || list.len() > MOST_LINES {
        return None;
    }
    list.iter()
        .map(|one| {
            let text = one["text"].as_str()?.trim();
            let who = usize::try_from(one["who"].as_u64()?).ok()?;
            let fits = !text.is_empty() && text.chars().count() <= MOST_TEXT;
            (who < PEOPLE.len() && fits && !text.contains('\0')).then(|| Line {
                who,
                text: text.to_owned(),
            })
        })
        .collect()
}

/// `POST /status`, `/bring`, `/pause`, `/forget`, `/make`, `/stop` and `/read`.
pub fn handle(
    req: &Request,
    sessions: &VaultSessions,
    options: &ApiOptions,
    voice: &Voice,
) -> Response {
    let echo = match admit(req, options, "POST") {
        Ok(echo) => echo,
        Err(answer) => return answer,
    };
    if req.method != "POST" {
        return refusal(405, ErrorCode::BadRequest, "method not allowed", echo);
    }
    let Ok(Value::Object(payload)) = serde_json::from_slice(&req.body) else {
        return refusal(400, ErrorCode::BadRequest, "invalid JSON", echo);
    };
    let named = |key: &str| payload.get(key).and_then(Value::as_str).unwrap_or("");
    let repo = || {
        sessions.get(named("vault")).ok_or_else(|| {
            let body = json!({ "ok": false, "code": "unknown_vault", "error": "unknown vault" });
            json_response(404, &body, echo)
        })
    };
    let now = || json_response(200, &voice.status(), echo);
    match req.path().strip_prefix(PREFIX) {
        Some("/status") => now(),
        Some("/bring") => {
            voice.bring();
            now()
        }
        Some("/pause") => {
            voice.0.stop_bringing.store(true, Ordering::Relaxed);
            voice.settle(&voice.0.bringing);
            now()
        }
        Some("/forget") => {
            voice.forget();
            now()
        }
        Some("/stop") => {
            voice.0.stop_recording.store(true, Ordering::Relaxed);
            voice.settle(&voice.0.recording);
            now()
        }
        Some("/make") => {
            let repo = match repo() {
                Ok(repo) => repo,
                Err(answer) => return answer,
            };
            let title = named("title").trim();
            let plain = !title.is_empty()
                && title.chars().count() <= 100
                && !title.starts_with('.')
                && !title.contains(['/', '\\'])
                // As it would be kept: finding out after ten minutes of recording is too late.
                && ["", " (99)"].iter().all(|number| {
                    let name = format!("{FOLDER}/{title}{number}.m4a");
                    campus_core::paths::validate_vault_path(&name).is_ok()
                });
            let Some(lines) = lines_of(payload.get("lines")).filter(|_| plain) else {
                return refusal(400, ErrorCode::BadRequest, "title and lines required", echo);
            };
            let Some(scenes) = film::scenes_of(payload.get("scenes"), lines.len()) else {
                return refusal(400, ErrorCode::BadRequest, "those are not scenes", echo);
            };
            let codex = named("pictures") == "codex";
            if voice
                .record(repo, named("vault"), title, lines, scenes, codex)
                .is_none()
            {
                let body = json!({ "ok": false, "code": "busy", "error": "already recording" });
                return json_response(409, &body, echo);
            }
            now()
        }
        Some("/read") => {
            let repo = match repo() {
                Ok(repo) => repo,
                Err(answer) => return answer,
            };
            // Only recordings: this is not a way to read the folder.
            let path = named("path");
            let small = path.to_ascii_lowercase();
            let film = small.ends_with(".mp4");
            let Some(from) = payload.get("from").map_or(Some(0), Value::as_u64) else {
                return refusal(400, ErrorCode::BadRequest, "from must be a number", echo);
            };
            let piece = (film || small.ends_with(".m4a"))
                .then(|| repo.read_piece(path, from).ok())
                .flatten();
            let Some((body, whole)) = piece else {
                return refusal(404, ErrorCode::NotFound, "no such recording", echo);
            };
            let (status, place) = if body.is_empty() {
                (416, "*".into())
            } else {
                (206, format!("{from}-{}", from + body.len() as u64 - 1))
            };
            let mut answer = json_response(status, &Value::Null, echo);
            answer.headers[0].1 = if film { "video/mp4" } else { "audio/mp4" }.into();
            let range = format!("bytes {place}/{whole}");
            answer.headers.push(("content-range".into(), range));
            answer.body = body;
            answer
        }
        _ => refusal(404, ErrorCode::BadRequest, "unknown endpoint", echo),
    }
}

#[cfg(all(test, unix))]
mod tests;
