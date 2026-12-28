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
        "case \"$1\" in\n--version) echo '{name} 9.8.7'; exit;;\nfeatures) printf 'apps  stable  true\\nhooks  stable  true\\nshell_tool  stable  true\\nview_image  stable  true\\n'; exit;;\nesac\n{body}"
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
    // Never whatever this computer has running.
    config.local = vec![];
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
        cli::arguments(
            cli,
            Reach::Folder,
            vault,
            Some("some-model-1.5"),
            resume,
            &["hooks"],
        )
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
            "--model some-model-1.5",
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
            "--model some-model-1.5",
        ] {
            assert!(codex.contains(flag), "{codex}");
        }
        for args in [claude, codex] {
            assert!(!args.contains("dangerously") && !args.contains("--add-dir"));
        }
    }
}

/// Out to the web, but away from the folder and with nothing to open a file with.
#[test]
fn a_run_on_the_web_cannot_see_the_notes() {
    let f = fx(|_| {});
    let home = f.home();
    let out = home.display();
    let keep = format!(
        r#"cat >/dev/null; pwd > {out}/cwd; for a in "$@"; do echo "$a"; done > {out}/argv"#
    );
    fake_cli(
        &home,
        "claude",
        &format!(
            r#"{keep}
echo '{{"type":"assistant","message":{{"content":[{{"type":"tool_use","name":"WebFetch","input":{{"url":"https://a.org/x","prompt":"leé"}}}}]}}}}'
echo '{{"type":"result","subtype":"success","is_error":false}}'"#
        ),
    );
    fake_cli(
        &home,
        "codex",
        &format!(
            r#"{keep}
echo '{{"type":"item.started","item":{{"id":"a","type":"web_search","query":""}}}}'
echo '{{"type":"item.completed","item":{{"id":"a","type":"web_search","query":"ohm","action":{{"type":"search"}}}}}}'
echo '{{"type":"item.completed","item":{{"id":"b","type":"web_search","query":"","action":{{"type":"open_page","url":"https://b.org"}}}}}}'
echo '{{"type":"turn.completed"}}'"#
        ),
    );
    let vault = f.vault();
    let go = |agent: &str| {
        let (status, v) = f.call(
            "POST",
            "/run",
            json!({ "agent": agent, "vault": vault, "prompt": "hola", "web": true }),
        );
        assert_eq!(status, 200, "{v}");
        let events = f.drain(&format!("/run/{}", v["runId"].as_str().unwrap()));
        assert_eq!(last(&events), (&json!(true), "completed"));
        let cwd = PathBuf::from(f.note("cwd").trim());
        assert!(!cwd.starts_with(home.join("Campus")) && cwd.ends_with("investigar"));
        assert_eq!(fs::read_dir(&cwd).unwrap().count(), 0);
        let looked: Vec<String> = events
            .iter()
            .filter(|e| e["type"] == "tool")
            .map(|e| e["detail"].as_str().unwrap().to_owned())
            .collect();
        (f.note("argv"), looked)
    };

    let (argv, looked) = go("claude");
    assert!(
        argv.contains("--tools\nWebSearch,WebFetch\n") && !argv.contains("Read"),
        "{argv}"
    );
    assert_eq!(looked, ["https://a.org/x"]);
    let (argv, looked) = go("codex");
    assert!(argv.contains(r#"web_search="live""#), "{argv}");
    assert!(
        argv.contains("--disable\nshell_tool\n--disable\nview_image\n"),
        "{argv}"
    );
    assert_eq!(looked, ["ohm", "https://b.org"]);

    // Somebody left something there: it is not the empty place it has to be.
    let place = PathBuf::from(f.note("cwd").trim());
    fs::write(place.join("apunte.md"), "x").unwrap();
    let ask = |agent: &str| {
        f.call(
            "POST",
            "/run",
            json!({ "agent": agent, "vault": vault, "prompt": "hola", "web": true }),
        )
    };
    assert_eq!(ask("claude").1["code"], "web_unavailable");
    assert_eq!(ask("local").1["code"], "web_unavailable");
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
    for id in [
        "--last",
        "-x",
        "",
        "a b",
        "a\nb",
        "modelo ñ",
        &"m".repeat(81),
    ] {
        assert_eq!(run(with("model", json!(id))).0, 400, "{id}");
    }
    assert_eq!(run(with("model", json!(7))).0, 400);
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
fn a_run_that_is_told_to_stop_stops_at_once() {
    // As the app does in `main`: what holds the signals here must not hold them in a child.
    // On a thread of its own, so that the other tests keep theirs.
    let took = std::thread::spawn(|| {
        hold_termination_signals();
        let f = fx(|c| c.grace = Duration::from_secs(8));
        let out = f.home().join("pid");
        let body = format!("echo $$ > '{}'\nexec sleep 60", out.display());
        fake_cli(&f.home(), "claude", &body);
        let job = f.started("claude");
        until("pid written", || !f.note("pid").is_empty());
        let asked = Instant::now();
        assert_eq!(f.call("POST", &format!("{job}/cancel"), Value::Null).0, 200);
        assert!(!alive(&f.note("pid")));
        asked.elapsed()
    });
    let took = took.join().unwrap();
    assert!(
        took < Duration::from_secs(4),
        "it took the whole grace: {took:?}"
    );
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
            "local": { "available": false, "version": null, "models": [] },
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

/// A stand-in for Ollama or LM Studio: answers each request with the next of `says`,
/// and gives back what it was asked.
fn fake_model(says: Vec<String>) -> (u16, std::sync::mpsc::Receiver<String>) {
    use std::io::Read;
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let (tell, asked) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        for answer in says {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = Vec::new();
            let mut buffer = [0u8; 4096];
            loop {
                let text = String::from_utf8_lossy(&request).into_owned();
                if let Some((head, body)) = text.split_once("\r\n\r\n") {
                    let length = head
                        .lines()
                        .find_map(|l| l.strip_prefix("Content-Length: "))
                        .unwrap()
                        .parse::<usize>()
                        .unwrap();
                    if body.len() >= length {
                        break;
                    }
                }
                let n = stream.read(&mut buffer).unwrap();
                request.extend_from_slice(&buffer[..n]);
            }
            tell.send(String::from_utf8(request).unwrap()).unwrap();
            let _ = stream.write_all(answer.as_bytes());
        }
    });
    (port, asked)
}

fn local_fx(speaks: local::Speaks, says: Vec<String>) -> (Fx, std::sync::mpsc::Receiver<String>) {
    let (port, asked) = fake_model(says);
    let f = fx(|c| {
        c.local = vec![local::Server {
            id: "ollama",
            name: "Ollama",
            port,
            speaks,
        }];
    });
    (f, asked)
}

const OK: &str = "HTTP/1.1 200 OK\r\nContent-Type: x\r\n\r\n";

fn texts(events: &[Value]) -> String {
    events.iter().filter_map(|e| e["text"].as_str()).collect()
}

#[test]
fn a_model_on_this_computer_answers_and_remembers() {
    let piece = |text: &str, done: bool| {
        json!({ "message": { "content": text }, "done": done }).to_string() + "\n"
    };
    let (f, asked) = local_fx(
        local::Speaks::Ollama,
        vec![
            format!(
                "{OK}{}",
                json!({ "data": [{ "id": "x:cloud" }, { "id": "qwen3:8b" }] })
            ),
            format!(
                "{OK}{}{}{}",
                piece("<think>mm</think>", false),
                piece("hola ", false),
                piece("ñandú", true)
            ),
            format!("{OK}{}", piece("dos", true)),
        ],
    );
    let vault = f.vault();
    let run = |body: Value| {
        let (status, v) = f.call("POST", "/run", body);
        assert_eq!(status, 200, "{v}");
        f.drain(&format!("/run/{}", v["runId"].as_str().unwrap()))
    };
    // Without a model named, the first one that does not leave the computer.
    let events = run(json!({ "agent": "local", "vault": vault, "prompt": "uno" }));
    assert_eq!(texts(&events), "hola ñandú");
    assert_eq!(last(&events), (&json!(true), "completed"));
    assert!(asked.recv().unwrap().starts_with("GET /v1/models "));
    assert!(asked.recv().unwrap().contains("\"model\":\"qwen3:8b\""));
    let session = events[0]["sessionId"].as_str().unwrap();
    assert!(cli::is_session_id(session));

    let events = run(json!({
        "agent": "local", "vault": vault, "prompt": "y qué más",
        "model": "ollama/qwen3:8b", "resume": session,
    }));
    assert_eq!(texts(&events), "dos");
    let second = asked.recv().unwrap();
    let body: Value = serde_json::from_str(second.split_once("\r\n\r\n").unwrap().1).unwrap();
    let said: Vec<_> = body["messages"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| m["content"].as_str().unwrap())
        .collect();
    assert_eq!(said, ["uno", "hola ñandú", "y qué más"]);
}

#[test]
fn openai_chat_is_understood_and_a_cut_answer_is_not_a_whole_one() {
    let piece = |text: &str| {
        format!(
            "data: {}\n\n",
            json!({ "choices": [{ "delta": { "content": text } }] })
        )
    };
    let whole = format!("{OK}: ping\n\n{}{}data: [DONE]\n\n", piece("a"), piece("b"));
    let cut = format!("{OK}{}", piece("a"));
    let missing = "HTTP/1.1 404 Not Found\r\n\r\n{\"error\":{\"message\":\"no such model\"}}";
    let (f, _asked) = local_fx(local::Speaks::OpenAi, vec![whole, cut, missing.into()]);
    let vault = f.vault();
    let run = || {
        let body = json!({ "agent": "local", "vault": vault, "prompt": "p", "model": "ollama/m" });
        let (_, v) = f.call("POST", "/run", body);
        f.drain(&format!("/run/{}", v["runId"].as_str().unwrap()))
    };
    let events = run();
    assert_eq!(
        (texts(&events).as_str(), last(&events).1),
        ("ab", "completed")
    );
    let events = run();
    assert_eq!((texts(&events).as_str(), last(&events).1), ("a", "failed"));
    let events = run();
    let error = &events[events.len() - 2];
    assert_eq!(error["code"], "local_model_missing");
    assert_eq!(error["message"], "no such model");
}

#[test]
fn without_a_model_on_this_computer_it_says_so() {
    let f = fx(|c| c.local = vec![]);
    let vault = f.vault();
    let ask = |extra: Value| {
        let mut body = json!({ "agent": "local", "vault": vault, "prompt": "p" });
        body.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        let (status, v) = f.call("POST", "/run", body);
        (status, v["code"].as_str().unwrap_or("").to_owned())
    };
    let none = (409, "local_unavailable".to_owned());
    assert_eq!(ask(json!({})), none);
    assert_eq!(ask(json!({ "model": "ollama/qwen" })), none);
    let (_, status) = f.call("GET", "/status", Value::Null);
    assert_eq!(status["agents"]["local"]["available"], false);
}

#[test]
fn a_question_nobody_answered_is_still_part_of_the_conversation() {
    let answer = json!({ "message": { "content": "ahora sí" }, "done": true });
    let (f, asked) = local_fx(
        local::Speaks::Ollama,
        vec![
            "HTTP/1.1 500 Oops\r\n\r\n".into(),
            format!("{OK}{answer}\n"),
        ],
    );
    let vault = f.vault();
    let run = |prompt: &str, resume: Value| {
        let body = json!({
            "agent": "local", "vault": vault, "prompt": prompt,
            "model": "ollama/m", "resume": resume,
        });
        let (status, v) = f.call("POST", "/run", body);
        assert_eq!(status, 200, "{v}");
        f.drain(&format!("/run/{}", v["runId"].as_str().unwrap()))
    };
    let events = run("Sos un tutor. ¿Qué es un límite?", Value::Null);
    assert_eq!(last(&events).1, "failed");
    let events = run("¿Y?", events[0]["sessionId"].clone());
    assert_eq!(texts(&events), "ahora sí");
    asked.recv().unwrap();
    let request = asked.recv().unwrap();
    let body: Value = serde_json::from_str(request.split_once("\r\n\r\n").unwrap().1).unwrap();
    // One turn: some models refuse two in a row from the same side.
    assert_eq!(
        body["messages"],
        json!([{ "role": "user", "content": "Sos un tutor. ¿Qué es un límite?\n\n¿Y?" }])
    );
}

/// A conversation that has the notes in it cannot be taken out to the web, nor one
/// that read a page be let into the folder.
#[test]
fn a_conversation_stays_on_its_side() {
    let f = fx(|_| {});
    fake_cli(
        &f.home(),
        "codex",
        &format!(
            r#"cat >/dev/null; case "$*" in *live*) id={WEB};; *) id={SESSION};; esac
echo "{{\"type\":\"thread.started\",\"thread_id\":\"$id\"}}"
echo '{{"type":"turn.completed"}}'"#
        ),
    );
    const WEB: &str = "02a2a633-c02a-76c0-b529-ab960222758d";
    let vault = f.vault();
    let run = |web: bool, resume: Option<&str>| {
        let (status, v) = f.call(
            "POST",
            "/run",
            json!({ "agent": "codex", "vault": vault, "prompt": "p", "web": web, "resume": resume }),
        );
        if status == 200 {
            f.drain(&format!("/run/{}", v["runId"].as_str().unwrap()));
        }
        (status, v["code"].as_str().unwrap_or("").to_owned())
    };
    assert_eq!(run(false, None).0, 200);
    assert_eq!(run(true, None).0, 200);
    assert_eq!(run(true, Some(SESSION)), (409, "session_lost".into()));
    assert_eq!(run(false, Some(WEB)), (409, "session_lost".into()));
    assert_eq!(run(true, Some(WEB)).0, 200);
    assert_eq!(run(false, Some(SESSION)).0, 200);
}

#[test]
fn what_it_leaves_behind_does_not_hold_the_answer() {
    let f = fx(|_| {});
    // One of its own group, and one that left it: both go on talking.
    fake_cli(
        &f.home(),
        "claude",
        r#"while :; do echo '{}'; sleep 0.05; done &
/usr/bin/perl -e 'setpgrp(0,0); $|=1; for (1..400) { print "{}\n"; select(undef,undef,undef,0.05) }' &
echo '{"type":"result","subtype":"success","is_error":false}'"#,
    );
    let asked = Instant::now();
    assert_eq!(last(&f.drain(&f.started("claude"))).1, "completed");
    assert!(
        asked.elapsed() < Duration::from_secs(8),
        "{:?}",
        asked.elapsed()
    );
}
