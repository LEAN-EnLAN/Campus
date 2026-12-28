fn main() {
    helper("dictation");
    helper("reader");
    helper("voice");
    tauri_build::build();
}

/// A Swift helper, built where `bundle.externalBin` (in `tauri.macos.conf.json`)
/// expects it: Tauri then copies it next to the executable and signs it with the app.
fn helper(name: &str) {
    let var = |name: &str| std::env::var(name).unwrap_or_default();
    if var("CARGO_CFG_TARGET_OS") != "macos" {
        return;
    }
    let source = format!("../native/{name}");
    println!("cargo::rerun-if-changed={source}");
    let arch = match var("CARGO_CFG_TARGET_ARCH").as_str() {
        "aarch64" => "arm64",
        _ => "x86_64",
    };
    let output = format!("binaries/campus-{name}-{}", var("TARGET"));
    let built = std::process::Command::new("/bin/sh")
        .args([&format!("{source}/build.sh"), &output, arch])
        .status();
    assert!(
        built.is_ok_and(|s| s.success()),
        "campus-{name} did not build: it needs Xcode 26 or later"
    );
}
