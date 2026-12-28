//! The side bar, outside the page: `NSGlassEffectView`, the material the rest of
//! macOS 26 and later is made of, floating over the web view and bending what goes by
//! under it. Older systems do not have it, and there the page draws its own.
//!
//! The page sends what the bar holds (`POST /__window/rail`); each press goes back to it.

use std::cell::{Cell, RefCell};

use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject};
use objc2::{
    AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly, Message, define_class, msg_send, sel,
};
use objc2_app_kit::{
    NSAnimatablePropertyContainer, NSAnimationContext, NSAppearance, NSAppearanceCustomization,
    NSAppearanceNameAqua, NSAppearanceNameDarkAqua, NSAutoresizingMaskOptions, NSBezierPath,
    NSButton, NSColor, NSEvent, NSFont, NSFontAttributeName, NSForegroundColorAttributeName,
    NSGlassEffectView, NSGlassEffectViewStyle, NSImage, NSImageSymbolConfiguration,
    NSLineBreakMode, NSLineCapStyle, NSMenu, NSMenuItem, NSMutableParagraphStyle,
    NSParagraphStyleAttributeName, NSStringDrawing, NSTextField, NSTrackingArea,
    NSTrackingAreaOptions, NSView, NSWindow,
};
use objc2_foundation::{
    NSArray, NSAttributedStringKey, NSDictionary, NSPoint, NSRect, NSSize, NSString,
};
use serde_json::Value;
use tauri::{AppHandle, Manager};

const WIDTH: f64 = 240.0;
/// Between the bar and the window: the same as `.rail` in shell.css, whose place it takes.
const MARGIN: f64 = 12.0;
const RADIUS: f64 = 28.0;
const PAD: f64 = 10.0;
const ROW: f64 = 34.0;
const GAP: f64 = 20.0;
/// The name of a group, down to its first row.
const HEAD: f64 = 20.0;
const DOCK: f64 = 40.0;

/// This Mac has the glass.
pub fn exists() -> bool {
    AnyClass::get(c"NSGlassEffectView").is_some()
}

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Row,
    Dock,
    Toggle,
    Account,
}

struct RowState {
    kind: Kind,
    id: String,
    label: String,
    keys: String,
    symbol: &'static str,
    app: AppHandle,
    /// What the account opens: id and words.
    menu: Vec<(String, String)>,
    current: Cell<bool>,
    hover: Cell<bool>,
}

define_class!(
    /// Anything that can be pressed on the bar. A real button, so the keyboard and
    /// VoiceOver get it for free; only its look is ours.
    #[unsafe(super(NSButton))]
    #[thread_kind = MainThreadOnly]
    #[name = "CampusRailRow"]
    #[ivars = RowState]
    struct Row;

    impl Row {
        #[unsafe(method(drawRect:))]
        fn draw_rect(&self, _dirty: NSRect) {
            self.draw();
        }

        #[unsafe(method(mouseEntered:))]
        fn mouse_entered(&self, _event: &NSEvent) {
            self.ivars().hover.set(true);
            again(self);
        }

        #[unsafe(method(mouseExited:))]
        fn mouse_exited(&self, _event: &NSEvent) {
            self.ivars().hover.set(false);
            again(self);
        }

        #[unsafe(method(acceptsFirstMouse:))]
        fn accepts_first_mouse(&self, _event: Option<&NSEvent>) -> bool {
            true
        }

        #[unsafe(method(pressed:))]
        fn pressed(&self, _sender: Option<&AnyObject>) {
            let state = self.ivars();
            if state.menu.is_empty() {
                super::tell(&state.app, &state.id);
            } else {
                // The page may change the bar while the menu is open, and AppKit goes on with
                // this button after it closes: it lives until the end of this event.
                let _ = Retained::autorelease_ptr(self.retain());
                self.open_menu();
            }
        }

        #[unsafe(method(picked:))]
        fn picked(&self, sender: &NSMenuItem) {
            let state = self.ivars();
            if let Some((id, _)) = usize::try_from(sender.tag())
                .ok()
                .and_then(|i| state.menu.get(i))
            {
                super::tell(&state.app, id);
            }
        }
    }
);

impl Row {
    fn new(mtm: MainThreadMarker, frame: NSRect, state: RowState) -> Retained<Self> {
        let says = NSString::from_str(&state.label);
        let hint = match (state.kind, state.keys.as_str()) {
            (Kind::Dock | Kind::Toggle, "") => Some(state.label.clone()),
            (Kind::Dock | Kind::Toggle, keys) => Some(format!("{} ({keys})", state.label)),
            _ => None,
        };
        let this = Self::alloc(mtm).set_ivars(state);
        let this: Retained<Self> = unsafe { msg_send![super(this), initWithFrame: frame] };
        this.setBordered(false);
        this.setTitle(&says);
        if let Some(hint) = hint {
            this.setToolTip(Some(&NSString::from_str(&hint)));
        }
        unsafe {
            this.setTarget(Some(&this));
            this.setAction(Some(sel!(pressed:)));
            let area = NSTrackingArea::initWithRect_options_owner_userInfo(
                NSTrackingArea::alloc(),
                NSRect::ZERO,
                NSTrackingAreaOptions::MouseEnteredAndExited
                    | NSTrackingAreaOptions::ActiveInActiveApp
                    | NSTrackingAreaOptions::InVisibleRect,
                Some(&this),
                None,
            );
            this.addTrackingArea(&area);
        }
        this
    }

    fn draw(&self) {
        let state = self.ivars();
        let size = self.bounds().size;
        let (current, hover) = (state.current.get(), state.hover.get());
        let ink = if current || hover {
            NSColor::labelColor()
        } else {
            muted()
        };
        // What is chosen has the thumb behind it (`Thumb`), not a colour of its own.
        if (hover || self.isHighlighted()) && !(current && state.kind == Kind::Row) {
            let round = match state.kind {
                Kind::Toggle => 8.0,
                _ => size.height / 2.0,
            };
            NSColor::quaternaryLabelColor().setFill();
            NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(self.bounds(), round, round)
                .fill();
        }
        let tint = if current { accent() } else { ink.clone() };
        match state.kind {
            Kind::Row => {
                symbol(
                    state.symbol,
                    15.0,
                    &tint,
                    NSPoint::new(21.0, size.height / 2.0),
                );
                let keys = if hover { 34.0 } else { 0.0 };
                text(
                    &state.label,
                    14.0,
                    0.23,
                    &ink,
                    43.0,
                    size.width - 53.0 - keys,
                    size.height,
                );
                if hover {
                    let faint = muted();
                    let x = size.width - 34.0;
                    text(&state.keys, 11.0, 0.0, &faint, x, 30.0, size.height);
                }
            }
            Kind::Dock | Kind::Toggle => {
                let middle = NSPoint::new(size.width / 2.0, size.height / 2.0);
                let points = if state.kind == Kind::Dock { 15.0 } else { 14.0 };
                symbol(state.symbol, points, &tint, middle);
            }
            Kind::Account => {
                NSColor::quaternaryLabelColor().setFill();
                let round = NSRect::new(NSPoint::new(6.0, 6.0), NSSize::new(28.0, 28.0));
                NSBezierPath::bezierPathWithOvalInRect(round).fill();
                symbol(state.symbol, 12.0, &ink, NSPoint::new(20.0, 20.0));
                text(
                    &state.label,
                    13.0,
                    0.0,
                    &ink,
                    42.0,
                    size.width - 52.0,
                    size.height,
                );
            }
        }
    }

    fn open_menu(&self) {
        let mtm = self.mtm();
        let menu = NSMenu::new(mtm);
        for (i, (_, says)) in self.ivars().menu.iter().enumerate() {
            let item = unsafe {
                menu.addItemWithTitle_action_keyEquivalent(
                    &NSString::from_str(says),
                    Some(sel!(picked:)),
                    &NSString::new(),
                )
            };
            unsafe { item.setTarget(Some(self)) };
            item.setTag(i.cast_signed());
        }
        let up = NSPoint::new(0.0, -6.0 - menu.size().height);
        menu.popUpMenuPositioningItem_atLocation_inView(None, up, Some(self));
    }
}

define_class!(
    /// What the glass holds. Its empty part is the window's title bar.
    #[unsafe(super(NSView))]
    #[thread_kind = MainThreadOnly]
    #[name = "CampusRailBody"]
    struct Body;

    impl Body {
        #[unsafe(method(isFlipped))]
        fn is_flipped(&self) -> bool {
            true
        }

        #[unsafe(method(mouseDown:))]
        fn mouse_down(&self, event: &NSEvent) {
            let Some(window) = self.window() else { return };
            if event.clickCount() == 2 {
                window.performZoom(None);
            } else {
                window.performWindowDragWithEvent(event);
            }
        }

        #[unsafe(method(drawRect:))]
        fn draw_rect(&self, _dirty: NSRect) {
            self.draw();
        }
    }
);

impl Body {
    fn new(mtm: MainThreadMarker, frame: NSRect) -> Retained<Self> {
        let this = Self::alloc(mtm).set_ivars(());
        unsafe { msg_send![super(this), initWithFrame: frame] }
    }

    /// The name, the track of the dock and the line over the account.
    fn draw(&self) {
        let size = self.bounds().size;
        let ink = NSColor::labelColor();
        // `campus-mark.svg`: a 64-unit square, here 20 points at its middle line.
        let scale = 20.0 / 64.0;
        let origin = NSPoint::new(size.width / 2.0 - 40.0, 26.0 - 10.0);
        let at = |x: f64, y: f64| NSPoint::new(origin.x + x * scale, origin.y + y * scale);
        let arc = NSBezierPath::bezierPath();
        arc.appendBezierPathWithArcWithCenter_radius_startAngle_endAngle_clockwise(
            at(32.4, 32.0),
            20.0 * scale,
            -69.5,
            36.0,
            true,
        );
        arc.setLineWidth(9.0 * scale);
        arc.setLineCapStyle(NSLineCapStyle::Butt);
        ink.setStroke();
        arc.stroke();
        let r = 7.0 * scale;
        let dot = at(51.07, 24.48);
        accent().setFill();
        NSBezierPath::bezierPathWithOvalInRect(NSRect::new(
            NSPoint::new(dot.x - r, dot.y - r),
            NSSize::new(2.0 * r, 2.0 * r),
        ))
        .fill();
        let word = NSFont::fontWithName_size(&NSString::from_str("HelveticaNeue-Bold"), 13.0)
            .unwrap_or_else(|| NSFont::boldSystemFontOfSize(13.0));
        write("CAMPUS", &word, &ink, size.width / 2.0 - 15.0, 80.0, 52.0);

        NSColor::quaternaryLabelColor().setFill();
        let track = NSRect::new(
            NSPoint::new(PAD, size.height - PAD - 40.0 - 13.0 - DOCK),
            NSSize::new(size.width - 2.0 * PAD, DOCK),
        );
        NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(track, DOCK / 2.0, DOCK / 2.0)
            .fill();
        NSColor::separatorColor().setFill();
        NSBezierPath::fillRect(NSRect::new(
            NSPoint::new(PAD, size.height - PAD - 47.0),
            NSSize::new(size.width - 2.0 * PAD, 1.0),
        ));
    }
}

define_class!(
    /// What slides behind the section the student is in.
    #[unsafe(super(NSView))]
    #[thread_kind = MainThreadOnly]
    #[name = "CampusRailThumb"]
    struct Thumb;

    impl Thumb {
        #[unsafe(method(drawRect:))]
        fn draw_rect(&self, _dirty: NSRect) {
            let half = self.bounds().size.height / 2.0;
            // By day the glass is already white: over it a section is a shade, as in the
            // system's own side bars, and in the dock's track it is a light.
            let (white, alpha) = match (DARK.get(), self.bounds().size.width < WIDTH / 2.0) {
                (true, _) => (1.0, 0.16),
                (false, true) => (1.0, 0.86),
                (false, false) => (0.0, 0.075),
            };
            NSColor::colorWithWhite_alpha(white, alpha).setFill();
            NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(self.bounds(), half, half)
                .fill();
        }
    }
);

/// Draws it again: a button has a deprecated method of the same name in the way.
fn again(view: &NSView) {
    view.setNeedsDisplay(true);
}

fn accent() -> Retained<NSColor> {
    solid(ACCENT.get())
}

/// The page's own: the system's secondary colour is see-through, and a symbol of
/// several layers wears it twice.
fn muted() -> Retained<NSColor> {
    solid(MUTED.get())
}

fn solid((r, g, b): (f64, f64, f64)) -> Retained<NSColor> {
    NSColor::colorWithSRGBRed_green_blue_alpha(r, g, b, 1.0)
}

/// A symbol of the system, centred on `middle`.
fn symbol(name: &str, points: f64, tint: &NSColor, middle: NSPoint) {
    let name = NSString::from_str(name);
    let Some(image) = NSImage::imageWithSystemSymbolName_accessibilityDescription(&name, None)
    else {
        return;
    };
    let shape = NSImageSymbolConfiguration::configurationWithPointSize_weight(points, 0.23);
    let shape = shape.configurationByApplyingConfiguration(
        // One colour for every layer: the hierarchical one washes out the second.
        &NSImageSymbolConfiguration::configurationWithPaletteColors(&NSArray::from_slice(&[tint])),
    );
    let Some(image) = image.imageWithSymbolConfiguration(&shape) else {
        return;
    };
    let size = image.size();
    let at = NSPoint::new(middle.x - size.width / 2.0, middle.y - size.height / 2.0);
    image.drawInRect(NSRect::new(at, size));
}

fn text(says: &str, points: f64, weight: f64, ink: &NSColor, x: f64, width: f64, height: f64) {
    let font = NSFont::systemFontOfSize_weight(points, weight);
    write(says, &font, ink, x, width, height);
}

/// One line, centred in `height`, cut with an ellipsis where it does not fit.
fn write(says: &str, font: &NSFont, ink: &NSColor, x: f64, width: f64, height: f64) {
    let cut = NSMutableParagraphStyle::new();
    cut.setLineBreakMode(NSLineBreakMode::ByTruncatingTail);
    let keys: [&NSAttributedStringKey; 3] = unsafe {
        [
            NSFontAttributeName,
            NSForegroundColorAttributeName,
            NSParagraphStyleAttributeName,
        ]
    };
    let values: [&AnyObject; 3] = [font, ink, &cut];
    let looks = NSDictionary::from_slices(&keys, &values);
    let says = NSString::from_str(says);
    unsafe {
        let size = says.sizeWithAttributes(Some(&looks));
        let at = NSPoint::new(x, (height - size.height) / 2.0);
        says.drawInRect_withAttributes(
            NSRect::new(at, NSSize::new(width, size.height)),
            Some(&looks),
        );
    }
}

/// The page's icons (`components/art/icon.tsx`), as the system draws the same things.
fn symbol_for(icon: &str) -> &'static str {
    match icon {
        "hoy" => "sun.horizon",
        "finales" => "flag",
        "carrera" => "point.topleft.down.to.point.bottomright.curvepath",
        "materias" => "books.vertical",
        "aprender" => "sparkle",
        "notas" => "doc.text",
        "calendario" => "calendar",
        "material" => "folder",
        "ajustes" => "slider.horizontal.3",
        "buscar" => "magnifyingglass",
        "agente" => "ellipsis.bubble",
        "agregar" => "plus",
        "local" => "laptopcomputer",
        "cloud" => "person",
        _ => "circle",
    }
}

struct Rail {
    glass: Retained<NSGlassEffectView>,
    body: Retained<Body>,
    thumb: Retained<Thumb>,
    rows: Vec<Retained<Row>>,
    /// The names of the groups: words, for the eye and for VoiceOver.
    heads: Vec<Retained<NSTextField>>,
    /// What the bar was made from: it is made again only when this changes.
    made_of: Value,
}

thread_local! {
    static RAIL: RefCell<Option<Rail>> = const { RefCell::new(None) };
    static DARK: Cell<bool> = const { Cell::new(false) };
    static ACCENT: Cell<(f64, f64, f64)> = const { Cell::new((1.0, 0.353, 0.122)) };
    static MUTED: Cell<(f64, f64, f64)> = const { Cell::new((0.337, 0.353, 0.38)) };
}

/// The page said what the bar is now. Runs on the main thread, like everything here.
pub fn show(app: &AppHandle, state: Value) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(mtm) = MainThreadMarker::new() {
            apply(mtm, &handle, &state);
        }
    });
}

fn apply(mtm: MainThreadMarker, app: &AppHandle, state: &Value) {
    if !exists() {
        return;
    }
    let flag = |name: &str| state[name].as_bool().unwrap_or(false);
    let shown = flag("shown");
    DARK.set(flag("dark"));
    for (name, cell) in [("accent", &ACCENT), ("muted", &MUTED)] {
        if let Some(color) = state[name].as_str().and_then(color_of) {
            cell.set(color);
        }
    }
    RAIL.with_borrow_mut(|slot| {
        let fresh = slot.is_none();
        if fresh {
            // Nothing to hide yet, and nowhere to put it before the window is there.
            if !shown {
                return;
            }
            *slot = attach(mtm, app);
        }
        let Some(rail) = slot.as_mut() else { return };
        let remade = rail.made_of != state["holds"];
        if remade {
            rail.made_of = state["holds"].clone();
            rail.fill(mtm, app);
        }
        rail.glass.setAppearance(
            NSAppearance::appearanceNamed(unsafe {
                if DARK.get() {
                    NSAppearanceNameDarkAqua
                } else {
                    NSAppearanceNameAqua
                }
            })
            .as_deref(),
        );
        // By night the clear one lets the clouds through; by day it is a flat white, and
        // the regular one keeps its edge and its shadow.
        rail.glass.setStyle(if DARK.get() {
            NSGlassEffectViewStyle::Clear
        } else {
            NSGlassEffectViewStyle::Regular
        });
        rail.mark(state["current"].as_str().unwrap_or(""), !fresh && !remade);
        rail.place(shown, flag("covered"), !fresh && !flag("still"));
        rail.body.setNeedsDisplay(true);
        rail.thumb.setNeedsDisplay(true);
        for head in &rail.heads {
            head.setTextColor(Some(&muted()));
        }
        for row in &rail.rows {
            // Like the window under a sheet: there, and not answering. Put away, the keyboard
            // must not reach it either.
            row.setEnabled(shown && !flag("covered"));
            again(row);
        }
    });
}

fn attach(mtm: MainThreadMarker, app: &AppHandle) -> Option<Rail> {
    let window = app.get_webview_window("main")?.ns_window().ok()?;
    // SAFETY: Tauri's own window, alive while the app is, on the main thread.
    let window: &NSWindow = unsafe { window.cast::<NSWindow>().as_ref()? };
    let page = window.contentView()?;
    let size = NSSize::new(WIDTH, page.bounds().size.height - 2.0 * MARGIN);
    let glass = NSGlassEffectView::initWithFrame(
        NSGlassEffectView::alloc(mtm),
        NSRect::new(NSPoint::new(MARGIN, MARGIN), size),
    );
    glass.setCornerRadius(RADIUS);
    glass.setAutoresizingMask(
        NSAutoresizingMaskOptions::ViewHeightSizable | NSAutoresizingMaskOptions::ViewMaxXMargin,
    );
    let body = Body::new(mtm, NSRect::new(NSPoint::ZERO, size));
    glass.setContentView(Some(&body));
    page.addSubview(&glass);
    let thumb = Thumb::alloc(mtm).set_ivars(());
    let thumb: Retained<Thumb> = unsafe { msg_send![super(thumb), initWithFrame: NSRect::ZERO] };
    Some(Rail {
        glass,
        body,
        thumb,
        rows: Vec::new(),
        heads: Vec::new(),
        made_of: Value::Null,
    })
}

impl Rail {
    /// Every row from `made_of`: `{ groups: [{ label, items }], dock, account }`.
    fn fill(&mut self, mtm: MainThreadMarker, app: &AppHandle) {
        for old in self.rows.drain(..) {
            old.removeFromSuperview();
        }
        for old in self.heads.drain(..) {
            old.removeFromSuperview();
        }
        self.thumb.removeFromSuperview();
        self.body.addSubview(&self.thumb);
        let size = self.body.bounds().size;
        let inner = size.width - 2.0 * PAD;
        let holds = self.made_of.clone();
        let list = |value: &Value| value.as_array().cloned().unwrap_or_default();
        let mut add = |kind: Kind, item: &Value, x: f64, y: f64, w: f64, h: f64, foot: bool| {
            let word = |name: &str| item[name].as_str().unwrap_or("").to_owned();
            let menu = list(&item["menu"])
                .iter()
                .map(|entry| {
                    let word = |name: &str| entry[name].as_str().unwrap_or("").to_owned();
                    (word("id"), word("label"))
                })
                .collect();
            let row = Row::new(
                mtm,
                NSRect::new(NSPoint::new(x, y), NSSize::new(w, h)),
                RowState {
                    kind,
                    id: word("id"),
                    label: word("label"),
                    keys: word("keys"),
                    symbol: if kind == Kind::Toggle {
                        "sidebar.left"
                    } else {
                        symbol_for(&word("icon"))
                    },
                    app: app.clone(),
                    menu,
                    current: Cell::new(false),
                    hover: Cell::new(false),
                },
            );
            if foot {
                // The body is flipped: what stays at the foot has its room above it.
                row.setAutoresizingMask(NSAutoresizingMaskOptions::ViewMinYMargin);
            }
            self.body.addSubview(&row);
            self.rows.push(row);
        };

        add(
            Kind::Toggle,
            &serde_json::json!({ "id": "barra", "label": "Ocultar la barra lateral", "keys": "⌘B" }),
            size.width - PAD - 28.0,
            12.0,
            28.0,
            28.0,
            false,
        );
        let mut y = 12.0 + 28.0 + GAP;
        for group in list(&holds["groups"]) {
            if let Some(says) = group["label"].as_str() {
                let head = NSTextField::labelWithString(&NSString::from_str(says), mtm);
                head.setFont(Some(&NSFont::systemFontOfSize_weight(11.0, 0.3)));
                // A label keeps two points of its own on each side.
                head.setFrame(NSRect::new(
                    NSPoint::new(PAD + 8.0, y),
                    NSSize::new(inner - 16.0, 14.0),
                ));
                self.body.addSubview(&head);
                self.heads.push(head);
                y += HEAD;
            }
            for item in list(&group["items"]) {
                add(Kind::Row, &item, PAD, y, inner, ROW, false);
                y += ROW + 1.0;
            }
            y += GAP;
        }
        let dock = list(&holds["dock"]);
        #[allow(clippy::cast_precision_loss)]
        let each = (inner - 6.0) / dock.len().max(1) as f64;
        let top = size.height - PAD - 40.0 - 13.0 - DOCK;
        let mut x = PAD + 3.0;
        for item in &dock {
            add(Kind::Dock, item, x, top + 3.0, each, DOCK - 6.0, true);
            x += each;
        }
        if holds["account"].is_object() {
            let top = size.height - PAD - 40.0;
            add(
                Kind::Account,
                &holds["account"],
                PAD,
                top,
                inner,
                40.0,
                true,
            );
        }
    }

    /// The thumb goes to the section the student is in.
    fn mark(&self, current: &str, slide: bool) {
        let mut found = None;
        for row in &self.rows {
            let state = row.ivars();
            let is = state.id == current;
            state.current.set(is);
            // What the thumb says to who sees it.
            let _: () = unsafe { msg_send![&**row, setAccessibilitySelected: is] };
            if is {
                found = Some(row);
            }
        }
        let Some(row) = found else {
            self.thumb.setHidden(true);
            return;
        };
        // It slides from one section to another. From a section to the dock it is
        // another thing being chosen, and it does not cross the bar to get there.
        let slide = slide
            && !self.thumb.isHidden()
            && self.thumb.frame().size.width == row.frame().size.width;
        self.thumb.setHidden(false);
        self.thumb.setAutoresizingMask(row.autoresizingMask());
        moved(slide, 0.26, || {
            if slide {
                self.thumb.animator().setFrame(row.frame());
            } else {
                self.thumb.setFrame(row.frame());
            }
        });
    }

    fn place(&self, shown: bool, covered: bool, slide: bool) {
        let x = if shown { MARGIN } else { -WIDTH - MARGIN };
        let to = NSPoint::new(x, self.glass.frame().origin.y);
        let there = if covered { 0.45 } else { 1.0 };
        moved(slide, 0.36, || {
            if slide {
                self.glass.animator().setFrameOrigin(to);
                self.glass.animator().setAlphaValue(there);
            } else {
                self.glass.setFrameOrigin(to);
                self.glass.setAlphaValue(there);
            }
        });
    }
}

/// Presses the button `id`, as a pointer would: the test window has no hands.
#[cfg(debug_assertions)]
pub fn press(app: &AppHandle, id: String) {
    let _ = app.run_on_main_thread(move || {
        let row = RAIL.with_borrow(|slot| {
            let rows = &slot.as_ref()?.rows;
            rows.iter().find(|row| row.ivars().id == id).cloned()
        });
        if let Some(row) = row {
            unsafe { row.performClick(None) };
        }
    });
}

/// What is on the glass, as a PNG: with the screen locked nobody can photograph a window.
#[cfg(debug_assertions)]
pub fn picture(app: &AppHandle, path: std::path::PathBuf) {
    use objc2_app_kit::NSBitmapImageFileType;
    let _ = app.run_on_main_thread(move || {
        RAIL.with_borrow(|slot| {
            let Some(rail) = slot else { return };
            let whole = rail.body.bounds();
            let Some(sheet) = rail.body.bitmapImageRepForCachingDisplayInRect(whole) else {
                return;
            };
            rail.body.cacheDisplayInRect_toBitmapImageRep(whole, &sheet);
            let png = unsafe {
                sheet.representationUsingType_properties(
                    NSBitmapImageFileType::PNG,
                    &NSDictionary::new(),
                )
            };
            if let Some(png) = png {
                let _ = std::fs::write(path, png.to_vec());
            }
        });
    });
}

/// `change` inside an animation of the window's own.
fn moved(slide: bool, seconds: f64, change: impl FnOnce()) {
    if !slide {
        return change();
    }
    NSAnimationContext::beginGrouping();
    NSAnimationContext::currentContext().setDuration(seconds);
    change();
    NSAnimationContext::endGrouping();
}

/// `#ff5a1f` as three numbers from 0 to 1.
fn color_of(hex: &str) -> Option<(f64, f64, f64)> {
    let digits = hex.strip_prefix('#').filter(|d| d.len() == 6)?;
    let part = |i: usize| {
        let pair = digits.get(i..i + 2)?;
        Some(f64::from(u8::from_str_radix(pair, 16).ok()?) / 255.0)
    };
    Some((part(0)?, part(2)?, part(4)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_accent_of_the_page() {
        assert_eq!(color_of("#ff0000"), Some((1.0, 0.0, 0.0)));
        assert_eq!(color_of("#ff00"), None);
        assert_eq!(color_of("rojo"), None);
        assert_eq!(color_of("#ñandú"), None);
    }

    #[test]
    fn every_icon_of_the_bar_is_a_symbol_this_system_has() {
        for icon in [
            "hoy",
            "finales",
            "carrera",
            "materias",
            "aprender",
            "notas",
            "calendario",
            "material",
            "ajustes",
            "buscar",
            "agente",
            "agregar",
            "local",
            "cloud",
        ] {
            let name = symbol_for(icon);
            assert_ne!(name, "circle", "{icon}");
            let image = NSImage::imageWithSystemSymbolName_accessibilityDescription(
                &NSString::from_str(name),
                None,
            );
            assert!(image.is_some(), "{icon}: {name}");
        }
    }
}
