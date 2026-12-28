use std::os::unix::fs::PermissionsExt;
use std::time::Instant;

use campus_core::repo::PIECE;

use super::*;

/// Stands in for the native voice: writes the file it is told to, and says how it went.
const SPEAKER: &str = r#"#!/bin/sh
input=$(cat)
out=$(printf '%s' "$input" | sed 's/.*"out":"\([^"]*\)".*/\1/')
case "$input" in *trabado*) dirname "$out" > "$HOME/desk"; echo $$ > "$HOME/pid"; sleep 30;; esac
case "$input" in *lleno*) echo '{"error":"cannot_write"}'; exit 1;; esac
case "$input" in *mudo*) echo '{"error":"no_voice"}'; exit 1;; esac
printf '%s' "$input" > "$out"
echo '{"line":1}'
echo '{"seconds":3.5,"marks":[0,1.25]}'
"#;

/// Stands in for llama-tts: the first try goes on and on, the second is right.
const ENGINE_SCRIPT: &str = r#"#!/bin/sh
while [ $# -gt 0 ]; do case "$1" in
  --output) out=$2;; --seed) seed=$2;; --tts-speaker-file) who=$2;; esac; shift; done
long=2; [ "$seed" = 1 ] && long=60
{ printf 'RIFF____WAVEfmt 0123456789ab'; printf '\020\047\000\000'; printf '0123data____'
  head -c "$((long * 10000))" /dev/zero; } > "$out"
echo "$seed $who" >> "$(dirname "$0")/said.txt"
"#;

/// Stands in for Codex: it says who it is, draws, and tells what it was started with.
const DRAWER: &str = r#"#!/bin/sh
here=$(dirname "$0")
if [ "$1" = features ]; then
  printf 'image_generation stable true\nshell_tool stable true\napps stable true\n'; exit; fi
echo "$@" > "$here/pedido.txt"
cat >> "$here/pedido.txt"
id=01a29b13-4993-7382-886a-13175c1c8b98
mkdir -p "$HOME/.codex/generated_images/$id"
echo dibujado > "$HOME/.codex/generated_images/$id/exec-1.png"
echo "{\"type\":\"thread.started\",\"thread_id\":\"$id\"}"
echo '{"type":"turn.completed"}'
"#;

impl Voice {
    /// Photographs and Codex, from this same computer.
    fn with_far(mut self, far: &Path) -> Self {
        let inner = Arc::get_mut(&mut self.0).unwrap();
        let base = format!("file://{}/", far.display());
        inner.commons = Commons {
            api: format!("{base}buscar.json"),
            hosts: vec![base],
        };
        inner.painter = Painter::new(inner.home.clone(), vec![far.into()]);
        inner.breath = Duration::ZERO;
        self
    }
}

struct Setup {
    folder: tempfile::TempDir,
    sessions: VaultSessions,
    voice: Voice,
    vault: String,
}

fn program(path: &Path, text: &str) {
    std::fs::write(path, text).unwrap();
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).unwrap();
}

fn sha(path: &Path) -> String {
    let out = Command::new("/usr/bin/shasum")
        .args(["-a", "256"])
        .arg(path)
        .output()
        .unwrap();
    String::from_utf8(out.stdout).unwrap()[..64].to_owned()
}

fn setup() -> Setup {
    let folder = tempfile::tempdir().unwrap();
    let vault = folder.path().join("apuntes");
    std::fs::create_dir_all(&vault).unwrap();
    program(&folder.path().join(HELPER), SPEAKER);
    // What it would bring, served from this same computer.
    let far = folder.path().join("lejos");
    std::fs::create_dir_all(far.join("llama")).unwrap();
    program(&far.join("llama/llama-tts"), ENGINE_SCRIPT);
    assert!(
        Command::new("/usr/bin/tar")
            .args(["-czf", "motor.tar.gz", "llama"])
            .current_dir(&far)
            .status()
            .unwrap()
            .success()
    );
    std::fs::write(far.join(SPEECH), "habla").unwrap();
    std::fs::write(far.join(SOUND), "sonido").unwrap();
    let parts = [ENGINE, SPEECH, SOUND]
        .map(|name| Part {
            name,
            url: format!("file://{}", far.join(name).display()),
            size: size_of(&far.join(name)),
            sha256: sha(&far.join(name)),
        })
        .to_vec();
    let sessions = VaultSessions::new(vec![folder.path().canonicalize().unwrap()]);
    let id = sessions
        .open(&vault.canonicalize().unwrap().to_string_lossy(), false)
        .unwrap()
        .id;
    Setup {
        voice: Voice::new(
            folder.path().into(),
            Some(folder.path().join(HELPER)),
            Some(folder.path().join("voces")),
            parts,
            "=file",
        )
        .with_far(&far),
        sessions,
        vault: id,
        folder,
    }
}

impl Setup {
    fn send(&self, what: &str, mut body: Value, token: &str) -> Response {
        if body.get("vault").is_none() {
            body["vault"] = json!(self.vault);
        }
        let options = ApiOptions {
            allowed_origins: vec![],
            token: "t".into(),
        };
        handle(
            &Request {
                method: "POST".into(),
                url: format!("{PREFIX}/{what}"),
                headers: vec![("x-campus-capability".into(), token.into())],
                body: body.to_string().into_bytes(),
            },
            &self.sessions,
            &options,
            &self.voice,
        )
    }
    fn ask(&self, what: &str, body: Value) -> (u16, Value) {
        let answer = self.send(what, body, "t");
        (answer.status, answer.json_body())
    }
    fn make(&self, title: &str, words: &str) -> (u16, Value) {
        let lines = json!([{ "who": 0, "text": words }, { "who": 1, "text": "Dale, contame." }]);
        self.ask("make", json!({ "title": title, "lines": lines }))
    }
    fn until(&self, done: impl Fn(&Value) -> bool) -> Value {
        let start = Instant::now();
        loop {
            let now = self.ask("status", json!({})).1;
            if done(&now) {
                return now;
            }
            assert!(start.elapsed() < Duration::from_secs(20), "{now}");
            std::thread::sleep(Duration::from_millis(20));
        }
    }
    fn recorded(&self) -> Value {
        self.until(|s| s["recording"] == json!(false))["job"].clone()
    }
}

#[test]
fn the_macs_own_voices_work_from_the_first_minute() {
    let s = setup();
    let before = s.ask("status", json!({})).1;
    assert_eq!(before["local"]["state"], json!("absent"));
    assert_eq!(s.make("La derivada", "Hoy vemos la derivada.").0, 200);
    let job = s.recorded();
    assert_eq!(job["path"], json!("Audios/La derivada.m4a"));
    assert_eq!(job["marks"], json!([0.0, 1.25]));
    assert_eq!(job["problem"], Value::Null);

    // Heard again, byte by byte, and never over another one.
    let sound = s.send("read", json!({ "path": "Audios/La derivada.m4a" }), "t");
    assert_eq!(sound.status, 206);
    assert_eq!(sound.header("content-type"), Some("audio/mp4"));
    assert!(String::from_utf8_lossy(&sound.body).contains("Hoy vemos la derivada."));
    std::fs::write(
        s.folder.path().join("apuntes/Audios/La derivada (2).md"),
        "",
    )
    .unwrap();
    s.make("La derivada", "Otra vez.");
    assert_eq!(s.recorded()["path"], json!("Audios/La derivada (3).m4a"));
}

#[test]
fn ana_and_leo_are_brought_once_and_say_a_strange_line_again() {
    let s = setup();
    s.ask("bring", json!({}));
    let now = s.until(|s| s["local"]["state"] != json!("bringing"));
    assert_eq!(now["local"]["state"], json!("ready"), "{now}");
    assert_eq!(now["local"]["bytes"], now["local"]["total"]);

    s.make("Con tonada", "Hoy vemos la derivada, que mide un cambio.");
    let job = s.recorded();
    assert_eq!(job["problem"], Value::Null, "{job}");
    let store = s.folder.path().join("voces");
    let said = std::fs::read_to_string(store.join("motor/said.txt")).unwrap();
    let said: Vec<_> = said.lines().map(|l| (&l[..1], &l[l.len() - 7..])).collect();
    assert_eq!(
        said,
        [
            ("1", "ana.wav"),
            ("2", "ana.wav"),
            ("1", "leo.wav"),
            ("2", "leo.wav")
        ]
    );
    // What is joined is what they said, the second time.
    let sound = std::fs::read_to_string(s.folder.path().join("apuntes/Audios/Con tonada.m4a"));
    assert!(sound.unwrap().contains("0-1.wav"));

    assert_eq!(
        s.ask("forget", json!({})).1["local"]["state"],
        json!("absent")
    );
    assert!(!store.exists());
}

/// Serves `bytes` from where it is asked, and hangs up after a third of them.
fn cuts(bytes: Vec<u8>) -> u16 {
    use std::io::Read;
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            let mut asked = [0u8; 4096];
            let n = stream.read(&mut asked).unwrap();
            let asked = String::from_utf8_lossy(&asked[..n]).to_lowercase();
            let from = asked
                .split_once("range: bytes=")
                .and_then(|(_, rest)| rest.split('-').next()?.parse::<usize>().ok());
            let (at, whole) = (from.unwrap_or(0), bytes.len());
            let status = if from.is_some() { "206 Some" } else { "200 OK" };
            let head = format!(
                "HTTP/1.1 {status}\r\nContent-Length: {}\r\nContent-Range: bytes {at}-{}/{whole}\r\n\r\n",
                whole - at,
                whole - 1
            );
            let _ = stream.write_all(head.as_bytes());
            let _ = stream.write_all(&bytes[at..whole.min(at + whole / 3)]);
        }
    });
    port
}

#[test]
fn a_download_that_is_cut_goes_on_from_there() {
    let mut s = setup();
    let speech = vec![7u8; 300_000];
    let far = s.folder.path().join("lejos").join(SPEECH);
    std::fs::write(&far, &speech).unwrap();
    let inner = Arc::get_mut(&mut s.voice.0).unwrap();
    inner.schemes = "=file,http";
    inner.parts[1].size = 300_000;
    inner.parts[1].sha256 = sha(&far);
    inner.parts[1].url = format!("http://127.0.0.1:{}/{SPEECH}", cuts(speech));
    s.ask("bring", json!({}));
    let now = s.until(|s| s["local"]["state"] != json!("bringing"));
    assert_eq!(now["local"]["state"], json!("ready"), "{now}");
}

#[test]
fn without_a_network_what_was_brought_stays() {
    let mut s = setup();
    let store = s.folder.path().join("voces");
    std::fs::create_dir(&store).unwrap();
    std::fs::write(store.join(format!("{SPEECH}.part")), "hab").unwrap();
    std::fs::remove_file(s.folder.path().join("lejos").join(SPEECH)).unwrap();
    Arc::get_mut(&mut s.voice.0).unwrap().breath = Duration::ZERO;
    s.ask("bring", json!({}));
    let now = s.until(|s| s["local"]["state"] != json!("bringing"));
    assert_eq!(now["local"]["problem"], json!("no_network"));
    assert_eq!(size_of(&store.join(format!("{SPEECH}.part"))), 3);
}

#[test]
fn a_file_that_is_not_the_one_is_never_used() {
    let mut s = setup();
    Arc::get_mut(&mut s.voice.0).unwrap().parts[0].sha256 = "0".repeat(64);
    s.ask("bring", json!({}));
    let now = s.until(|s| s["local"]["state"] != json!("bringing"));
    assert_eq!(now["local"]["state"], json!("absent"));
    assert_eq!(now["local"]["problem"], json!("damaged"));
    assert!(!s.folder.path().join("voces/motor").exists());
    assert!(!s.folder.path().join("voces/motor.tar.gz.part").exists());
}

#[test]
fn one_at_a_time_and_it_can_be_stopped() {
    let s = setup();
    assert_eq!(s.make("Uno", "Algo trabado").0, 200);
    let (status, answer) = s.make("Dos", "Otra cosa");
    assert_eq!((status, &answer["code"]), (409, &json!("busy")));
    assert_eq!(s.ask("forget", json!({})).0, 200);
    s.ask("stop", json!({}));
    let job = s.recorded();
    assert_eq!(job["problem"], json!("stopped"));
    assert!(!s.folder.path().join("apuntes/Audios").exists());

    s.make("Tres", "mudo");
    assert_eq!(s.recorded()["problem"], json!("no_voice"));
    s.make("Cuatro", "lleno");
    assert_eq!(s.recorded()["problem"], json!("no_space"));
}

#[test]
fn it_asks_for_what_it_needs_and_reads_nothing_else() {
    let s = setup();
    assert_eq!(s.send("status", json!({}), "otra").status, 401);
    for title in ["", "../afuera", ".oculto", "a/b"] {
        assert_eq!(s.make(title, "Hola").0, 400, "{title}");
    }
    assert_eq!(s.make("Bien", "").0, 400);
    let third = json!({ "title": "x", "lines": [{ "who": 2, "text": "a" }] });
    assert_eq!(s.ask("make", third).0, 400);
    let lost = json!({ "vault": "otra", "title": "x", "lines": [{ "who": 0, "text": "a" }] });
    assert_eq!(s.ask("make", lost).0, 404);

    std::fs::write(s.folder.path().join("apuntes/nota.md"), "privado").unwrap();
    std::fs::write(s.folder.path().join("afuera.m4a"), "x").unwrap();
    for path in ["nota.md", "../afuera.m4a", "no.m4a", ""] {
        assert_eq!(s.ask("read", json!({ "path": path })).0, 404, "{path}");
    }
}

#[test]
fn how_long_a_line_takes_gives_it_away() {
    assert!(strange(90, 6.0) < f64::EPSILON);
    assert!(strange(10, 1.2) < f64::EPSILON);
    assert!(strange(90, 2.0) > 0.0);
    assert!(strange(90, 20.0) > strange(90, 13.0));
}

#[test]
fn what_is_brought_is_pinned() {
    for part in parts() {
        assert!(part.url.starts_with("https://"));
        assert_eq!(part.sha256.len(), 64);
        assert!(!part.url.contains("/main/") && !part.url.contains("latest"));
    }
}

#[test]
fn a_film_is_kept_with_its_words_and_says_whose_its_pictures_are() {
    let s = setup();
    let far = s.folder.path().join("lejos");
    std::fs::write(far.join("foto.jpg"), "una foto").unwrap();
    let info = json!({
        "mime": "image/jpeg", "width": 2000, "height": 1000,
        "thumburl": format!("file://{}/foto.jpg", far.display()),
        "descriptionurl": "https://commons.wikimedia.org/wiki/File:Foto.jpg",
        "extmetadata": { "LicenseShortName": { "value": "Public domain" } },
    });
    let answer = json!({ "query": { "pages": [{ "index": 1, "imageinfo": [info] }] } });
    std::fs::write(far.join("buscar.json"), answer.to_string()).unwrap();
    let make = |pictures: &str| {
        let body = json!({
            "title": "La pila", "pictures": pictures,
            "lines": [{ "who": 0, "text": "Volta la armó." }, { "who": 1, "text": "Mirá vos." }],
            "scenes": [
                { "line": 0, "kind": "title", "title": "La pila" },
                { "line": 1, "kind": "image", "title": "La de Volta", "find": "voltaic pile" },
            ],
        });
        assert_eq!(s.ask("make", body).0, 200);
        s.recorded()
    };

    let job = make("commons");
    assert_eq!(job["path"], json!("Videos/La pila.mp4"), "{job}");
    assert!(!s.folder.path().join("apuntes/Audios").exists());
    assert_eq!(
        job["pictures"],
        json!([{
            "title": "La de Volta",
            "credit": "Autor sin nombrar · dominio público · Wikimedia Commons",
            "page": "https://commons.wikimedia.org/wiki/File:Foto.jpg",
        }])
    );
    let film = s.send("read", json!({ "path": "Videos/La pila.mp4" }), "t");
    assert_eq!(film.header("content-type"), Some("video/mp4"));
    let script: Value = serde_json::from_slice(&film.body).unwrap();
    assert_eq!(script["scenes"][1]["at"], json!(1.25));
    assert!(
        script["scenes"][1]["image"]
            .as_str()
            .unwrap()
            .ends_with("foto-1.jpg")
    );

    // Nothing drawn: the photograph.
    let job = make("codex");
    assert!(
        job["pictures"][0]["credit"]
            .as_str()
            .unwrap()
            .contains("dominio")
    );
    program(&far.join("codex"), DRAWER);
    let job = make("codex");
    assert_eq!(
        job["pictures"][0]["credit"],
        json!("Imagen generada con Codex"),
        "{job}"
    );
    let asked = std::fs::read_to_string(far.join("pedido.txt")).unwrap();
    assert!(asked.contains("--disable apps") && asked.contains("--disable shell_tool"));
    assert!(!asked.contains("--disable image_generation") && asked.contains("voltaic pile"));

    // Nobody has a photograph of it: the film is made all the same.
    std::fs::write(far.join("buscar.json"), r#"{"batchcomplete":true}"#).unwrap();
    let job = make("commons");
    assert_eq!(
        (&job["pictures"], &job["problem"]),
        (&json!([]), &Value::Null)
    );
}

#[test]
fn closing_campus_ends_the_recording_and_leaves_nothing_behind() {
    let s = setup();
    let note = |name: &str| std::fs::read_to_string(s.folder.path().join(name)).unwrap_or_default();
    assert_eq!(s.make("Uno", "Algo trabado").0, 200);
    let start = Instant::now();
    while note("pid").is_empty() {
        assert!(start.elapsed() < Duration::from_secs(10));
        std::thread::sleep(Duration::from_millis(20));
    }
    s.voice.shutdown();
    let pid: i32 = note("pid").trim().parse().unwrap();
    // SAFETY: signal 0 only asks whether the process exists.
    assert_ne!(
        unsafe { libc::kill(pid, 0) },
        0,
        "it goes on without Campus"
    );
    assert!(!Path::new(note("desk").trim()).exists());
    // And nothing starts after.
    assert_eq!(s.make("Dos", "Otra").0, 409);
    s.ask("bring", json!({}));
    assert!(!s.folder.path().join("voces").exists());
}

#[test]
fn what_is_here_already_is_counted_and_a_half_that_is_too_long_is_not_kept() {
    let s = setup();
    let store = s.folder.path().join("voces");
    s.ask("bring", json!({}));
    let now = s.until(|s| s["local"]["state"] != json!("bringing"));
    let total = now["local"]["total"].as_u64().unwrap();
    std::fs::remove_file(store.join(SPEECH)).unwrap();
    // The engine is unpacked and its archive is gone: it still counts as brought.
    let now = s.ask("status", json!({})).1;
    assert_eq!(now["local"]["bytes"], json!(total - 5));

    std::fs::write(store.join(format!("{SPEECH}.part")), "mucho más largo").unwrap();
    s.ask("bring", json!({}));
    let now = s.until(|s| s["local"]["state"] != json!("bringing"));
    assert_eq!(now["local"]["state"], json!("ready"), "{now}");

    // Campus closed while it was unpacking: that goes too.
    std::fs::create_dir(store.join("motor.part")).unwrap();
    s.ask("forget", json!({}));
    assert!(!store.exists());
}

#[test]
fn a_title_the_folder_cannot_hold_is_refused_before_saying_a_word() {
    let s = setup();
    for title in ["¿Qué es?", "a\tb", "con", "Uno."] {
        let (status, _) = s.make(title, "Hola");
        assert_eq!(status, if title == "Uno." { 200 } else { 400 }, "{title}");
    }
    assert_eq!(s.recorded()["problem"], Value::Null);
}

#[test]
fn stopping_answers_when_it_is_true() {
    let s = setup();
    s.make("Uno", "Algo trabado");
    std::thread::sleep(Duration::from_millis(100));
    assert_eq!(s.ask("stop", json!({})).1["recording"], json!(false));
    assert_eq!(s.make("Dos", "Otra cosa").0, 200);
    s.recorded();
}

#[test]
fn a_disk_that_fills_up_while_drawing_is_said_as_it_is() {
    let s = setup();
    let make = |title: &str| {
        let body = json!({
            "title": "La pila", "lines": [{ "who": 0, "text": "Volta la armó." }],
            "scenes": [{ "line": 0, "kind": "title", "title": title }],
        });
        assert_eq!(s.ask("make", body).0, 200);
        s.recorded()["problem"].clone()
    };
    // The recording went well: it is the film that does not fit.
    assert_eq!(make("lleno"), json!("no_space"));
    assert_eq!(make("mudo"), json!("film_failed"));
    assert!(!s.folder.path().join("apuntes/Videos").exists());
}

#[test]
fn a_newer_engine_replaces_the_one_that_is_here_and_the_voices_stay() {
    let mut s = setup();
    s.ask("bring", json!({}));
    s.until(|s| s["local"]["state"] == json!("ready"));
    let far = s.folder.path().join("lejos");
    let store = s.folder.path().join("voces");
    // The voices are not anywhere else any more: bringing them again would fail.
    std::fs::remove_file(far.join(SPEECH)).unwrap();
    std::fs::remove_file(far.join(SOUND)).unwrap();
    program(
        &far.join("llama/llama-tts"),
        &format!("{ENGINE_SCRIPT}# nuevo\n"),
    );
    let packed = Command::new("/usr/bin/tar")
        .args(["-czf", "motor.tar.gz", "llama"])
        .current_dir(&far)
        .status();
    assert!(packed.unwrap().success());
    let engine = &mut Arc::get_mut(&mut s.voice.0).unwrap().parts[0];
    engine.size = size_of(&far.join(ENGINE));
    engine.sha256 = sha(&far.join(ENGINE));

    let now = s.ask("status", json!({})).1;
    assert_eq!(now["local"]["state"], json!("absent"));
    // All there but the engine.
    let voices = json!(size_of(&store.join(SPEECH)) + size_of(&store.join(SOUND)));
    assert_eq!(now["local"]["bytes"], voices);
    s.ask("bring", json!({}));
    let now = s.until(|s| s["local"]["state"] != json!("bringing"));
    assert_eq!(now["local"]["state"], json!("ready"), "{now}");
    let engine = std::fs::read_to_string(store.join("motor/llama-tts")).unwrap();
    assert!(engine.ends_with("# nuevo\n"));
}

#[test]
fn a_long_recording_is_read_in_pieces() {
    let s = setup();
    let whole: Vec<u8> = (0..PIECE + 1000).map(|i| (i % 251) as u8).collect();
    std::fs::write(s.folder.path().join("apuntes/largo.mp4"), &whole).unwrap();
    let from = |from: Value| s.send("read", json!({ "path": "largo.mp4", "from": from }), "t");
    let first = from(json!(0));
    assert_eq!(first.status, 206);
    assert_eq!(first.header("content-type"), Some("video/mp4"));
    assert_eq!(first.body.len() as u64, PIECE);
    let second = from(json!(PIECE));
    let total = whole.len();
    assert_eq!(
        second.header("content-range"),
        Some(format!("bytes {PIECE}-{}/{total}", total - 1).as_str())
    );
    assert!([first.body, second.body].concat() == whole);
    let after = from(json!(total));
    assert_eq!((after.status, after.body.len()), (416, 0));
    assert_eq!(from(json!(-1)).status, 400);
    // Nor in pieces is it a way to read the folder.
    std::fs::write(s.folder.path().join("apuntes/nota.md"), "privado").unwrap();
    let note = json!({ "path": "nota.md", "from": 0 });
    assert_eq!(s.ask("read", note).0, 404);
}
