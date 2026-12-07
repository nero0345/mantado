// Native notifications (D-087) through the desktop's notification service (D-Bus,
// org.freedesktop.Notifications). The web client decides what to show and when; this side
// shows it, replaces a notification with the same tag, closes by tag, and reports clicks and
// actions back to the web client as the event "notification-action".

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use notify_rust::{Hint, Notification, Timeout, Urgency};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

/// Icon installed with the package (hicolor theme, named after the binary).
const ICON: &str = "mantado";

#[derive(Deserialize, Clone)]
pub struct NotificationAction {
    id: String,
    label: String,
}

#[derive(Deserialize, Clone)]
pub struct NotificationRequest {
    tag: String,
    title: String,
    body: String,
    #[serde(default)]
    actions: Vec<NotificationAction>,
    /// Label of the click on the notification itself, in the language of the web client.
    #[serde(default = "default_open_label")]
    open_label: String,
    /// Comes back unchanged with the action (task id, url, due date).
    data: serde_json::Value,
}

fn default_open_label() -> String {
    "Öffnen".into()
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct ActionEvent {
    /// "default" when the notification itself was clicked, otherwise the action id.
    pub action: String,
    pub tag: String,
    pub data: serde_json::Value,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Shown {
    /// Id at the notification server; reused to replace the notification in place.
    id: u32,
    /// Which call showed it: a replaced notification's old waiter must not act any more.
    generation: u64,
}

#[derive(Default)]
pub struct Notifications {
    open: Mutex<HashMap<String, Shown>>,
    next: AtomicU64,
}

impl Notifications {
    fn is_current(&self, tag: &str, generation: u64) -> bool {
        self.open.lock().unwrap().get(tag).is_some_and(|s| s.generation == generation)
    }

    /// Forgets the tag if this call's notification is still the one on screen.
    fn finish(&self, tag: &str, generation: u64) -> bool {
        let mut open = self.open.lock().unwrap();
        if open.get(tag).is_some_and(|s| s.generation == generation) {
            open.remove(tag);
            true
        } else {
            false
        }
    }
}

/// The body comes from other family members (titles, comments). Many notification daemons
/// (GNOME, KDE) read it as markup, so `<a href=…>` or `<b>` would become links and formatting, and
/// a lone `&` makes them drop the text (D-131). The summary is plain text by the spec.
fn escape_markup(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}

#[tauri::command]
pub fn notify(app: AppHandle, state: State<'_, Notifications>, notification: NotificationRequest) -> Result<(), String> {
    let previous = state.open.lock().unwrap().get(&notification.tag).copied();
    let mut n = Notification::new();
    n.appname("Mantado")
        .summary(&notification.title)
        .body(&escape_markup(&notification.body))
        .icon(ICON)
        .hint(Hint::DesktopEntry("Mantado".into()))
        .urgency(Urgency::Normal)
        .action("default", &notification.open_label);
    for a in &notification.actions {
        n.action(&a.id, &a.label);
    }
    // Reminders with "Erledigt"/"Morgen" stay until they are answered, like on the phone.
    if !notification.actions.is_empty() {
        n.timeout(Timeout::Never);
    }
    if let Some(p) = previous {
        n.id(p.id);
    }
    let handle = n.show().map_err(|e| e.to_string())?;
    let generation = state.next.fetch_add(1, Ordering::Relaxed);
    state.open.lock().unwrap().insert(notification.tag.clone(), Shown { id: handle.id(), generation });

    let tag = notification.tag;
    let data = notification.data;
    std::thread::spawn(move || {
        handle.wait_for_action(|action| {
            let notifications = app.state::<Notifications>();
            if !notifications.is_current(&tag, generation) {
                return; // replaced by a newer notification with the same tag
            }
            notifications.finish(&tag, generation);
            if action == "__closed" {
                return;
            }
            if action == "default" {
                crate::show_main(&app);
            }
            let _ = app.emit("notification-action", ActionEvent { action: action.to_string(), tag: tag.clone(), data: data.clone() });
        });
    });
    Ok(())
}

#[tauri::command]
pub async fn close_notifications(state: State<'_, Notifications>, tags: Vec<String>) -> Result<(), String> {
    let ids: Vec<u32> = {
        let mut open = state.open.lock().unwrap();
        tags.iter().filter_map(|t| open.remove(t)).map(|s| s.id).collect()
    };
    if ids.is_empty() {
        return Ok(());
    }
    let connection = zbus::Connection::session().await.map_err(|e| e.to_string())?;
    for id in ids {
        // Already gone (closed by the user) is fine.
        let _ = connection
            .call_method(
                Some("org.freedesktop.Notifications"),
                "/org/freedesktop/Notifications",
                Some("org.freedesktop.Notifications"),
                "CloseNotification",
                &(id,),
            )
            .await;
    }
    Ok(())
}

#[tauri::command]
pub fn open_notifications(state: State<'_, Notifications>) -> Vec<String> {
    state.open.lock().unwrap().keys().cloned().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_body_is_shown_as_text_not_markup() {
        assert_eq!(
            escape_markup(r#"Ben: <a href="https://x.example">Rechnung</a> & <b>sofort</b>'"#),
            "Ben: &lt;a href=&quot;https://x.example&quot;&gt;Rechnung&lt;/a&gt; &amp; &lt;b&gt;sofort&lt;/b&gt;&#39;"
        );
        assert_eq!(escape_markup("Müll raus – heute"), "Müll raus – heute");
    }

    #[test]
    fn a_replaced_notification_no_longer_acts() {
        let n = Notifications::default();
        n.open.lock().unwrap().insert("reminder:t:1".into(), Shown { id: 7, generation: 1 });
        // Shown again with the same tag (same server id, new generation).
        n.open.lock().unwrap().insert("reminder:t:1".into(), Shown { id: 7, generation: 2 });
        assert!(!n.is_current("reminder:t:1", 1));
        assert!(!n.finish("reminder:t:1", 1));
        assert!(n.is_current("reminder:t:1", 2));
        assert!(n.finish("reminder:t:1", 2));
        assert!(n.open.lock().unwrap().is_empty());
    }
}
