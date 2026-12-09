mod server;

fn main() {
    server::run(server::App {
        identifier: "dev.zuexx.contactsheet.bridge",
        native_only: &["pick_folder", "pick_import"],
        events: contact_sheet_lib::events::ALL,
        trace_env: "E2E_BRIDGE_TRACE",
        context: contact_sheet_lib::context,
        invoke_handler: || Box::new(contact_sheet_lib::invoke_handler()),
        setup: |app| {
            let home = std::env::var_os("HOME").ok_or("HOME is not set")?;
            contact_sheet_lib::setup_with(app, contact_sheet_lib::LogPlacement::Folder(std::path::PathBuf::from(home).join("logs")))
        },
        prepare_home: |_| Ok(()),
    });
}
