fn main() {
    for input in ["../../Cargo.lock", "Cargo.toml", "../../package-lock.json",
        "../tooling/licenses.mjs", "../tooling/licenses"] {
        println!("cargo:rerun-if-changed={input}");
    }
    let status = std::process::Command::new("node")
        .arg("../tooling/licenses.mjs").status().expect("Run the license generator with Node.js");
    assert!(status.success(), "Could not collect third-party licenses");
    tauri_build::build()
}
