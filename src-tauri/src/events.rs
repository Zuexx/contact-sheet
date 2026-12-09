use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, specta::Type, tauri_specta::Event)]
pub struct Greeted(pub String);

macro_rules! app_events {
    ($($event:ident),* $(,)?) => {
        pub const ALL: &[&str] = &[$(<$event as tauri_specta::Event>::NAME),*];

        pub fn collect() -> tauri_specta::Events {
            tauri_specta::collect_events![$($event),*]
        }
    };
}

app_events![Greeted];
