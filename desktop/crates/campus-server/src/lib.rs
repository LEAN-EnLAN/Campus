//! Campus server: the transport around `campus-core`.
//!
//! | Module    | Ports                                         |
//! |-----------|-----------------------------------------------|
//! | `api`     | `src/server/vault-api.ts` (`handleVaultRequest`) |
//! | `origins` | `src/server/vault-origins.ts`                 |
//! | `bind`    | `src/server/bind-guard.ts`                    |
//! | `assets`  | `vite-catalog-plugin.ts`, `catalog-assets.ts`, the token injection in `vite-vault-plugin.ts`, and Vite's static/SPA serving |
//! | `agent`   | nothing: the student's own Claude Code / Codex and dictation (docs/desktop/AGENTES.md) |
//! | `sources` | nothing: the folder's notes, PDFs and photocopies, ready to look up (docs/desktop/FUENTES.md) |
//! | `voice`   | nothing: scripts said out loud and kept in the folder (docs/desktop/AUDIO.md) |
//!
//! `Campus::respond` is the whole app behind one function, so the Tauri custom
//! protocol and the loopback HTTP binary mount exactly the same code.

pub mod agent;
pub mod api;
pub mod assets;
pub mod bind;
pub mod origins;
pub mod sources;
pub mod voice;

use std::path::PathBuf;

use campus_core::VaultSessions;
use campus_core::sessions::{ALLOWED_ROOTS_ENV, home_dir, parse_allowed_roots};

pub use agent::{Agent, AgentConfig};
pub use api::{ApiOptions, PREFIX, Request, Response};
pub use assets::{AssetSource, DirAssets};
pub use sources::Library;
pub use voice::Voice;

pub struct Campus {
    pub sessions: VaultSessions,
    pub options: ApiOptions,
    pub assets: Box<dyn AssetSource>,
    pub agent: Agent,
    pub library: Library,
    pub voice: Voice,
}

impl Campus {
    /// Allowed roots from `CAMPUS_VAULT_ALLOWED_ROOTS`, else the user's home.
    /// Rejected entries are returned so the caller can report them loudly.
    pub fn roots_from_env() -> (Vec<PathBuf>, Vec<String>) {
        let raw = std::env::var(ALLOWED_ROOTS_ENV).ok();
        let parsed = parse_allowed_roots(raw.as_deref(), &home_dir());
        (parsed.roots, parsed.rejected)
    }

    pub fn new(roots: Vec<PathBuf>, options: ApiOptions, assets: Box<dyn AssetSource>) -> Self {
        Self {
            sessions: VaultSessions::new(roots),
            options,
            assets,
            agent: Agent::new(AgentConfig::from_env()),
            library: Library::from_env(),
            voice: Voice::from_env(),
        }
    }

    /// For app exit: every child ends and nothing starts after.
    pub fn shutdown(&self) {
        // All told first: they end together, not one after the other.
        self.library.close();
        self.voice.close();
        self.agent.shutdown();
        self.library.shutdown();
        self.voice.shutdown();
    }

    pub fn respond(&self, req: &Request) -> Response {
        if req.url.starts_with(PREFIX) {
            api::handle(req, &self.sessions, &self.options)
        } else if req.url.starts_with(agent::PREFIX) {
            agent::handle(req, &self.sessions, &self.options, &self.agent)
        } else if req.url.starts_with(sources::PREFIX) {
            sources::handle(req, &self.sessions, &self.options, &self.library)
        } else if req.url.starts_with(voice::PREFIX) {
            voice::handle(req, &self.sessions, &self.options, &self.voice)
        } else {
            assets::serve(req, self.assets.as_ref(), &self.options.token)
        }
    }
}
