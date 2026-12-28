//! The menu bar, in Spanish. The sections are the page's `NAV`
//! (`src/components/nav-model.ts`); `native-rail.test.tsx` beside it compares them.

use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem as System, Submenu};
use tauri::{AppHandle, Wry};

const SECTIONS: [(&str, &str); 9] = [
    ("/today", "Hoy"),
    ("/calendar", "Calendario"),
    ("/courses", "Materias"),
    ("/finales", "Finales"),
    ("/plan", "Carrera"),
    ("/aprender", "Aprender"),
    ("/vault", "Notas"),
    ("/library", "Material"),
    ("/settings", "Ajustes"),
];
/// Where a group of them starts: a line over it.
const STARTS: [&str; 3] = ["/courses", "/aprender", "/settings"];

pub fn build(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let item = |id: &str, says: &str, keys: &str| {
        MenuItem::with_id(app, id, says, true, (!keys.is_empty()).then_some(keys))
    };
    let line = || System::separator(app);

    let campus = Submenu::with_items(
        app,
        "Campus",
        true,
        &[
            &System::about(
                app,
                Some("Acerca de Campus"),
                Some(AboutMetadata::default()),
            )?,
            &line()?,
            &item("/settings", "Ajustes…", "Cmd+,")?,
            &item("account:workspace", "Cambiar de espacio de trabajo", "")?,
            &line()?,
            &System::services(app, Some("Servicios"))?,
            &line()?,
            &System::hide(app, Some("Ocultar Campus"))?,
            &System::hide_others(app, Some("Ocultar otros"))?,
            &System::show_all(app, Some("Mostrar todo"))?,
            &line()?,
            &System::quit(app, Some("Salir de Campus"))?,
        ],
    )?;
    let file = Submenu::with_items(
        app,
        "Archivo",
        true,
        &[
            &item("agregar", "Agregar…", "Cmd+N")?,
            &item("buscar", "Buscar…", "Cmd+K")?,
            &item("agente", "Preguntar al agente", "Cmd+J")?,
            &line()?,
            &System::close_window(app, Some("Cerrar ventana"))?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Edición",
        true,
        &[
            &System::undo(app, Some("Deshacer"))?,
            &System::redo(app, Some("Rehacer"))?,
            &line()?,
            &System::cut(app, Some("Cortar"))?,
            &System::copy(app, Some("Copiar"))?,
            &System::paste(app, Some("Pegar"))?,
            &System::select_all(app, Some("Seleccionar todo"))?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        "Ver",
        true,
        &[
            &item("barra", "Mostrar u ocultar la barra lateral", "Cmd+B")?,
            &line()?,
            &System::fullscreen(app, Some("Pantalla completa"))?,
        ],
    )?;
    let go = Submenu::new(app, "Ir", true)?;
    for (i, (to, label)) in SECTIONS.iter().enumerate() {
        if STARTS.contains(to) {
            go.append(&line()?)?;
        }
        go.append(&item(
            &format!("ir:{to}"),
            label,
            &format!("Cmd+{}", i + 1),
        )?)?;
    }
    let window = Submenu::with_items(
        app,
        "Ventana",
        true,
        &[
            &System::minimize(app, Some("Minimizar"))?,
            &System::maximize(app, Some("Zoom"))?,
        ],
    )?;
    Menu::with_items(app, &[&campus, &file, &edit, &view, &go, &window])
}

/// The id the page knows: two entries of the menu may lead to the same section.
pub fn asks(id: &str) -> &str {
    id.strip_prefix("ir:").unwrap_or(id)
}
