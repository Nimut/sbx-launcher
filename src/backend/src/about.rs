use serde::Serialize;

pub const LICENSES: &str = include_str!(concat!(env!("OUT_DIR"), "/licenses.json"));

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    os: String,
    arch: &'static str,
    cpus: Option<usize>,
    tauri: &'static str,
    webview: Option<String>,
    sbx_version: Option<String>,
    sbx_path: Option<String>,
    settings_path: Option<String>,
}

#[cfg(windows)]
fn os_version() -> String {
    let v = windows_version::OsVersion::current();
    let system = if windows_version::is_server() { "Windows Server" } else { "Windows" };
    format!("{system} NT {}.{}.{}.{}", v.major, v.minor, v.build, windows_version::revision())
}

#[cfg(target_os = "linux")]
fn os_version() -> String {
    std::fs::read_to_string("/etc/os-release").ok().and_then(|contents|
        contents.lines().find_map(|line| line.strip_prefix("PRETTY_NAME="))
            .map(|name| name.trim_matches('"').to_owned())
    ).unwrap_or_else(|| "Linux".into())
}

#[cfg(target_os = "macos")]
fn os_version() -> String {
    std::process::Command::new("/usr/bin/sw_vers").arg("-productVersion").output().ok()
        .filter(|output| output.status.success())
        .map(|output| format!("macOS {}", String::from_utf8_lossy(&output.stdout).trim()))
        .unwrap_or_else(|| "macOS".into())
}

pub fn system_info() -> SystemInfo {
    let (sbx_version, sbx_path) = crate::sbx::cli_info();
    SystemInfo {
        os: os_version(),
        arch: std::env::consts::ARCH,
        cpus: std::thread::available_parallelism().ok().map(usize::from),
        tauri: tauri::VERSION,
        webview: tauri::webview_version().ok(),
        sbx_version,
        sbx_path,
        settings_path: crate::paths::data_dir_path().ok()
            .map(|dir| dir.join(crate::preferences::SETTINGS_FILE).display().to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_licenses_cover_both_runtimes_with_readable_texts() {
        let catalog: serde_json::Value = serde_json::from_str(LICENSES).unwrap();
        let packages = catalog["packages"].as_array().unwrap();
        for name in ["react", "lucide-react", "@tanem/react-nprogress", "tauri", "serde"] {
            assert!(packages.iter().any(|entry| entry["name"] == name), "{name}");
        }
        for package in packages {
            for field in ["name", "version", "license", "source"] {
                assert!(!package[field].as_str().unwrap().is_empty());
            }
            let texts = package["texts"].as_array().unwrap();
            let license = package["license"].as_str().unwrap();
            assert_eq!(texts.is_empty(), matches!(license, "BSL-1.0" | "Zlib" | "CC0-1.0"), "{package}");
            for index in texts {
                assert!(!catalog["texts"][index.as_u64().unwrap() as usize].as_str().unwrap().is_empty());
            }
        }
    }

    #[test]
    fn embedded_licenses_select_mit_but_keep_combined_terms_and_source_notices() {
        let catalog: serde_json::Value = serde_json::from_str(LICENSES).unwrap();
        let package = |name: &str| catalog["packages"].as_array().unwrap().iter()
            .find(|entry| entry["name"] == name).unwrap();
        for name in ["tauri", "@tauri-apps/api", "@tauri-apps/plugin-clipboard-manager"] {
            let item = package(name);
            assert_eq!(item["license"], "MIT");
            assert_eq!(item["texts"].as_array().unwrap().len(), 1);
            let text = &catalog["texts"][item["texts"][0].as_u64().unwrap() as usize];
            assert!(text.as_str().unwrap().contains("Tauri Apps Contributors"));
        }
        assert_eq!(package("dpi")["license"], "Apache-2.0 AND MIT");
        assert_eq!(package("dpi")["texts"].as_array().unwrap().len(), 2);
        assert_eq!(package("brotli-decompressor")["texts"].as_array().unwrap().len(), 2);
        assert!(package("option-ext")["source"].as_str().unwrap().ends_with("/download"));
    }
}
