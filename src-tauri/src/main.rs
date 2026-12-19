#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "windows")]
fn attach_parent_console_if_cli(subcommand: Option<&str>) {
    if matches!(
        subcommand,
        Some("cli") | Some("notify") | Some("help") | Some("--help") | Some("-h") | Some("--version") | Some("-V")
    ) {
        #[link(name = "kernel32")]
        extern "system" {
            fn AttachConsole(dwProcessId: u32) -> i32;
        }
        unsafe {
            let _ = AttachConsole(0xFFFF_FFFF);
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn attach_parent_console_if_cli(_subcommand: Option<&str>) {}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let subcommand = args.get(1).map(String::as_str);
    attach_parent_console_if_cli(subcommand);
    match subcommand {
        Some("mcp") => std::process::exit(floatplan_lib::run_mcp_stdio()),
        Some("cli") => std::process::exit(floatplan_lib::run_cli(&args[2..])),
        Some("help") | Some("--help") | Some("-h") => {
            std::process::exit(floatplan_lib::run_cli(&["help".to_string()]));
        }
        Some("--version") | Some("-V") => {
            println!("floatplan {}", env!("CARGO_PKG_VERSION"));
            std::process::exit(0);
        }
        Some("notify") => {
            let mut forwarded = Vec::with_capacity(args.len());
            forwarded.push("notify".to_string());
            forwarded.extend_from_slice(&args[2..]);
            std::process::exit(floatplan_lib::run_cli(&forwarded));
        }
        _ => floatplan_lib::run(),
    }
}
