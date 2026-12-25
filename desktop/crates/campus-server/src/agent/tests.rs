//! The bridge against fake CLIs and a fake dictation helper: shell scripts that
//! write down what they were given. Nothing here reaches a model, a microphone
//! or the Keychain.

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

use super::*;

const TOKEN: &str = "test-capability";
const ORIGIN: &str = "http://127.0.0.1:4815";
const SESSION: &str = "01a2a633-c02a-76c0-b529-ab960222758d";

struct Fx {
    tmp: tempfile::TempDir,
    sessions: VaultSessions,
    options: ApiOptions,
    agent: Agent,
}

fn script(path: &Path, body: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, format!("#!/bin/sh\n{body}\n")).unwrap();
    fs::set_permissions(path, fs::Permissions::from_mode(0o755)).unwrap();
}

/// `--version` and `features list` answered, everything else is `body`.
fn fake_cli(home: &Path, name: &str, body: &str) {
    let body = format!(
        "case \"$1\" in\n--version) echo '{name} 9.8.7'; exit;;\nfeatures) printf 'apps  stable  true\\nhooks  stable  true\\nshell_tool  stable  true\\n'; exit;;\nesac\n{body}"
    );
    script(&home.join(".local/bin").join(name), &body);
}

fn fx(tune: impl FnOnce(&mut AgentConfig)) -> Fx {
    let tmp = tempfile::tempdir().unwrap();
    let home = campus_core::fs::realpath(tmp.path()).unwrap().join("home");
    fs::create_dir_all(home.join("Campus")).unwrap();
    let mut config = AgentConfig::new(home.clone(), vec![home.join(".local/bin")], None);
    config.grace = Duration::from_millis(300);
    config.poll_wait = Duration::from_secs(5);
    tune(&mut config);
    Fx {
        tmp,
        sessions: VaultSessions::new(vec![home]),
        options: ApiOptions {
            allowed_origins: vec![ORIGIN.into()],
            token: TOKEN.into(),
        },
        agent: Agent::new(config),
    }
}

impl Fx {
    fn home(&self) -> PathBuf {
        self.agent.config.home.clone()
    }

    fn note(&self, name: &str) -> String {
        fs::read_to_string(self.home().join(name)).unwrap_or_default()
    }

    fn raw(&self, method: &str, path: &str, headers: &[(&str, &str)], body: &str) -> Response {
        let req = Request {
            method: method.into(),
            url: format!("{PREFIX}{path}"),
            headers: headers
                .iter()
                .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
                .collect(),
            body: body.as_bytes().to_vec(),
        };
        handle(&req, &self.sessions, &self.options, &self.agent)
    }

    fn call(&self, method: &str, path: &str, body: Value) -> (u16, Value) {
        let body = if body.is_null() {
            String::new()
        } else {
            body.to_string()
        };
        let headers = [("origin", ORIGIN), ("x-campus-capability", TOKEN)];
        let r = self.raw(method, path, &headers, &body);
        (r.status, r.json_body())
    }

    fn vault(&self) -> String {
        let path = self.home().join("Campus");
        self.sessions
            .open(&path.to_string_lossy(), false)
            .unwrap()
            .id
    }

    fn start(&self, agent: &str, prompt: &str) -> (u16, Value) {
        let vault = self.vault();
        self.call(
            "POST",
            "/run",
            json!({ "agent": agent, "vault": vault, "prompt": prompt }),
        )
    }

    fn started(&self, agent: &str) -> String {
        let (status, v) = self.start(agent, "hola");
        assert_eq!(status, 200, "{v}");
        format!("/run/{}", v["runId"].as_str().unwrap())
    }

    /// Poll like the page does, until done.
    fn drain(&self, job: &str) -> Vec<Value> {
        let (mut all, mut after) = (Vec::new(), 0);
        for _ in 0..200 {
            let (status, v) = self.call("GET", &format!("{job}?after={after}"), Value::Null);
            assert_eq!(status, 200, "{v}");
            all.extend(v["events"].as_array().unwrap().iter().cloned());
            after = all.last().map_or(0, |e| e["seq"].as_u64().unwrap());
            if v["done"] == true {
                return all;
            }
        }
        panic!("never finished: {all:?}");
    }
}

fn last(events: &[Value]) -> (&Value, &str) {
    let done = events.last().unwrap();
    assert_eq!(done["type"], "done");
    (&done["ok"], done["reason"].as_str().unwrap())
}

fn alive(pid: &str) -> bool {
    // SAFETY: signal 0 only asks whether the process exists.
    unsafe { libc::kill(pid.trim().parse().unwrap(), 0) == 0 }
}

fn until(what: &str, mut check: impl FnMut() -> bool) {
    let end = Instant::now() + Duration::from_secs(5);
    while !check() {
        assert!(Instant::now() < end, "never happened: {what}");
        std::thread::sleep(Duration::from_millis(20));
    }
}

// ---------------------------------------------------------------- the gate

#[test]
fn refusals_come_in_the_vault_api_order() {
    let f = fx(|_| {});
    let evil = [("origin", "https://evil.example")];
    // A wrong origin loses before the token, the method and the body are read.
    let r = f.raw("PATCH", "/run", &evil, "{");
    assert_eq!(
        (r.status, &r.json_body()["code"]),
        (403, &json!("origin_not_allowed"))
    );
    assert_eq!(r.header("access-control-allow-origin"), None);

    let r = f.raw("PATCH", "/run", &[("origin", ORIGIN)], "{");
    assert_eq!(
        (r.status, &r.json_body()["code"]),
        (401, &json!("unauthorized"))
    );
    let r = f.raw("GET", "/status", &[("x-campus-capability", "no")], "");
    assert_eq!(r.status, 401);

    let with = [("origin", ORIGIN), ("x-campus-capability", TOKEN)];
    assert_eq!(f.raw("GET", "/run", &with, "{").status, 405);
    assert_eq!(f.raw("POST", "/run", &with, "{").status, 400);
    assert_eq!(f.raw("POST", "/nada", &with, "").status, 404);
    assert_eq!(f.raw("POST", "extra/run", &with, "").status, 404);

    // Same-origin GETs carry no Origin header: the token is what counts.
    let alone = [("x-campus-capability", TOKEN)];
    assert_eq!(f.raw("GET", "/status", &alone, "").status, 200);
}

#[test]
fn preflight_answers_only_a_listed_origin() {
    let f = fx(|_| {});
    let ok = f.raw("OPTIONS", "/run", &[("origin", ORIGIN)], "");
    assert_eq!(ok.status, 204);
    assert_eq!(
        ok.header("access-control-allow-methods"),
        Some("GET, POST, PUT, DELETE")
    );
    let no = f.raw("OPTIONS", "/run", &[("origin", "null")], "");
    assert_eq!(no.status, 403);
}

// ------------------------------------------------------------------ a run

#[test]
fn a_run_gets_the_vault_the_prompt_and_nothing_else() {
    let f = fx(|_| {});
    let home = f.home();
    let out = home.display();
    fake_cli(
        &home,
        "claude",
        &format!(
            r#"pwd > {out}/cwd; cat > {out}/stdin; env > {out}/env; for a in "$@"; do echo "$a"; done > {out}/argv
echo '{{"type":"system","subtype":"init","session_id":"{SESSION}"}}'
echo 'esto no es json'
echo '{{"type":"stream_event","event":{{"type":"message_start"}}}}'
echo '{{"type":"stream_event","event":{{"type":"content_block_start","content_block":{{"type":"text"}}}}}}'
echo '{{"type":"stream_event","event":{{"type":"content_block_delta","delta":{{"type":"text_delta","text":"hola "}}}}}}'
echo '{{"type":"stream_event","event":{{"type":"content_block_delta","delta":{{"type":"text_delta","text":"ñandú"}}}}}}'
echo '{{"type":"assistant","message":{{"content":[{{"type":"text","text":"hola ñandú"}},{{"type":"tool_use","name":"Read","input":{{"file_path":"{out}/Campus/am2/nota.md"}}}}]}}}}'
echo '{{"type":"user","message":{{"content":[{{"type":"tool_result","content":"CONTENIDO"}}]}}}}'
echo '{{"type":"result","subtype":"success","is_error":false}}'"#
        ),
    );
    let prompt = "--dangerously-skip-permissions $(touch x) `id`\n¿qué es?";
    let vault = f.vault();
    let (status, v) = f.call(
        "POST",
        "/run",
        json!({ "agent": "claude", "vault": vault, "prompt": prompt, "resume": SESSION }),
    );
    assert_eq!(status, 200, "{v}");
    let events = f.drain(&format!("/run/{}", v["runId"].as_str().unwrap()));

    assert_eq!(f.note("stdin"), prompt);
    assert_eq!(f.note("cwd").trim(), home.join("Campus").to_string_lossy());
    let argv = f.note("argv");
    assert!(
        !argv.contains("dangerously") && !argv.contains("qué"),
        "{argv}"
    );
    assert!(argv.contains(&format!("--resume\n{SESSION}\n")), "{argv}");
    let env = f.note("env");
    assert!(env.contains("GIT_DIR=/var/empty"));
    // Cargo's own variables are in this process and must not be in the child.
    assert!(!env.contains("CARGO"), "{env}");

    let kinds: Vec<_> = events.iter().map(|e| e["type"].as_str().unwrap()).collect();
    assert_eq!(kinds, ["session", "text", "text", "tool", "done"]);
    assert_eq!(events[0]["sessionId"], SESSION);
    assert_eq!(events[2]["text"], "ñandú");
    assert_eq!(events[3]["detail"], "am2/nota.md");
    assert!(!json!(events).to_string().contains("CONTENIDO"));
    assert_eq!(last(&events), (&json!(true), "completed"));
    let seqs: Vec<_> = events.iter().map(|e| e["seq"].as_u64().unwrap()).collect();
    assert_eq!(seqs, [1, 2, 3, 4, 5]);
}

#[test]
fn codex_lines_become_the_same_events() {
    let f = fx(|_| {});
    let out = f.home();
    let out = out.display();
    fake_cli(
        &f.home(),
        "codex",
        &format!(
            r#"cat >/dev/null; for a in "$@"; do echo "$a"; done > {out}/argv
echo '{{"type":"thread.started","thread_id":"{SESSION}"}}'
echo '{{"type":"error","message":"Reconnecting... 1/5"}}'
echo '{{"type":"item.started","item":{{"id":"a","type":"command_execution","command":"/bin/zsh -c '"'\\\\''cat nota.md'\\\\''"'"}}}}'
echo '{{"type":"item.completed","item":{{"id":"a","type":"command_execution","command":"x","aggregated_output":"SECRETO"}}}}'
echo '{{"type":"item.completed","item":{{"id":"b","type":"agent_message","text":"uno"}}}}'
echo '{{"type":"item.completed","item":{{"id":"c","type":"agent_message","text":"dos"}}}}'
echo '{{"type":"turn.completed"}}'"#
        ),
    );
    let events = f.drain(&f.started("codex"));
    let text: String = events.iter().filter_map(|e| e["text"].as_str()).collect();
    assert_eq!(text, "uno\n\ndos");
    let tools: Vec<_> = events.iter().filter(|e| e["type"] == "tool").collect();
    assert_eq!(tools.len(), 1, "{events:?}");
    assert_eq!(tools[0]["name"], "command");
    assert!(!json!(events).to_string().contains("SECRETO"));
    assert_eq!(last(&events), (&json!(true), "completed"));

    let argv = f.note("argv");
    assert!(argv.starts_with("exec\n--json\n"), "{argv}");
    assert!(argv.contains("--sandbox\nread-only\n"));
    assert!(argv.contains("--disable\napps\n--disable\nhooks\n"));
    // Not listed by this version: naming it would be a hard error.
    assert!(!argv.contains("computer_use"));
    assert!(argv.ends_with("-\n"));
}

#[test]
fn the_flags_stay_read_only() {
    let vault = Path::new("/v");
    let join = |cli, resume| -> String {
        cli::arguments(cli, vault, resume, &["hooks"])
            .iter()
            .map(|a| a.to_string_lossy().into_owned())
            .collect::<Vec<_>>()
            .join(" ")
    };
    for resume in [None, Some(SESSION)] {
        let claude = join(Cli::Claude, resume);
        for flag in [
            "--restricted",
            "--safe-mode",
            "--strict-mcp-config",
            "--tools Read,Grep,Glob",
            "--permission-mode dontAsk",
        ] {
            assert!(claude.contains(flag), "{claude}");
        }
        let codex = join(Cli::Codex, resume);
        for flag in [
            "--sandbox read-only",
            "--ignore-user-config",
            r#"approval_policy="never""#,
            r#"web_search="disabled""#,
            "--cd /v",
        ] {
            assert!(codex.contains(flag), "{codex}");
        }
        for args in [claude, codex] {
            assert!(!args.contains("dangerously") && !args.contains("--add-dir"));
        }
    }
}

#[test]
fn a_run_refuses_what_it_should_not_start() {
    let f = fx(|_| {});
    let vault = f.vault();
    let run = |body: Value| {
        let (status, v) = f.call("POST", "/run", body);
        (status, v["code"].as_str().unwrap_or("").to_owned())
    };
    let ok = json!({ "agent": "claude", "vault": vault, "prompt": "hola" });
    let with = |k: &str, v: Value| {
        let mut body = ok.clone();
        body[k] = v;
        body
    };
    assert_eq!(run(with("agent", json!("sh"))).0, 400);
    assert_eq!(run(with("agent", json!("../claude"))).0, 400);
    assert_eq!(run(with("prompt", json!("  "))).0, 400);
    assert_eq!(
        run(with("prompt", json!("x".repeat(MAX_PROMPT + 1)))).0,
        413
    );
    for id in [
        "--last",
        "mi sesión",
        "",
        "01a2a633-c02a-76c0-b529-ab960222758-",
    ] {
        assert_eq!(run(with("resume", json!(id))).0, 400, "{id}");
    }
    // A path is not a vault, even a real one inside the allowed roots.
    let path = f.home().join("Campus");
    let refused = run(with("vault", json!(path.to_string_lossy())));
    assert_eq!(refused, (404, "unknown_vault".into()));
    assert_eq!(run(ok.clone()), (409, "agent_unavailable".into()));

    // The folder was swapped for a link to somewhere else after opening it.
    fs::remove_dir(&path).unwrap();
    std::os::unix::fs::symlink("/etc", &path).unwrap();
    assert_eq!(run(ok), (404, "root_unreadable".into()));
}

#[test]
fn one_run_at_a_time_per_folder_and_cancel_kills_the_whole_tree() {
    let f = fx(|_| {});
    let home = f.home();
    let out = home.display();
    // Ignores the polite signal, and starts a child in a group of its own,
    // which is what Codex does with every command.
    fake_cli(
        &home,
        "claude",
        &format!(
            "trap '' TERM\n/usr/bin/perl -e 'setpgrp(0,0); $SIG{{TERM}}=\"IGNORE\"; sleep 60' &\necho $! > {out}/child; echo $$ > {out}/parent\nwhile :; do sleep 1; done"
        ),
    );
    let job = f.started("claude");
    until("pids written", || !f.note("parent").is_empty());

    // Opening the same folder twice gives two ids and still one slot.
    let (status, v) = f.start("claude", "otra");
    assert_eq!((status, &v["code"]), (409, &json!("run_in_progress")));

    let (parent, child) = (f.note("parent"), f.note("child"));
    assert!(alive(&parent) && alive(&child));
    assert_eq!(f.call("POST", &format!("{job}/cancel"), Value::Null).0, 200);
    assert!(!alive(&parent));
    until("grandchild gone", || !alive(&child));
    assert_eq!(last(&f.drain(&job)), (&json!(false), "cancelled"));

    // The slot is free again.
    let again = f.started("claude");
    f.call("POST", &format!("{again}/cancel"), Value::Null);
    assert_eq!(f.call("POST", "/run/nope/cancel", Value::Null).0, 404);
}

#[test]
fn time_output_and_silence_are_bounded() {
    let f = fx(|c| c.run_wall = Duration::from_millis(300));
    fake_cli(&f.home(), "claude", "sleep 60");
    assert_eq!(last(&f.drain(&f.started("claude"))).1, "timeout");

    let f = fx(|_| {});
    let line = format!(
        r#"{{"type":"item.completed","item":{{"id":"a","type":"agent_message","text":"{}"}}}}"#,
        "x".repeat(4000)
    );
    fake_cli(
        &f.home(),
        "codex",
        &format!("while :; do echo '{line}'; done"),
    );
    let events = f.drain(&f.started("codex"));
    assert_eq!(last(&events).1, "output_limit");
    let shown: usize = events
        .iter()
        .filter_map(|e| e["text"].as_str())
        .map(str::len)
        .sum();
    assert!(shown <= MAX_TEXT);

    // Nobody polls: the page is gone.
    let f = fx(|c| c.run_unread = Duration::from_millis(200));
    fake_cli(&f.home(), "claude", "sleep 60");
    let job = f.started("claude");
    std::thread::sleep(Duration::from_millis(900));
    assert_eq!(last(&f.drain(&job)).1, "abandoned");
}

#[test]
fn a_failed_run_says_why() {
    let f = fx(|_| {});
    fake_cli(
        &f.home(),
        "claude",
        r#"echo '{"type":"assistant","message":{"model":"<synthetic>","content":[{"type":"text","text":"Not logged in"}]}}'
echo '{"type":"result","subtype":"success","is_error":true,"result":"Not logged in · Please run /login"}'; exit 1"#,
    );
    let events = f.drain(&f.started("claude"));
    assert_eq!(events.len(), 2, "{events:?}");
    assert_eq!(events[0]["code"], "not_logged_in");

    fake_cli(
        &f.home(),
        "codex",
        "echo aviso >&2; echo 'Error: se rompió' >&2; exit 3",
    );
    let events = f.drain(&f.started("codex"));
    assert_eq!(events[0]["code"], "agent_failed");
    assert_eq!(events[0]["message"], "Error: se rompió");
}

#[test]
fn shutdown_leaves_nothing_running() {
    let f = fx(|_| {});
    fake_cli(
        &f.home(),
        "claude",
        &format!("echo $$ > {}/parent; exec sleep 60", f.home().display()),
    );
    f.started("claude");
    until("pid written", || !f.note("parent").is_empty());
    f.agent.shutdown();
    assert!(!alive(&f.note("parent")));
    assert_eq!(f.start("claude", "hola").1["code"], "closing");
}

#[test]
fn a_poll_waits_and_then_answers() {
    let f = fx(|c| c.poll_wait = Duration::from_millis(400));
    fake_cli(&f.home(), "claude", "sleep 60");
    let job = f.started("claude");
    let asked = Instant::now();
    let (_, v) = f.call("GET", &job, Value::Null);
    assert!(asked.elapsed() >= Duration::from_millis(390));
    assert_eq!(v, json!({ "events": [], "done": false }));
    assert_eq!(f.call("GET", &format!("{job}?after=x"), Value::Null).0, 400);
    // A run is not a dictation.
    let as_dictation = job.replace("/run/", "/dictation/");
    assert_eq!(f.call("GET", &as_dictation, Value::Null).0, 404);
    f.agent.shutdown();
}

// ----------------------------------------------------------------- status

#[test]
fn status_reports_what_is_installed() {
    let f = fx(|_| {});
    fake_cli(&f.home(), "claude", "exit 1");
    let (status, v) = f.call("GET", "/status", Value::Null);
    assert_eq!(status, 200);
    assert_eq!(
        v["agents"],
        json!({
            "claude": { "available": true, "version": "9.8.7" },
            "codex": { "available": false, "version": null },
        })
    );
    assert_eq!(v["dictation"]["local"]["available"], false);
    assert_eq!(
        cli::version_number("2.1.357 (Claude Code)").unwrap(),
        "2.1.357"
    );
}

// -------------------------------------------------------------- dictation

fn with_helper(body: &str) -> Fx {
    let f = fx(|c| c.helper = Some(c.home.join("campus-dictation")));
    script(&f.home().join("campus-dictation"), body);
    f
}

#[test]
fn dictation_speaks_the_helper_protocol() {
    let f = with_helper(
        r#"[ "$1 $2 $3" = "record local es-AR" ] || exit 9
echo '{"type":"preparing"}'
echo '{"type":"level","level":0.2}'
echo '{"type":"level","level":7}'
echo '{"type":"partial","text":"hola"}'
echo '{"type":"partial","text":"hola qué"}'
read order; [ "$order" = stop ] || exit 9
echo '{"type":"final","text":"hola qué tal"}'"#,
    );
    let body = json!({ "engine": "local", "locale": "es-AR" });
    let (status, v) = f.call("POST", "/dictation/start", body.clone());
    assert_eq!(status, 200, "{v}");
    let job = format!("/dictation/{}", v["id"].as_str().unwrap());
    let (_, busy) = f.call("POST", "/dictation/start", body);
    assert_eq!(busy["code"], "dictation_in_progress");

    let mut seen = Value::Null;
    until("last partial", || {
        seen = f.call("GET", &job, Value::Null).1;
        seen["events"].to_string().contains("hola qué")
    });
    // Only the latest level and the latest partial are kept.
    let count = |kind| {
        let events = seen["events"].as_array().unwrap();
        events.iter().filter(|e| e["type"] == kind).count()
    };
    assert_eq!((count("level"), count("partial")), (1, 1), "{seen}");
    assert_eq!(f.call("POST", &format!("{job}/stop"), Value::Null).0, 200);
    let events = f.drain(&job);
    assert!(
        events
            .iter()
            .any(|e| e["type"] == "level" && e["level"] == 1.0)
    );
    assert_eq!(events[events.len() - 2]["text"], "hola qué tal");
    assert_eq!(last(&events), (&json!(true), "completed"));
}

#[test]
fn dictation_errors_are_codes_and_cancel_frees_the_microphone() {
    let f = with_helper(
        r#"[ "$2" = groq ] && { echo '{"type":"error","code":"no_key","message":"gsk_secreta"}'; exit 1; }
echo $$ > "$HOME/pid"; exec sleep 60"#,
    );
    let start = |engine: &str| {
        let body = json!({ "engine": engine, "locale": "es-AR" });
        let (status, v) = f.call("POST", "/dictation/start", body);
        assert_eq!(status, 200, "{v}");
        format!("/dictation/{}", v["id"].as_str().unwrap())
    };
    let events = f.drain(&start("groq"));
    assert_eq!(events[0]["code"], "no_key");
    assert!(!json!(events).to_string().contains("gsk_"));
    assert_eq!(last(&events), (&json!(false), "failed"));

    let job = start("local");
    until("pid written", || !f.note("pid").is_empty());
    f.call("POST", &format!("{job}/cancel"), Value::Null);
    assert!(!alive(&f.note("pid")));
    assert_eq!(last(&f.drain(&job)).1, "cancelled");

    for (engine, locale) in [
        ("whisper", "es-AR"),
        ("local", "--help"),
        ("local", "../es"),
    ] {
        let body = json!({ "engine": engine, "locale": locale });
        assert_eq!(f.call("POST", "/dictation/start", body).0, 400);
    }
}

#[test]
fn the_groq_key_travels_only_through_stdin() {
    let f = with_helper(
        r#"echo "$@" >> "$HOME/argv"; env >> "$HOME/env"; cat > "$HOME/key"
[ "$1" = probe ] && echo '{"local":{"available":false,"reason":"locale_unsupported"},"groq":{"available":true,"hasKey":true,"key":"gsk_no"}}'
exit 0"#,
    );
    let key = "gsk_abcdefgh12345678";
    let (status, v) = f.call("PUT", "/groq-key", json!({ "key": format!(" {key}\n") }));
    assert_eq!((status, v), (200, json!({ "ok": true })));
    assert_eq!(f.note("key"), key);
    assert_eq!(f.note("argv"), "key-set\n");
    assert!(!f.note("env").contains(key));

    for bad in [
        json!(""),
        json!("con espacio adentro"),
        json!(null),
        json!(7),
    ] {
        let (status, v) = f.call("PUT", "/groq-key", json!({ "key": bad }));
        assert_eq!(status, 400);
        assert!(!v.to_string().contains("espacio"));
    }
    assert_eq!(f.call("DELETE", "/groq-key", Value::Null).0, 200);
    assert_eq!(f.call("GET", "/groq-key", Value::Null).0, 405);

    let (_, v) = f.call("GET", "/status", Value::Null);
    assert_eq!(v["dictation"]["local"]["reason"], "locale_unsupported");
    assert_eq!(v["dictation"]["groq"]["hasKey"], true);
    assert!(!v.to_string().contains("gsk_"));
    let _ = f.tmp.path();
}
