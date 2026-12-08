#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(String::as_str) {
        Some("mcp") => std::process::exit(floatplan_lib::run_mcp_stdio()),
        Some("cli") => std::process::exit(floatplan_lib::run_cli(&args[2..])),
        _ => floatplan_lib::run(),
    }
}
