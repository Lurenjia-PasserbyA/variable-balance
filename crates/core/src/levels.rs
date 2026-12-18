use crate::model::{GateType, Item, ItemKind, Level, LevelKind, LevelSummary, Location, Op, ProgramConfig, Side};
use crate::rat::Rat;
use serde::Deserialize;

const BATCH_01: &str = include_str!("../../../content/levels/batch-01.json");

#[derive(Debug, Deserialize)]
struct BatchFile {
    #[allow(dead_code)]
    batch: String,
    levels: Vec<Level>,
}

pub fn all_levels() -> Vec<Level> {
    let file: BatchFile = serde_json::from_str(BATCH_01).expect("content/levels/batch-01.json 必须合法");
    file.levels
}

pub fn find_level(id: &str) -> Option<Level> {
    if id == "sandbox" {
        return Some(sandbox_level());
    }
    all_levels().into_iter().find(|l| l.id == id)
}

pub fn summaries() -> Vec<LevelSummary> {
    all_levels()
        .iter()
        .enumerate()
        .map(|(i, l)| LevelSummary {
            id: l.id.clone(),
            chapter: l.chapter.clone(),
            chapter_index: l.chapter_index,
            index: (i + 1) as u32,
            title: l.title.clone(),
            story: l.story.clone(),
            objective: l.objective.clone(),
            par: l.par,
            is_sandbox: false,
            has_variable: l.items.iter().any(|it| it.kind.is_variable()),
            has_program: l.program.is_some(),
            has_gate: l.items.iter().any(|it| it.kind.is_gate()),
        })
        .collect()
}

pub fn sandbox_level() -> Level {
    let mut items = Vec::new();
    for (id, mass) in [("sw1", "1"), ("sw2", "2"), ("sw4", "4"), ("sw5", "5")] {
        items.push(Item {
            id: id.into(),
            kind: ItemKind::Weight {
                mass: Rat::parse(mass).unwrap(),
            },
            loc: Location::Home,
        });
    }
    for (id, actual) in [("sx1", "2"), ("sx2", "2")] {
        items.push(Item {
            id: id.into(),
            kind: ItemKind::Variable {
                symbol: "x".into(),
                actual: Rat::parse(actual).unwrap(),
            },
            loc: Location::Home,
        });
    }
    items.push(Item {
        id: "sgate_and".into(),
        kind: ItemKind::Gate {
            gate_type: GateType::And,
            bonus: Rat::parse("2").unwrap(),
            a: false,
            b: false,
        },
        loc: Location::Home,
    });
    items.push(Item {
        id: "sgate_not".into(),
        kind: ItemKind::Gate {
            gate_type: GateType::Not,
            bonus: Rat::parse("1").unwrap(),
            a: false,
            b: false,
        },
        loc: Location::Home,
    });
    items.push(Item {
        id: "sop_sub1".into(),
        kind: ItemKind::Op {
            op: Op::Sub {
                value: Rat::parse("1").unwrap(),
            },
        },
        loc: Location::Home,
    });
    items.push(Item {
        id: "sop_div2".into(),
        kind: ItemKind::Op {
            op: Op::Div { by: 2 },
        },
        loc: Location::Home,
    });
    Level {
        id: "sandbox".into(),
        chapter: "沙盒".into(),
        chapter_index: 99,
        title: "沙盒实验室".into(),
        story: "没有关卡目标。把变量、砝码、逻辑门和运算块摆上天平，观察力矩如何变化。".into(),
        objective: "自由实验：摆放物体、切换逻辑门、调整力臂、运行重复程序。".into(),
        par: 1,
        hints: vec![],
        kind: LevelKind::Standard,
        items,
        left_arm: Rat::one(),
        right_arm: Rat::one(),
        goal: crate::model::Goal::Balanced,
        program: Some(ProgramConfig {
            repeat: 3,
            add_mass: Rat::one(),
            text: "重复 3 次：若左重，右盘 +1 kg".into(),
        }),
        weigh: None,
        is_sandbox: true,
    }
}

/// Structural validation for content batches. Returns a list of human-readable problems.
pub fn validate_levels(levels: &[Level]) -> Vec<String> {
    let mut problems = Vec::new();
    if levels.len() != 16 {
        problems.push(format!("首批必须固定 16 关，当前 {} 关", levels.len()));
    }
    let mut per_chapter = [0usize; 4];
    let mut seen_ids = std::collections::HashSet::new();
    for (i, l) in levels.iter().enumerate() {
        if !seen_ids.insert(l.id.clone()) {
            problems.push(format!("关卡 ID 重复: {}", l.id));
        }
        if l.id != format!("L{:02}", i + 1) {
            problems.push(format!("第 {} 个关卡 ID 应为 L{:02}，实际 {}", i + 1, i + 1, l.id));
        }
        if (l.chapter_index as usize) < 4 {
            per_chapter[l.chapter_index as usize] += 1;
        } else {
            problems.push(format!("{}: chapterIndex 超出 0..3", l.id));
        }
        if l.par == 0 {
            problems.push(format!("{}: par 必须大于 0", l.id));
        }
        if l.hints.is_empty() {
            problems.push(format!("{}: 至少需要一条提示", l.id));
        }
        for (side, arm) in [("leftArm", &l.left_arm), ("rightArm", &l.right_arm)] {
            let v = arm.to_f64();
            if !(0.5..=2.0).contains(&v) || ((v - 0.5) / 0.5).fract().abs() > 1e-9 {
                problems.push(format!("{}: {side} 力臂 {v} 不在 0.5–2.0 且步长 0.5", l.id));
            }
        }
        let mut item_ids = std::collections::HashSet::new();
        for it in &l.items {
            if !item_ids.insert(it.id.clone()) {
                problems.push(format!("{}: 物体 ID 重复 {}", l.id, it.id));
            }
            if it.kind.is_weigh_block() && l.kind != LevelKind::FindHeavy {
                problems.push(format!("{}: 只有分治称量关可以有称量块", l.id));
            }
        }
        if l.kind == LevelKind::FindHeavy {
            match &l.weigh {
                Some(w) => {
                    let blocks = l.items.iter().filter(|it| it.kind.is_weigh_block()).count() as u32;
                    if blocks != w.blocks || w.blocks != 8 {
                        problems.push(format!("{}: 分治称量需要正好 8 个称量块", l.id));
                    }
                    if w.heavy >= w.blocks {
                        problems.push(format!("{}: heavy 索引越界", l.id));
                    }
                }
                None => problems.push(format!("{}: FindHeavy 缺少 weigh 配置", l.id)),
            }
        }
    }
    for (idx, count) in per_chapter.iter().enumerate() {
        if *count != 4 {
            problems.push(format!("第 {} 章应有 4 关，实际 {}", idx + 1, count));
        }
    }
    problems
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn batch_structure_is_valid() {
        let levels = all_levels();
        let problems = validate_levels(&levels);
        assert!(problems.is_empty(), "关卡校验失败: {problems:?}");
    }
}

/// Small helper kept public so tests can build a weight item without importing every enum.
pub fn weight(id: &str, mass: &str, loc: Location) -> Item {
    Item {
        id: id.to_string(),
        kind: ItemKind::Weight {
            mass: Rat::parse(mass).unwrap(),
        },
        loc,
    }
}

/// Unused helper marker for side-aware tests.
pub fn side_label(side: Side) -> &'static str {
    side.zh()
}