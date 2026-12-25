fn main() {
    dictation_helper();
    tauri_build::build();
}

/// The Swift dictation helper, built where `bundle.externalBin` (in
/// `tauri.macos.conf.json`) expects it: Tauri then copies it next to the
/// executable and signs it with the app.
fn dictation_helper() {
    let var = |name: &str| std::env::var(name).unwrap_or_default();
    if var("CARGO_CFG_TARGET_OS") != "macos" {
        return;
    }
    let source = "../native/dictation";
    println!("cargo::rerun-if-changed={source}");
    let arch = match var("CARGO_CFG_TARGET_ARCH").as_str() {
        "aarch64" => "arm64",
        _ => "x86_64",
    };
    let output = format!("binaries/campus-dictation-{}", var("TARGET"));
    let built = std::process::Command::new("/bin/sh")
        .args([&format!("{source}/build.sh"), &output, arch])
        .status();
    assert!(
        built.is_ok_and(|s| s.success()),
        "the dictation helper did not build: it needs Xcode 26 or later"
    );
}
