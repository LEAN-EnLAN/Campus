use std::os::unix::fs::PermissionsExt;
use std::time::Instant;

use super::*;

/// Stands in for the native reader: a two-page paper, and vectors that only tell
/// whether a text talks about slopes.
const READER: &str = r#"#!/bin/sh
case "$1" in
read) case "$2" in *roto*) exit 2;; esac
  echo '{"page":1,"text":"La pendiente de la recta tangente en un punto.","scanned":true}'
  echo '{"page":2,"text":"El balance muestra el activo y el pasivo de la empresa.","scanned":false}';;
page) case "$2" in *roto*) exit 2;; esac; echo '{"pages":7,"jpeg":"/9j/'"$3"'AAA"}';;
embed) while read -r line; do case "$line" in *despacio*) sleep 1;; esac; case "$line" in
  *pendiente*|*inclinada*) echo '{"v":"fwA="}';; *) echo '{"v":"AH8="}';; esac; done;;
esac
"#;

struct Setup {
    folder: tempfile::TempDir,
    sessions: VaultSessions,
    options: ApiOptions,
    library: Library,
    vault: String,
}

fn setup() -> Setup {
    let folder = tempfile::tempdir().unwrap();
    let vault = folder.path().join("apuntes");
    std::fs::create_dir_all(vault.join("Análisis")).unwrap();
    let helper = folder.path().join(HELPER);
    std::fs::write(&helper, READER).unwrap();
    std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o755)).unwrap();
    std::fs::write(
        vault.join("Análisis/Límites.md"),
        "# Bolzano\nUna función continua que cambia de signo tiene una raíz.",
    )
    .unwrap();
    std::fs::write(vault.join("Análisis/libro.pdf"), "%PDF").unwrap();
    std::fs::write(vault.join("roto.pdf"), "%PDF").unwrap();
    std::fs::create_dir(vault.join(".campus")).unwrap();
    std::fs::write(
        vault.join(".campus/privado.md"),
        "Bolzano también está acá adentro.",
    )
    .unwrap();
    let sessions = VaultSessions::new(vec![folder.path().canonicalize().unwrap()]);
    let id = sessions
        .open(&vault.canonicalize().unwrap().to_string_lossy(), false)
        .unwrap()
        .id;
    let library = library(&folder);
    Setup {
        sessions,
        options: ApiOptions {
            allowed_origins: vec![],
            token: "t".into(),
        },
        library,
        vault: id,
        folder,
    }
}

fn library(folder: &tempfile::TempDir) -> Library {
    Library::new(
        folder.path().into(),
        Some(folder.path().join(HELPER)),
        Some(folder.path().join("cache")),
    )
}

impl Setup {
    fn ask(&self, what: &str, mut body: Value) -> (u16, Value) {
        body["vault"] = json!(self.vault);
        let answer = handle(
            &Request {
                method: "POST".into(),
                url: format!("{PREFIX}/{what}"),
                headers: vec![("x-campus-capability".into(), "t".into())],
                body: body.to_string().into_bytes(),
            },
            &self.sessions,
            &self.options,
            &self.library,
        );
        (answer.status, answer.json_body())
    }

    fn read_everything(&self) -> Value {
        self.ask("sync", json!({}));
        let started = Instant::now();
        loop {
            let state = self.ask("state", json!({})).1;
            if state["reading"] == json!(false) {
                return state;
            }
            assert!(started.elapsed() < Duration::from_secs(20), "{state}");
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    fn found(&self, body: Value) -> Vec<Value> {
        self.ask("search", body).1["passages"]
            .as_array()
            .unwrap()
            .clone()
    }
}

#[test]
fn a_folder_is_read_and_answers_by_words_and_by_meaning() {
    let s = setup();
    let state = s.read_everything();
    let files = state["files"].as_array().unwrap();
    assert_eq!(files.len(), 3, "hidden folders stay out: {state}");
    let broken = files.iter().find(|f| f["path"] == "roto.pdf").unwrap();
    assert_eq!(broken["problem"], json!("unreadable"));
    let book = files
        .iter()
        .find(|f| f["path"] == "Análisis/libro.pdf")
        .unwrap();
    assert_eq!(
        (&book["pages"], &book["scanned"]),
        (&json!(2), &json!(true))
    );

    let by_word = s.found(json!({ "query": "teorema de bolzano" }));
    assert_eq!(by_word[0]["path"], json!("Análisis/Límites.md"));
    assert_eq!(by_word[0]["heading"], json!("Bolzano"));
    // Not one word in common with the page it finds.
    let by_meaning = s.found(json!({ "query": "qué tan inclinada" }));
    assert_eq!(by_meaning[0]["path"], json!("Análisis/libro.pdf"));
    assert_eq!(by_meaning[0]["page"], json!(1));
}

#[test]
fn a_search_can_stay_inside_a_folder() {
    let s = setup();
    s.read_everything();
    let inside = json!({ "query": "bolzano", "within": ["Análisis/libro.pdf"] });
    assert!(
        s.found(inside)
            .iter()
            .all(|p| p["path"] == "Análisis/libro.pdf")
    );
    assert!(
        s.found(json!({ "query": "bolzano", "within": ["Anál"] }))
            .is_empty()
    );
}

#[test]
fn only_what_changed_is_read_again_and_it_survives_a_restart() {
    let mut s = setup();
    s.read_everything();
    s.library = library(&s.folder);
    // The reader is gone: whatever answers now was kept.
    std::fs::write(s.folder.path().join(HELPER), "#!/bin/sh\nexit 1\n").unwrap();
    let note = s.folder.path().join("apuntes/Análisis/Límites.md");
    std::fs::write(&note, "El teorema de Weierstrass habla de máximos.").unwrap();
    s.read_everything();
    assert_eq!(
        s.found(json!({ "query": "weierstrass" }))[0]["path"],
        json!("Análisis/Límites.md")
    );
    assert_eq!(s.found(json!({ "query": "balance" }))[0]["page"], json!(2));
    std::fs::remove_file(note).unwrap();
    s.read_everything();
    assert!(s.found(json!({ "query": "weierstrass" })).is_empty());
    let kept = std::fs::read_dir(s.folder.path().join("cache"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap();
    assert_eq!(kept.metadata().unwrap().permissions().mode() & 0o777, 0o600);
}

#[test]
fn a_document_opens_and_nothing_else_does() {
    let mut s = setup();
    let opened = s.folder.path().join("opened");
    let opener = s.folder.path().join("opener");
    std::fs::write(
        &opener,
        format!("#!/bin/sh\necho \"$1\" > '{}'\n", opened.display()),
    )
    .unwrap();
    std::fs::set_permissions(&opener, std::fs::Permissions::from_mode(0o755)).unwrap();
    s.library.opener = opener;
    let inside = s.folder.path().join("apuntes");
    std::fs::write(inside.join("script.command"), "true").unwrap();
    std::fs::create_dir(inside.join("App.pdf")).unwrap();
    for path in ["script.command", "App.pdf", "../opener", "no está.pdf", ""] {
        assert_eq!(s.ask("open", json!({ "path": path })).0, 404, "{path}");
    }
    assert!(!opened.exists());
    let (status, body) = s.ask("open", json!({ "path": "Análisis/Límites.md" }));
    assert_eq!((status, &body["ok"]), (200, &json!(true)));
    let said = std::fs::read_to_string(opened).unwrap();
    assert!(said.trim().ends_with("Análisis/Límites.md"), "{said}");
}

#[test]
fn a_page_of_a_pdf_is_a_picture() {
    let s = setup();
    let page = |body: Value| {
        let mut body = body;
        body["vault"] = json!(s.vault);
        let request = Request {
            method: "POST".into(),
            url: format!("{PREFIX}/page"),
            headers: vec![("x-campus-capability".into(), "t".into())],
            body: body.to_string().into_bytes(),
        };
        handle(&request, &s.sessions, &s.options, &s.library)
    };
    let third = page(json!({ "path": "Análisis/libro.pdf", "page": 3 }));
    assert_eq!(third.status, 200);
    assert_eq!(third.header("content-type"), Some("image/jpeg"));
    assert_eq!(third.header("x-campus-pages"), Some("7"));
    assert_eq!(third.body[..3], [0xff, 0xd8, 0xff]);
    for path in [
        "roto.pdf",
        "Análisis/Límites.md",
        "../opener.pdf",
        "no está.pdf",
        "",
    ] {
        assert_eq!(page(json!({ "path": path })).status, 404, "{path}");
    }
    assert_eq!(
        page(json!({ "path": "Análisis/libro.pdf", "page": "3" })).status,
        400
    );
}

#[test]
fn anything_of_the_folder_can_be_shown_where_it_is_and_nothing_else() {
    let mut s = setup();
    let said = s.folder.path().join("said");
    let opener = s.folder.path().join("opener");
    std::fs::write(
        &opener,
        format!("#!/bin/sh\necho \"$@\" > '{}'\n", said.display()),
    )
    .unwrap();
    std::fs::set_permissions(&opener, std::fs::Permissions::from_mode(0o755)).unwrap();
    s.library.opener = opener;
    std::fs::write(s.folder.path().join("apuntes/instalar.command"), "true").unwrap();
    assert_eq!(s.ask("reveal", json!({ "path": "../said" })).0, 404);
    assert_eq!(s.ask("reveal", json!({ "path": "nada.zip" })).0, 404);
    assert_eq!(
        s.ask("reveal", json!({ "path": "instalar.command" })).0,
        200
    );
    let said = std::fs::read_to_string(said).unwrap();
    assert!(
        said.starts_with("-R ") && said.trim().ends_with("instalar.command"),
        "{said}"
    );
}

#[test]
fn the_gate_and_bad_requests() {
    let s = setup();
    let mut request = Request {
        method: "POST".into(),
        url: format!("{PREFIX}/state"),
        headers: vec![],
        body: b"{}".to_vec(),
    };
    let ask = |r: &Request| handle(r, &s.sessions, &s.options, &s.library).status;
    assert_eq!(ask(&request), 401);
    request.headers = vec![("x-campus-capability".into(), "t".into())];
    assert_eq!(ask(&request), 404, "no such vault");
    request.method = "GET".into();
    assert_eq!(ask(&request), 405);
    assert_eq!(s.ask("search", json!({ "query": " " })).0, 400);
    assert_eq!(s.ask("borrar", json!({})).0, 404);
}

#[test]
fn the_words_of_a_recording_are_not_a_source() {
    let s = setup();
    let audios = s.folder.path().join("apuntes/Audios");
    std::fs::create_dir(&audios).unwrap();
    let films = s.folder.path().join("apuntes/Videos");
    std::fs::create_dir_all(&films).unwrap();
    std::fs::write(films.join("Corto.mp4"), "x").unwrap();
    std::fs::write(films.join("Corto.md"), "Un guion.").unwrap();
    std::fs::write(audios.join("Charla.m4a"), "x").unwrap();
    std::fs::write(audios.join("Charla.md"), "Bolzano, según un modelo.").unwrap();
    std::fs::write(
        audios.join("Clase grabada.md"),
        "Bolzano, según la cátedra.",
    )
    .unwrap();
    let state = s.read_everything();
    let files: Vec<&str> = state["files"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|f| f["path"].as_str())
        .collect();
    assert!(files.contains(&"Audios/Clase grabada.md"));
    assert!(!files.contains(&"Audios/Charla.md"));
    assert!(!files.contains(&"Videos/Corto.md"));
}

#[test]
fn a_note_that_a_model_wrote_is_not_a_source_until_somebody_makes_it_theirs() {
    let mut s = setup();
    let notes = s.folder.path().join("apuntes/Notas");
    std::fs::create_dir(&notes).unwrap();
    let answer = notes.join("Qué dice Bolzano.md");
    let words = "# ¿Qué dice Bolzano?\n\nQue hay una raíz de Weierstrass en el medio [1].";
    let marked = format!("---\nautor: IA\n\n---\n\n{words}");
    let gives_it = |s: &Setup| {
        s.found(json!({ "query": "weierstrass", "most": 40 }))
            .iter()
            .any(|p| p["path"] == "Notas/Qué dice Bolzano.md")
    };
    // In the index already, from when nobody asked who wrote it.
    std::fs::write(&answer, words).unwrap();
    s.read_everything();
    assert!(gives_it(&s));
    std::fs::write(&answer, &marked).unwrap();
    {
        let mtime = std::fs::metadata(&answer).unwrap().modified().unwrap();
        let since = mtime.duration_since(std::time::UNIX_EPOCH).unwrap();
        let shelf = s.library.shelf(s.sessions.get(&s.vault).unwrap().root());
        let mut files = shelf.files.write().unwrap();
        for file in files.values_mut() {
            file.by_model = None;
        }
        let file = files.get_mut("Notas/Qué dice Bolzano.md").unwrap();
        file.mtime_ms = since.as_secs_f64() * 1000.0;
        file.size = marked.len() as u64;
    }
    let state = s.read_everything();
    assert_eq!(file(&state, "Notas/Qué dice Bolzano.md"), &Value::Null);
    assert!(!gives_it(&s));
    // The others lost nothing by being asked, and it is remembered.
    s.library = library(&s.folder);
    s.read_everything();
    assert!(!gives_it(&s));
    assert_eq!(
        s.found(json!({ "query": "bolzano" }))[0]["path"],
        json!("Análisis/Límites.md")
    );

    let theirs = format!("---\nmateria: Análisis\n---\n{words} Lo probé yo.");
    std::fs::write(&answer, theirs).unwrap();
    s.read_everything();
    assert!(gives_it(&s));
}

fn file<'a>(state: &'a Value, path: &str) -> &'a Value {
    let files = state["files"].as_array().unwrap();
    files
        .iter()
        .find(|f| f["path"] == path)
        .unwrap_or(&Value::Null)
}

#[test]
fn a_document_that_is_a_link_to_a_program_does_not_open() {
    let mut s = setup();
    let opener = s.folder.path().join("opener");
    std::fs::write(&opener, "#!/bin/sh\ntouch \"$HOME/opened\"\n").unwrap();
    std::fs::set_permissions(&opener, std::fs::Permissions::from_mode(0o755)).unwrap();
    s.library.opener = opener;
    let vault = s.folder.path().join("apuntes");
    std::fs::write(vault.join("malo.command"), "true").unwrap();
    std::os::unix::fs::symlink("malo.command", vault.join("apunte.pdf")).unwrap();
    assert_eq!(s.ask("open", json!({ "path": "apunte.pdf" })).0, 404);
    assert!(!s.folder.path().join("opened").exists());
}

#[test]
fn slides_are_read_from_their_own_file() {
    let s = setup();
    let vault = s.folder.path().join("apuntes");
    for (name, says) in [
        ("Clase 1.pptx", "Mitocondria"),
        ("Clase [1].pptx", "Ribosoma"),
    ] {
        let slides = s.folder.path().join("ppt/slides");
        std::fs::create_dir_all(&slides).unwrap();
        let xml = format!("<a:p><a:t>{says} y otras partes de la célula</a:t></a:p>");
        std::fs::write(slides.join("slide1.xml"), xml).unwrap();
        let made = Command::new("/usr/bin/zip")
            .args(["-q", "-r"])
            .arg(vault.join(name))
            .arg("ppt")
            .current_dir(s.folder.path())
            .status();
        assert!(made.unwrap().success());
    }
    s.read_everything();
    assert_eq!(
        s.found(json!({ "query": "ribosoma", "most": 1 }))[0]["path"],
        json!("Clase [1].pptx")
    );
}

#[test]
fn a_folder_that_cannot_be_opened_today_is_not_forgotten() {
    let s = setup();
    s.read_everything();
    let vault = s.folder.path().join("apuntes");
    let shut = |path: &Path, mode| {
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode)).unwrap();
    };
    for path in [vault.join("Análisis"), vault.clone()] {
        shut(&path, 0o000);
        let state = s.read_everything();
        shut(&path, 0o755);
        assert_eq!(
            file(&state, "Análisis/libro.pdf")["pages"],
            json!(2),
            "{state}"
        );
    }
    std::fs::remove_dir_all(vault.join("Análisis")).unwrap();
    assert_eq!(
        file(&s.read_everything(), "Análisis/libro.pdf"),
        &Value::Null
    );
}

#[test]
fn what_could_not_be_read_without_the_reader_is_read_when_there_is_one() {
    let mut s = setup();
    s.library.helper = None;
    let state = s.read_everything();
    assert_eq!(
        file(&state, "Análisis/libro.pdf")["problem"],
        json!("unsupported")
    );
    s.library = library(&s.folder);
    let state = s.read_everything();
    assert_eq!(
        file(&state, "Análisis/libro.pdf")["pages"],
        json!(2),
        "{state}"
    );
    // The notes too: they had no meaning to be found by.
    let note = s.library.sync(&s.sessions.get(&s.vault).unwrap());
    let files = note.files.read().unwrap();
    assert!(!files["Análisis/Límites.md"].passages[0].vectors.is_empty());
}

#[test]
fn a_slow_question_does_not_stop_the_reading() {
    let s = setup();
    s.read_everything();
    let shelf = s.library.shelf(s.sessions.get(&s.vault).unwrap().root());
    std::thread::scope(|t| {
        let asked = t.spawn(|| s.found(json!({ "query": "despacio: balance" })));
        std::thread::sleep(Duration::from_millis(400));
        assert!(shelf.files.try_write().is_ok());
        assert!(!asked.join().unwrap().is_empty());
    });
}
