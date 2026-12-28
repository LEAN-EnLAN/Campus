//! `campus-serve` — the built Campus app plus its Vault API on loopback.
//!
//! The browser-facing twin of the desktop shell, and the server the
//! Node-vs-Rust contract test talks to.
//!
//! ```text
//! campus-serve --dist ../dist [--port 4815] [--host 127.0.0.1]
//! ```
//!
//! Environment: `CAMPUS_VAULT_ALLOWED_ROOTS`, `CAMPUS_VAULT_ALLOWED_ORIGINS`
//! (same meaning as the dev server), and `CAMPUS_VAULT_TOKEN` (tests only: pin
//! the capability instead of minting one).

use std::io::Read;
use std::process::ExitCode;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};

use campus_server::bind::assert_loopback_bind;
use campus_server::origins::{ALLOWED_ORIGINS_ENV, is_own_host, vault_allowed_origins};
use campus_server::{ApiOptions, Campus, DirAssets, Request, agent, api};

/// A long poll holds its thread for 20 s, so requests are handled in parallel.
const MAX_IN_FLIGHT: usize = 64;
/// Read before knowing who asks. Far more than any note.
const MAX_BODY: u64 = 64 << 20;
/// From the page itself: a scanned book, a class recorded whole.
const MAX_FILE: u64 = 512 << 20;

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1).cloned())
}

fn main() -> ExitCode {
    agent::hold_termination_signals();
    let args: Vec<String> = std::env::args().collect();
    let dist = arg(&args, "--dist").unwrap_or_else(|| "dist".into());
    let port: u16 = arg(&args, "--port")
        .and_then(|p| p.parse().ok())
        .unwrap_or(4815);
    let host = arg(&args, "--host");

    if let Err(e) = assert_loopback_bind(host.as_deref()) {
        eprintln!("{e}");
        return ExitCode::from(2);
    }
    let bind_host = host.unwrap_or_else(|| "127.0.0.1".into());

    let (roots, rejected) = Campus::roots_from_env();
    for entry in &rejected {
        eprintln!(
            "[campus] CAMPUS_VAULT_ALLOWED_ROOTS: ignored \"{entry}\" (needs an absolute path other than the filesystem root)"
        );
    }
    if roots.is_empty() {
        eprintln!(
            "[campus] CAMPUS_VAULT_ALLOWED_ROOTS has no usable entry: no folder can be opened"
        );
    }

    let token = std::env::var("CAMPUS_VAULT_TOKEN").unwrap_or_else(|_| api::mint_token());
    let allowed_origins = vault_allowed_origins(
        "http",
        port,
        std::env::var(ALLOWED_ORIGINS_ENV).ok().as_deref(),
    );
    let campus = Arc::new(Campus::new(
        roots,
        ApiOptions {
            allowed_origins,
            token,
        },
        Box::new(DirAssets::new(&dist)),
    ));
    let closing = campus.clone();
    agent::on_termination(move || closing.shutdown());

    let addr = format!("{bind_host}:{port}");
    let server = match tiny_http::Server::http(&addr) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("[campus] cannot listen on {addr}: {e}");
            return ExitCode::from(1);
        }
    };
    // tiny_http can leave a connection waiting for a thread that never comes: when two arrive
    // together it counts the same idle one twice. Any other connection frees it.
    if let Some(own) = server.server_addr().to_ip() {
        std::thread::spawn(move || {
            loop {
                std::thread::sleep(std::time::Duration::from_millis(500));
                let _ = std::net::TcpStream::connect(own);
            }
        });
    }
    println!("Campus\nDist   {dist}\nURL    http://{addr}");

    let in_flight = Arc::new(AtomicUsize::new(0));
    for request in server.incoming_requests() {
        if in_flight.fetch_add(1, Ordering::SeqCst) >= MAX_IN_FLIGHT {
            in_flight.fetch_sub(1, Ordering::SeqCst);
            let _ = request.respond(tiny_http::Response::empty(503));
            continue;
        }
        let (campus, in_flight) = (campus.clone(), in_flight.clone());
        std::thread::spawn(move || {
            answer(&campus, request);
            in_flight.fetch_sub(1, Ordering::SeqCst);
        });
    }
    ExitCode::SUCCESS
}

fn answer(campus: &Campus, mut request: tiny_http::Request) {
    let host = request
        .headers()
        .iter()
        .find(|h| h.field.equiv("host"))
        .map(|h| h.value.as_str());
    if !is_own_host(host, &campus.options.allowed_origins) {
        // Somebody may have come through Tailscale without naming it: a blank page says nothing.
        let says = format!("Campus no conoce este nombre. Agregalo en {ALLOWED_ORIGINS_ENV}.\n");
        let _ = request.respond(tiny_http::Response::from_string(says).with_status_code(421));
        return;
    }
    let ours = request
        .headers()
        .iter()
        .any(|h| h.field.equiv("x-campus-capability") && h.value.as_str() == campus.options.token);
    let most = if ours { MAX_FILE } else { MAX_BODY };
    let mut body = Vec::new();
    let read = request.as_reader().take(most + 1).read_to_end(&mut body);
    // Half a request is not a request: half a note would replace the whole one.
    let refused = match read {
        Ok(_) if body.len() as u64 > most => Some(413),
        Ok(_) => None,
        Err(_) => Some(400),
    };
    if let Some(status) = refused {
        let _ = request.respond(tiny_http::Response::empty(status));
        return;
    }
    let req = Request {
        method: request.method().as_str().to_owned(),
        url: request.url().to_owned(),
        headers: request
            .headers()
            .iter()
            .map(|h| {
                (
                    h.field.as_str().as_str().to_owned(),
                    h.value.as_str().to_owned(),
                )
            })
            .collect(),
        body,
    };
    let res = campus.respond(&req);
    let mut out = tiny_http::Response::from_data(res.body).with_status_code(res.status);
    for (k, v) in res.headers {
        if let Ok(h) = tiny_http::Header::from_bytes(k.as_bytes(), v.as_bytes()) {
            out.add_header(h);
        }
    }
    let _ = request.respond(out);
}
