//! Recovery must work before the first webview, without the Vue bundle or IPC.

const MESSAGES: &str = include_str!("startup.json");
const RELEASES: &str = "https://github.com/Vakutaghin/bastyon-nextgen/releases/latest";
const WINDOWS: &str = "https://github.com/Vakutaghin/bastyon-nextgen/releases/latest/download/Windows-Bastyon-NextGen-Compatible-x64-setup.exe";

pub fn is_compatible(config: &tauri::Config) -> bool {
    cfg!(bastyon_cef)
        || matches!(
            config.bundle.windows.webview_install_mode,
            tauri::utils::config::WebviewInstallMode::FixedRuntime { .. }
        )
}

fn offer(os: &str, arch: &str, compatible: bool, supported: bool) -> Option<&'static str> {
    match (os, arch, compatible, supported) {
        ("windows", "x86_64", false, true) => Some(WINDOWS),
        _ => None,
    }
}

fn download(compatible: bool) -> Option<&'static str> {
    #[cfg(windows)]
    let supported = windows_version::OsVersion::current().major >= 10;
    #[cfg(not(windows))]
    let supported = false;
    offer(
        std::env::consts::OS,
        std::env::consts::ARCH,
        compatible,
        supported,
    )
}

#[cfg(bastyon_cef)]
pub fn chromium(config: &tauri::Config) -> tauri_runtime_cef::Cef {
    use tauri_runtime_cef::{Cef, SandboxPolicy};
    // Chromium stores IndexedDB (including the vault) here. Never put it
    // under the OS cache directory, which can be purged at any time.
    let data = dirs::data_local_dir().expect("local application data");
    let cef = Cef::default()
        .sandbox(SandboxPolicy::Required)
        .root_cache_path(data.join(&config.identifier).join("cef"));
    if std::env::args_os().any(|a| a == "--disable-gpu") {
        cef.command_line_arg("disable-gpu", None::<String>)
    } else {
        cef
    }
}

// CEF can stay on its internal placeholder after registering scripts.
// Retry once on this exact document only, never on the app or a remote site.
#[cfg(bastyon_cef)]
pub fn resume_initial_load(window: &tauri::WebviewWindow) {
    let _ = window.eval(
        r#"if (location.protocol === 'data:' &&
                document.documentElement.dataset.tauriCefInternal === 'initial-load' &&
                document.title === 'Tauri CEF Initial Load') {
              location.replace('http://tauri.localhost/');
            }"#,
    );
}

pub fn open_window(app: &tauri::App, compatible: bool) -> tauri::Result<()> {
    // Wry displays its own English dialog when no Windows runtime exists.
    // Check first, after Tauri has selected the fixed runtime directory.
    #[cfg(windows)]
    if tauri::webview_version().map_or(true, |v| v.is_empty()) {
        return Err(std::io::Error::other("WebView2").into());
    }
    let config = &app.config().app.windows[0];
    let mut window = tauri::WebviewWindowBuilder::from_config(app, config)?;
    if compatible {
        window = window.title("Bastyon NextGen Compatible");
    }
    let url = serde_json::json!(download(compatible));
    let script = format!(
        "window.__bastyonStartup={{compatible:{compatible},download:{url},messages:{MESSAGES}}};"
    );
    window.initialization_script(script).build()?;
    Ok(())
}

fn locale(code: &str) -> &str {
    match code.split(['-', '_']).next().unwrap_or("en") {
        "ko" => "kr",
        "uk" | "be" | "kk" => "ru",
        language => language,
    }
}

pub fn failed(compatible: bool, error: &tauri::Error) {
    eprintln!("Bastyon startup: {error}");
    let messages: serde_json::Value = serde_json::from_str(MESSAGES).expect("startup translations");
    let language = sys_locale::get_locale().unwrap_or_default();
    let t = messages.get(locale(&language)).unwrap_or(&messages["en"]);
    let url = download(compatible);
    let reason =
        if matches!(error, tauri::Error::Io(e) if e.to_string() == "WebView2") && !compatible {
            "missing"
        } else {
            "failed"
        };
    let action = if url.is_some() { "offer" } else { "releases" };
    let description = format!(
        "{}\n\n{}",
        t[reason].as_str().unwrap(),
        t[action].as_str().unwrap()
    );
    let title = if compatible {
        "Bastyon NextGen Compatible"
    } else {
        "Bastyon NextGen"
    };
    let choice = rfd::MessageDialog::new()
        .set_title(title)
        .set_level(rfd::MessageLevel::Error)
        .set_description(description)
        .set_buttons(rfd::MessageButtons::YesNo)
        .show();
    if choice == rfd::MessageDialogResult::Yes {
        let url = url.unwrap_or(RELEASES);
        if tauri_plugin_opener::open_url(url, None::<&str>).is_err() {
            rfd::MessageDialog::new()
                .set_title(title)
                .set_description(url)
                .show();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_offer_an_available_alternative() {
        assert_eq!(offer("windows", "x86_64", false, true), Some(WINDOWS));
        assert!(offer("windows", "x86_64", true, true).is_none());
        assert!(offer("windows", "x86_64", false, false).is_none());
        assert!(offer("windows", "aarch64", false, true).is_none());
        assert!(offer("macos", "x86_64", false, true).is_none());
    }

    #[test]
    fn every_dialog_has_text() {
        let messages: serde_json::Value = serde_json::from_str(MESSAGES).unwrap();
        for language in ["ru", "en", "fr", "it", "es", "sr", "de", "ko-KR", "zh_CN"] {
            for field in [
                "failed", "missing", "offer", "releases", "retry", "download", "hint", "page",
                "slow",
            ] {
                assert!(!messages[locale(language)][field]
                    .as_str()
                    .unwrap()
                    .is_empty());
            }
        }
    }
}
