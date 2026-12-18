use std::process::ExitCode;
use vb_core::{levels, Action, Engine};

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("list") | None => {
            for l in levels::summaries() {
                println!("{}  [{}] {}  (par {})", l.id, l.chapter, l.title, l.par);
            }
            ExitCode::SUCCESS
        }
        Some("validate") => {
            let problems = levels::validate_levels(&levels::all_levels());
            if problems.is_empty() {
                println!("关卡内容校验通过：16 关，4 章 × 4 关。");
                ExitCode::SUCCESS
            } else {
                for p in &problems {
                    eprintln!("- {p}");
                }
                ExitCode::FAILURE
            }
        }
        Some("view") => {
            let id = args.get(1).map(String::as_str).unwrap_or("L01");
            match Engine::from_id(id) {
                Some(e) => {
                    println!("{}", serde_json::to_string_pretty(&e.view()).unwrap());
                    ExitCode::SUCCESS
                }
                None => {
                    eprintln!("未知关卡 ID: {id}");
                    ExitCode::FAILURE
                }
            }
        }
        Some("simulate") => {
            // vb-cli simulate L01 '[{"type":"pick_up","item":"w5"}, ...]'
            let id = args.get(1).map(String::as_str).unwrap_or("L01");
            let actions_json = args.get(2).map(String::as_str).unwrap_or("[]");
            let mut engine = match Engine::from_id(id) {
                Some(e) => e,
                None => {
                    eprintln!("未知关卡 ID: {id}");
                    return ExitCode::FAILURE;
                }
            };
            let actions: Vec<Action> = match serde_json::from_str(actions_json) {
                Ok(a) => a,
                Err(e) => {
                    eprintln!("动作列表不是合法 JSON: {e}");
                    return ExitCode::FAILURE;
                }
            };
            for action in actions {
                if let Err(e) = engine.apply(action) {
                    eprintln!("动作失败: {e}");
                    return ExitCode::FAILURE;
                }
            }
            let view = engine.view();
            println!(
                "solved={} moves={} score={} stars={} balance={}",
                view.is_solved, view.state.moves, view.score, view.stars, view.balance.balanced
            );
            if view.is_solved {
                ExitCode::SUCCESS
            } else {
                ExitCode::FAILURE
            }
        }
        Some(other) => {
            eprintln!("未知命令: {other}\n用法: vb-cli <list|validate|view <id>|simulate <id> <actions-json>>");
            ExitCode::FAILURE
        }
    }
}