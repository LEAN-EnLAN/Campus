//! Campus for Windows (WebView2) and macOS (WKWebView).
//!
//! ```text
//!   WebView ── campus://localhost/… ──► Campus::respond
//!                                         ├─ /__campus/vault/*  → campus_server::api → campus_core
//!                                         ├─ /__campus/agent/*  → campus_server::agent → the student's own CLIs, dictation
//!                                         ├─ /__campus/sources/* → campus_server::sources → what the folder says
//!                                         ├─ /__campus/voice/*  → campus_server::voice → scripts, said out loud here
//!                                         └─ everything else    → embedded dist/ (+ token in index.html)
//! ```
//!
//! The page is the same React build the dev server serves; it cannot tell it
//! is in a desktop shell. There is no TCP listener and no Tauri capability:
//! the page's only door to the disk is the Vault API, confined to the allowed
//! roots (the user's home unless `CAMPUS_VAULT_ALLOWED_ROOTS` says otherwise).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "macos")]
mod mac;

use std::borrow::Cow;
use std::collections::HashSet;
use std::sync::{Arc, OnceLock};
use std::time::Instant;

use campus_server::{ApiOptions, AssetSource, Campus, Request, agent, api};
use tauri::http::{Response as HttpResponse, header::HeaderName, header::HeaderValue};
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, RunEvent, WebviewUrl, WebviewWindowBuilder};

const SCHEME: &str = "campus";

/// The origin WebView2 gives a custom protocol on Windows; `campus://localhost`
/// elsewhere. Stable across launches, so `localStorage` persists.
const ORIGINS: [&str; 2] = ["http://campus.localhost", "campus://localhost"];

static CAMPUS: OnceLock<Arc<Campus>> = OnceLock::new();

/// The frontend Tauri embedded at build time from `build.frontendDist`.
struct EmbeddedAssets {
    app: AppHandle,
    /// The files that exist. Tauri's resolver answers `index.html` for the ones
    /// that do not, and `/today` served that way has no HTML type: WebKit took it
    /// for a download and a reload never finished.
    names: HashSet<String>,
}

impl EmbeddedAssets {
    fn new(app: AppHandle) -> Self {
        let names = app
            .asset_resolver()
            .iter()
            .map(|(name, _)| name.trim_start_matches('/').to_owned())
            .collect();
        Self { app, names }
    }
}

impl AssetSource for EmbeddedAssets {
    fn get(&self, relative: &str) -> Option<Cow<'_, [u8]>> {
        if !self.names.contains(relative) {
            return None;
        }
        self.app
            .asset_resolver()
            .get(relative.to_owned())
            .map(|asset| Cow::Owned(asset.bytes))
    }
}

fn to_request(request: &tauri::http::Request<Vec<u8>>) -> Request {
    let uri = request.uri();
    Request {
        method: request.method().as_str().to_owned(),
        url: uri
            .path_and_query()
            .map_or_else(|| uri.path().to_owned(), |pq| pq.as_str().to_owned()),
        headers: request
            .headers()
            .iter()
            .filter_map(|(k, v)| Some((k.as_str().to_owned(), v.to_str().ok()?.to_owned())))
            .collect(),
        body: request.body().clone(),
    }
}

fn to_response(res: campus_server::Response) -> HttpResponse<Vec<u8>> {
    let mut out = HttpResponse::new(res.body);
    *out.status_mut() = tauri::http::StatusCode::from_u16(res.status)
        .unwrap_or(tauri::http::StatusCode::INTERNAL_SERVER_ERROR);
    for (k, v) in res.headers {
        if let (Ok(k), Ok(v)) = (HeaderName::try_from(k), HeaderValue::try_from(v)) {
            out.headers_mut().insert(k, v);
        }
    }
    out
}

/// `CAMPUS_STARTUP_TRACE=<file>` appends `event ms-since-process-start` lines,
/// so startup can be measured on a release build that has no console.
fn trace(event: &str, started: Instant) {
    let Some(path) = std::env::var_os("CAMPUS_STARTUP_TRACE") else {
        return;
    };
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
    {
        let _ = writeln!(f, "{event} {}", started.elapsed().as_millis());
    }
}

/// Runtime QA for WKWebView, which has no DevTools port to drive from outside
/// (WebView2 does; see `desktop/scripts/first-launch.mjs`). Debug builds only:
/// none of this is compiled into a release.
///
/// `CAMPUS_QA_SCRIPT=<file.js>` runs in the page after every load, and whatever
/// it POSTs to `/__qa/report` is appended to `CAMPUS_QA_REPORT=<file>`.
/// `CAMPUS_QA_STORE=<32 hex digits>` keeps that run's localStorage apart.
/// `POST /__qa/bar` presses the side bar's button named in its body, or with none
/// draws the bar into `CAMPUS_QA_BAR=<file.png>`.
#[cfg(debug_assertions)]
mod qa {
    use std::io::Write;

    pub const REPORT_PATH: &str = "/__qa/report";

    pub fn script() -> Option<String> {
        std::fs::read_to_string(std::env::var_os("CAMPUS_QA_SCRIPT")?).ok()
    }

    pub fn report(body: &[u8]) {
        let Some(path) = std::env::var_os("CAMPUS_QA_REPORT") else {
            return;
        };
        let file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path);
        if let Ok(mut f) = file {
            let _ = f.write_all(body).and_then(|()| f.write_all(b"\n"));
        }
    }

    #[cfg(target_os = "macos")]
    pub fn store() -> Option<[u8; 16]> {
        let hex = std::env::var("CAMPUS_QA_STORE").ok()?;
        u128::from_str_radix(&hex, 16).ok().map(u128::to_be_bytes)
    }
}

/// Material links open in the student's browser, never inside Campus. Only
/// web and mail links leave: a `file:` or custom-scheme link could launch
/// something the student did not choose.
fn open_externally(url: &tauri::Url) {
    if !matches!(url.scheme(), "http" | "https" | "mailto") {
        return;
    }
    #[cfg(target_os = "macos")]
    let opener = std::process::Command::new("/usr/bin/open")
        .arg(url.as_str())
        .spawn();
    #[cfg(windows)]
    let opener = std::process::Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", url.as_str()])
        .spawn();
    #[cfg(not(any(windows, target_os = "macos")))]
    let opener = std::process::Command::new("xdg-open")
        .arg(url.as_str())
        .spawn();
    match opener {
        // Reaped on its own thread, so no zombie stays behind.
        Ok(mut child) => {
            std::thread::spawn(move || child.wait());
        }
        Err(e) => eprintln!("[campus] could not open a link: {e}"),
    }
}

/// The window has no title bar on a Mac, so the page asks for the two things a
/// title bar did (`src/app/window-chrome.ts`). Tauri's own way is a capability,
/// and this page has none: here it can move and zoom its window and say what its side
/// bar holds, nothing else.
#[cfg(target_os = "macos")]
fn window_gesture(app: &AppHandle, request: &tauri::http::Request<Vec<u8>>) -> Option<Vec<u8>> {
    use tauri::Manager;

    let what = request.uri().path().strip_prefix("/__window/")?;
    // As in `api::admit`: a page that says it is another one gets nothing.
    let foreign = request
        .headers()
        .get("origin")
        .is_some_and(|origin| !ORIGINS.iter().any(|own| origin == own));
    if !foreign
        && request.method() == tauri::http::Method::POST
        && let Some(window) = app.get_webview_window("main")
    {
        if what == "state" {
            let full = window.is_fullscreen().unwrap_or(false);
            return Some(if full {
                b"fullscreen".to_vec()
            } else {
                b"window".to_vec()
            });
        }
        if what == "rail" {
            if let Ok(state) = serde_json::from_slice(request.body()) {
                mac::rail::show(app, state);
            }
            return Some(Vec::new());
        }
        let _ = match what {
            "drag" => window.start_dragging(),
            "zoom" if window.is_maximized().unwrap_or(false) => window.unmaximize(),
            "zoom" => window.maximize(),
            _ => Ok(()),
        };
    }
    Some(Vec::new())
}

/// No agent run and no open microphone may outlive the window.
fn stop_children() {
    if let Some(campus) = CAMPUS.get() {
        campus.shutdown();
    }
}

/// The two spellings of Campus's own origin (see `ORIGINS`).
fn is_own_page(url: &tauri::Url) -> bool {
    url.scheme() == SCHEME || url.host_str() == Some("campus.localhost")
}

/// A test window keeps its title on show; see where it is set.
#[cfg(target_os = "macos")]
fn qa_script_is_absent() -> bool {
    #[cfg(debug_assertions)]
    return qa::script().is_none();
    #[cfg(not(debug_assertions))]
    true
}

fn main() {
    agent::hold_termination_signals();
    agent::on_termination(stop_children);
    let started = Instant::now();
    let (roots, rejected) = Campus::roots_from_env();
    for entry in &rejected {
        eprintln!("[campus] CAMPUS_VAULT_ALLOWED_ROOTS: ignored \"{entry}\"");
    }

    let app = tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol(SCHEME, |ctx, request, responder| {
            #[cfg(target_os = "macos")]
            if let Some(said) = window_gesture(ctx.app_handle(), &request) {
                responder.respond(HttpResponse::new(said));
                return;
            }
            #[cfg(not(target_os = "macos"))]
            let _ = &ctx;
            let Some(campus) = CAMPUS.get().cloned() else {
                responder.respond(
                    HttpResponse::builder()
                        .status(503)
                        .body(b"starting".to_vec())
                        .expect("static response"),
                );
                return;
            };
            #[cfg(debug_assertions)]
            if request.uri().path() == qa::REPORT_PATH {
                qa::report(request.body());
                responder.respond(HttpResponse::new(Vec::new()));
                return;
            }
            #[cfg(all(debug_assertions, target_os = "macos"))]
            if request.uri().path() == "/__qa/bar" {
                let id = String::from_utf8_lossy(request.body()).into_owned();
                if !id.is_empty() {
                    mac::rail::press(ctx.app_handle(), id);
                } else if let Some(path) = std::env::var_os("CAMPUS_QA_BAR") {
                    mac::rail::picture(ctx.app_handle(), path.into());
                }
                responder.respond(HttpResponse::new(Vec::new()));
                return;
            }
            // Disk work and long polls off the WebView thread.
            std::thread::spawn(move || {
                let response = campus.respond(&to_request(&request));
                responder.respond(to_response(response));
            });
        })
        .setup(move |app| {
            // The launch is over (see the end of `main`): now it may show a window.
            #[cfg(target_os = "macos")]
            if !qa_script_is_absent() {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }
            let campus = Campus::new(
                roots,
                ApiOptions {
                    allowed_origins: ORIGINS.iter().map(|o| (*o).to_owned()).collect(),
                    token: api::mint_token(),
                },
                Box::new(EmbeddedAssets::new(app.handle().clone())),
            );
            let _ = CAMPUS.set(Arc::new(campus));

            #[cfg(target_os = "macos")]
            {
                app.set_menu(mac::menu::build(app.handle())?)?;
                app.on_menu_event(|app, event| {
                    mac::tell(app, mac::menu::asks(event.id().as_ref()))
                });
            }

            let url: tauri::Url = format!("{SCHEME}://localhost/").parse()?;
            let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::CustomProtocol(url))
                .title("Campus")
                .inner_size(1280.0, 820.0)
                .min_inner_size(390.0, 600.0)
                .center()
                .visible(true)
                // Files dropped on the window are the page's: it attaches them to a note.
                .disable_drag_drop_handler()
                .on_new_window(|url, _features| {
                    open_externally(&url);
                    NewWindowResponse::Deny
                })
                .on_navigation(|url| {
                    let own = is_own_page(url);
                    if !own {
                        open_externally(url);
                    }
                    own
                });
            // No title bar: the page reaches the top edge and the lights sit in the
            // rail, on the same line as the name (`[data-chrome='mac']` in shell.css).
            #[cfg(target_os = "macos")]
            let builder = builder
                .title_bar_style(tauri::TitleBarStyle::Overlay)
                .hidden_title(qa_script_is_absent())
                .traffic_light_position(tauri::LogicalPosition::new(22.0, 40.0));
            // A test window stays behind everything and never takes the keyboard.
            #[cfg(target_os = "macos")]
            let builder = if qa_script_is_absent() {
                builder
            } else {
                builder.focused(false).always_on_bottom(true)
            };
            // The page leaves the side bar to the window where the window has one.
            #[cfg(target_os = "macos")]
            let builder = if mac::rail::exists() {
                builder.initialization_script("window.__CAMPUS_NATIVE_RAIL__ = true")
            } else {
                builder
            };
            // A test window works on a throwaway folder: it says so, or it reads as a
            // Campus that lost everything.
            #[cfg(debug_assertions)]
            let builder = match qa::script() {
                Some(_) => builder.title("Campus (ventana de prueba)"),
                None => builder,
            };
            #[cfg(all(debug_assertions, target_os = "macos"))]
            let builder = match qa::store() {
                Some(id) => builder.data_store_identifier(id),
                None => builder,
            };
            builder.build()?;
            trace("window_created", started);
            Ok(())
        })
        .on_page_load(move |webview, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished) {
                trace("page_load_finished", started);
                #[cfg(debug_assertions)]
                if let Some(script) = qa::script() {
                    let _ = webview.eval(script);
                }
                #[cfg(not(debug_assertions))]
                let _ = webview;
            }
        })
        .build(tauri::generate_context!())
        .expect("error while running Campus");
    // tao activates every app it launches, `focused(false)` or not, and that takes the
    // student to another Space. A prohibited app cannot be activated.
    #[cfg(target_os = "macos")]
    let app = {
        let mut app = app;
        if !qa_script_is_absent() {
            app.set_activation_policy(tauri::ActivationPolicy::Prohibited);
        }
        app
    };
    app.run(|_app, event| {
        if matches!(event, RunEvent::Exit) {
            stop_children();
        }
    });
}
