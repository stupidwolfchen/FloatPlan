#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(String::as_str) {
        Some("mcp") => std::process::exit(floatplan_lib::run_mcp_stdio()),
        Some("cli") => std::process::exit(floatplan_lib::run_cli(&args[2..])),
        Some("notify") => {
            let mut forwarded = Vec::with_capacity(args.len());
            forwarded.push("notify".to_string());
            forwarded.extend_from_slice(&args[2..]);
            std::process::exit(floatplan_lib::run_cli(&forwarded));
        }
        _ => floatplan_lib::run(),
    }
}
