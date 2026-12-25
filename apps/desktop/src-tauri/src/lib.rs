// Mantado for Linux (phase 6, D-086 to D-088): the web client in a Tauri window, an icon in the
// tray, start with the computer, native notifications. Closing the window keeps the app running
// in the tray, so reminders still come; "Beenden" in the tray menu ends it.

mod notify;

use std::sync::Mutex;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, State, WindowEvent, Wry,
};
use tauri_plugin_autostart::MacosLauncher;

/// Passed by the autostart entry: start in the tray without a window.
pub const HIDDEN_ARG: &str = "--hidden";

/// Language of the texts on this side (D-115): German on German systems, English otherwise,
/// until the web client reports the language chosen in its settings.
pub fn language_for(tag: Option<&str>) -> &'static str {
    match tag {
        Some(t) if t.to_ascii_lowercase().starts_with("de") => "de",
        _ => "en",
    }
}

/// The system language from the usual locale variables (LC_ALL wins, as in glibc).
fn system_language() -> &'static str {
    let tag = ["LC_ALL", "LC_MESSAGES", "LANG"].iter().find_map(|k| std::env::var(k).ok().filter(|v| !v.is_empty()));
    language_for(tag.as_deref())
}

/// Texts of the tray menu: open, quit.
pub fn tray_texts(lang: &str) -> (&'static str, &'static str) {
    if lang == "de" {
        ("Mantado öffnen", "Beenden")
    } else {
        ("Open Mantado", "Quit")
    }
}

/// The tray menu entries, kept to relabel them when the language changes.
struct TrayMenu {
    open: MenuItem<Wry>,
    quit: MenuItem<Wry>,
}

#[tauri::command]
fn set_language(menu: State<'_, Mutex<Option<TrayMenu>>>, lang: String) {
    let (open, quit) = tray_texts(language_for(Some(&lang)));
    if let Some(m) = menu.lock().unwrap().as_ref() {
        let _ = m.open.set_text(open);
        let _ = m.quit.set_text(quit);
    }
}

/// Only web addresses go to the browser: xdg-open would also start other programs or open files,
/// and the links come from texts other people wrote.
pub fn is_web_link(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    let rest = lower.strip_prefix("https://").or_else(|| lower.strip_prefix("http://"));
    rest.is_some_and(|r| !r.is_empty()) && url.len() <= 4096 && !url.chars().any(|c| c.is_whitespace() || c.is_control())
}

/// Opens a link in the default browser (D-202).
#[tauri::command]
fn open_link(url: String) -> Result<(), String> {
    if !is_web_link(&url) {
        return Err("not a web link".into());
    }
    let mut child = std::process::Command::new("xdg-open").arg(&url).spawn().map_err(|e| e.to_string())?;
    // Collects the finished process; nothing waits for the browser.
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

pub fn starts_hidden<I: IntoIterator<Item = String>>(args: I) -> bool {
    args.into_iter().any(|a| a == HIDDEN_ARG)
}

pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn run() {
    tauri::Builder::default()
        // A second start (menu, autostart while running) brings the window of the first one up.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![HIDDEN_ARG])))
        .manage(notify::Notifications::default())
        .manage(Mutex::new(None::<TrayMenu>))
        .invoke_handler(tauri::generate_handler![
            set_language,
            open_link,
            notify::notify,
            notify::close_notifications,
            notify::open_notifications
        ])
        .setup(|app| {
            tray(app.handle())?;
            if !starts_hidden(std::env::args()) {
                show_main(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Mantado");
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let (open_text, quit_text) = tray_texts(system_language());
    let open = MenuItem::with_id(app, "open", open_text, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", quit_text, true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    *app.state::<Mutex<Option<TrayMenu>>>().lock().unwrap() = Some(TrayMenu { open: open.clone(), quit: quit.clone() });
    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("Mantado")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        // On Linux the icon is a StatusNotifierItem through ksni (D-185), so a left click arrives here.
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn autostart_starts_in_the_tray() {
        assert!(starts_hidden(["mantado".to_string(), HIDDEN_ARG.to_string()]));
        assert!(!starts_hidden(["mantado".to_string()]));
    }

    #[test]
    fn only_web_links_reach_the_browser() {
        assert!(is_web_link("https://example.org/a?b=1"));
        assert!(is_web_link("HTTP://example.org"));
        for bad in ["file:///etc/passwd", "javascript:alert(1)", "--help", "https://", "https://a b", "https://a\nb", "smb://x", ""] {
            assert!(!is_web_link(bad), "{bad}");
        }
    }

    #[test]
    fn german_only_on_german_systems() {
        assert_eq!(language_for(Some("de_DE.UTF-8")), "de");
        assert_eq!(language_for(Some("de")), "de");
        assert_eq!(language_for(Some("en_GB.UTF-8")), "en");
        assert_eq!(language_for(Some("C")), "en");
        assert_eq!(language_for(None), "en");
        assert_eq!(tray_texts("de"), ("Mantado öffnen", "Beenden"));
        assert_eq!(tray_texts("en"), ("Open Mantado", "Quit"));
    }
}
