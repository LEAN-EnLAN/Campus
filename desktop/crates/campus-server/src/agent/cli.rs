//! The two command lines Campus knows how to run, and how to read them.
//!
//! Every flag was checked against `claude --help` (2.1.357) and `codex exec
//! --help` (0.179.0), then against a scripted model that tried to escape; see
//! docs/desktop/AGENTES.md for what each one stops.

use std::ffi::OsString;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Cli {
    Claude,
    Codex,
}

impl Cli {
    pub fn parse(name: &str) -> Option<Self> {
        match name {
            "claude" => Some(Self::Claude),
            "codex" => Some(Self::Codex),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Claude => "claude",
            Self::Codex => "codex",
        }
    }
}

/// Where the CLIs install themselves. A GUI app does not get the terminal's
/// PATH, and asking a login shell for it would run the student's dotfiles.
pub fn known_dirs(home: &Path) -> Vec<PathBuf> {
    [
        ".local/bin",
        ".claude/local",
        ".npm-global/bin",
        ".bun/bin",
        ".volta/bin",
    ]
    .iter()
    .map(|d| home.join(d))
    .chain(["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from))
    .collect()
}

/// PATH for the children: a CLI installed with npm needs to find `node`.
pub fn child_path(dirs: &[PathBuf]) -> OsString {
    let system = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"].map(PathBuf::from);
    std::env::join_paths(dirs.iter().cloned().chain(system)).unwrap_or_default()
}

fn is_executable(path: &Path) -> bool {
    let Ok(meta) = std::fs::metadata(path) else {
        return false;
    };
    #[cfg(unix)]
    let runnable = std::os::unix::fs::PermissionsExt::mode(&meta.permissions()) & 0o111 != 0;
    #[cfg(not(unix))]
    let runnable = true;
    meta.is_file() && runnable
}

pub fn find(cli: Cli, dirs: &[PathBuf]) -> Option<PathBuf> {
    dirs.iter()
        .map(|d| d.join(cli.name()))
        .find(|p| is_executable(p))
}

/// `2.1.357 (Claude Code)` and `codex-cli 0.179.0` → the number.
pub fn version_number(output: &str) -> Option<String> {
    output
        .split_whitespace()
        .find(|w| w.starts_with(|c: char| c.is_ascii_digit()))
        .map(|w| w.chars().take(40).collect())
}

/// Codex features that reach outside the sandbox or start more agents. An
/// unknown name is a hard error in Codex, so only the ones this version lists
/// are passed.
const CODEX_OFF: [&str; 17] = [
    "apps",
    "plugins",
    "remote_plugin",
    "hooks",
    "browser_use",
    "browser_use_external",
    "in_app_browser",
    "computer_use",
    "image_generation",
    "multi_agent",
    "multi_agent_v2",
    "memories",
    "goals",
    "tool_suggest",
    "skill_mcp_dependency_install",
    "shell_snapshot",
    "daemon_auto_start",
];

/// What lets Codex run commands and open files. Off when it goes out to the web: a page
/// can ask for things, and what cannot read the disk cannot be talked into it.
const CODEX_HANDS: [&str; 3] = ["shell_tool", "unified_exec", "view_image"];

/// What a run may reach. Never both: what the web says cannot get to the notes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reach {
    /// The opened folder, to read it. No network.
    Folder,
    /// The web, from an empty directory and with no way to open a file.
    Web,
}

/// Of `codex features list`, the names in `CODEX_OFF`, and those in `CODEX_HANDS`.
pub fn codex_features(list: &str) -> (Vec<&'static str>, Vec<&'static str>) {
    let known: Vec<&str> = list
        .lines()
        .filter_map(|l| l.split_whitespace().next())
        .collect();
    let listed = |names: &[&'static str]| -> Vec<&'static str> {
        names
            .iter()
            .copied()
            .filter(|f| known.contains(f))
            .collect()
    };
    (listed(&CODEX_OFF), listed(&CODEX_HANDS))
}

/// Both CLIs name sessions with a UUID. Anything else could be read as a flag,
/// or as a session name.
pub fn is_session_id(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(i, b)| match i {
            8 | 13 | 18 | 23 => b == b'-',
            _ => b.is_ascii_hexdigit(),
        })
}

/// A model's id as the CLIs take it. It goes in the argument list, so it cannot
/// start like a flag or hold anything but a name.
pub fn is_model_id(id: &str) -> bool {
    id.len() <= 80
        && id.starts_with(|c: char| c.is_ascii_alphanumeric())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-/:".contains(&b))
}

/// The argument list. The prompt is never here: it goes through stdin.
pub fn arguments(
    cli: Cli,
    reach: Reach,
    dir: &Path,
    model: Option<&str>,
    resume: Option<&str>,
    features_off: &[&str],
) -> Vec<OsString> {
    let mut args: Vec<OsString> = Vec::new();
    let mut add = |list: &[&str]| args.extend(list.iter().map(OsString::from));
    match cli {
        Cli::Claude => {
            add(&["--print", "--input-format", "text"]);
            add(&["--output-format", "stream-json", "--verbose"]);
            add(&["--include-partial-messages"]);
            // Files outside the working directory refused, user/project settings ignored.
            add(&["--restricted"]);
            // No CLAUDE.md, hooks, plugins, skills, custom agents or MCP servers.
            add(&["--safe-mode", "--strict-mcp-config"]);
            add(&["--disable-slash-commands", "--no-chrome"]);
            // The only tools that exist; whatever would ask is denied. Reading the vault
            // needs no permission, so none is granted; going out does.
            match reach {
                Reach::Folder => add(&["--tools", "Read,Grep,Glob"]),
                Reach::Web => add(&[
                    "--tools",
                    "WebSearch,WebFetch",
                    "--allowedTools",
                    "WebSearch,WebFetch",
                ]),
            }
            add(&["--permission-mode", "dontAsk"]);
            add(&["--permission-prompts", "none"]);
            if let Some(model) = model {
                add(&["--model", model]);
            }
            if let Some(id) = resume {
                add(&["--resume", id]);
            }
        }
        Cli::Codex => {
            add(&["exec", "--json", "--color", "never"]);
            add(&["--sandbox", "read-only"]);
            add(&["--skip-git-repo-check"]);
            add(&["--ignore-user-config", "--ignore-rules", "--strict-config"]);
            // `resume` takes no --sandbox of its own: said twice on purpose.
            add(&["-c", r#"sandbox_mode="read-only""#]);
            add(&["-c", r#"approval_policy="never""#]);
            add(&[
                "-c",
                match reach {
                    Reach::Folder => r#"web_search="disabled""#,
                    Reach::Web => r#"web_search="live""#,
                },
            ]);
            add(&["-c", "project_doc_max_bytes=0"]);
            add(&["-c", "allow_login_shell=false"]);
            add(&["-c", r#"shell_environment_policy.inherit="core""#]);
            for feature in features_off {
                add(&["--disable", feature]);
            }
            if let Some(model) = model {
                add(&["--model", model]);
            }
            args.push("--cd".into());
            args.push(dir.into());
            if let Some(id) = resume {
                args.extend(["resume".into(), id.into()]);
            }
            args.push("-".into());
        }
    }
    args
}

fn clip(text: &str, max: usize) -> String {
    let text = text.trim();
    if text.chars().count() <= max {
        return text.to_owned();
    }
    text.chars().take(max).chain(['…']).collect()
}

/// Turns one CLI's JSON lines into Campus events.
pub struct Reader {
    cli: Cli,
    vault: String,
    any_text: bool,
    streamed: bool,
    started_item: Option<String>,
    last_error: Option<String>,
    /// The CLI said the turn ended well.
    pub completed: bool,
}

impl Reader {
    pub fn new(cli: Cli, vault: &Path) -> Self {
        Self {
            cli,
            vault: format!("{}/", vault.to_string_lossy()),
            any_text: false,
            streamed: false,
            started_item: None,
            last_error: None,
            completed: false,
        }
    }

    pub fn read(&mut self, line: &str) -> Vec<Value> {
        let Ok(event) = serde_json::from_str::<Value>(line) else {
            return vec![];
        };
        match self.cli {
            Cli::Claude => self.claude(&event),
            Cli::Codex => self.codex(&event),
        }
    }

    /// Why it failed, for a run that did not complete.
    pub fn failure(&self, stderr: &str) -> Value {
        let message = match &self.last_error {
            Some(m) => m.as_str(),
            // The last line is the reason; the ones above are warnings.
            None => stderr.trim().lines().last().unwrap_or(""),
        };
        let lower = message.to_lowercase();
        let logged_out = [
            "not logged in",
            "/login",
            "codex login",
            "401 unauthorized",
            "authentication_error",
            "oauth token",
        ]
        .iter()
        .any(|s| lower.contains(s));
        let code = if logged_out {
            "not_logged_in"
        } else {
            "agent_failed"
        };
        json!({ "type": "error", "code": code, "message": clip(message, 500) })
    }

    fn text(&mut self, text: &str) -> Vec<Value> {
        if text.is_empty() {
            return vec![];
        }
        self.any_text = true;
        vec![json!({ "type": "text", "text": text })]
    }

    /// A separate message starts a new paragraph.
    fn paragraph(&mut self) -> Vec<Value> {
        if self.any_text {
            self.text("\n\n")
        } else {
            vec![]
        }
    }

    fn tool(&self, name: &str, detail: &str) -> Value {
        let detail = detail.replace(&self.vault, "");
        json!({ "type": "tool", "name": clip(name, 60), "detail": clip(&detail, 300) })
    }

    fn claude(&mut self, e: &Value) -> Vec<Value> {
        let kind = e["type"].as_str().unwrap_or("");
        let inner = &e["event"];
        match (kind, e["subtype"].as_str(), inner["type"].as_str()) {
            ("system", Some("init"), _) => match e["session_id"].as_str() {
                Some(id) => vec![json!({ "type": "session", "sessionId": id })],
                None => vec![],
            },
            ("stream_event", _, Some("message_start")) => {
                self.streamed = false;
                vec![]
            }
            ("stream_event", _, Some("content_block_start"))
                if inner["content_block"]["type"] == "text" =>
            {
                self.paragraph()
            }
            ("stream_event", _, Some("content_block_delta"))
                if inner["delta"]["type"] == "text_delta" =>
            {
                self.streamed = true;
                self.text(inner["delta"]["text"].as_str().unwrap_or(""))
            }
            // Claude Code's own notice ("Not logged in"), not the model: the
            // `result` line repeats it as the error.
            ("assistant", ..) if e["message"]["model"] == "<synthetic>" => vec![],
            ("assistant", ..) => {
                let blocks = e["message"]["content"].as_array();
                let mut out = Vec::new();
                for block in blocks.into_iter().flatten() {
                    match block["type"].as_str() {
                        Some("tool_use") => {
                            let input = &block["input"];
                            let detail = ["file_path", "pattern", "path", "url", "query"]
                                .iter()
                                .find_map(|k| input[*k].as_str())
                                .unwrap_or("");
                            out.push(self.tool(block["name"].as_str().unwrap_or(""), detail));
                        }
                        // Already sent piece by piece, unless it never streamed.
                        Some("text") if !self.streamed => {
                            out.extend(self.paragraph());
                            out.extend(self.text(block["text"].as_str().unwrap_or("")));
                        }
                        _ => {}
                    }
                }
                out
            }
            ("result", ..) => {
                self.completed = e["is_error"] == json!(false);
                if !self.completed {
                    let errors = e["errors"].as_array().and_then(|l| l.first());
                    self.last_error = e["result"]
                        .as_str()
                        .or_else(|| errors.and_then(Value::as_str))
                        .or_else(|| e["subtype"].as_str())
                        .map(str::to_owned);
                }
                vec![]
            }
            _ => vec![],
        }
    }

    fn codex(&mut self, e: &Value) -> Vec<Value> {
        let item = &e["item"];
        let id = item["id"].as_str().map(str::to_owned);
        match (e["type"].as_str().unwrap_or(""), item["type"].as_str()) {
            ("thread.started", _) => match e["thread_id"].as_str() {
                Some(id) => vec![json!({ "type": "session", "sessionId": id })],
                None => vec![],
            },
            ("item.completed", Some("agent_message")) => {
                let mut out = self.paragraph();
                out.extend(self.text(item["text"].as_str().unwrap_or("")));
                out
            }
            (_, Some("reasoning" | "agent_message" | "todo_list" | "error") | None)
                if e["type"].as_str().is_some_and(|t| t.starts_with("item.")) =>
            {
                vec![]
            }
            (kind @ ("item.started" | "item.completed"), Some(what)) => {
                // One event per tool, whether or not it announced its start. A search only
                // says what it looked for, or which page it opened, when it ends.
                if what == "web_search" {
                    if kind == "item.started" {
                        return vec![];
                    }
                } else if kind == "item.completed" && self.started_item == id {
                    return vec![];
                }
                self.started_item = id;
                let command = item["command"].as_str();
                let detail = command
                    .or_else(|| item["action"]["url"].as_str())
                    .or_else(|| item["query"].as_str())
                    .or_else(|| item["tool"].as_str())
                    .unwrap_or("");
                // `/bin/zsh -c 'cat nota.md'` → `cat nota.md`
                let detail = detail
                    .split_once(" -c ")
                    .filter(|(shell, _)| shell.starts_with('/'))
                    .map_or(detail, |(_, script)| script.trim_matches(['\'', '"']));
                let name = if command.is_some() { "command" } else { what };
                vec![self.tool(name, detail)]
            }
            ("turn.completed", _) => {
                self.completed = true;
                vec![]
            }
            // `error` alone can be a reconnection notice: remembered, and only
            // reported if the turn does fail.
            ("error", _) => {
                self.last_error = e["message"].as_str().map(str::to_owned);
                vec![]
            }
            ("turn.failed", _) => {
                if let Some(m) = e["error"]["message"].as_str() {
                    self.last_error = Some(m.to_owned());
                }
                vec![]
            }
            _ => vec![],
        }
    }
}
