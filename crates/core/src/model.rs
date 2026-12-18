use crate::rat::Rat;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    Left,
    Right,
}

impl Side {
    pub fn key(self) -> &'static str {
        match self {
            Side::Left => "left",
            Side::Right => "right",
        }
    }
    pub fn zh(self) -> &'static str {
        match self {
            Side::Left => "左",
            Side::Right => "右",
        }
    }
    pub fn other(self) -> Side {
        match self {
            Side::Left => Side::Right,
            Side::Right => Side::Left,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Op {
    Sub { value: Rat },
    Div { by: u32 },
}

impl Op {
    pub fn label(&self) -> String {
        match self {
            Op::Sub { value } => format!("− {} kg", value.decimal()),
            Op::Div { by } => format!("÷ {}", by),
        }
    }
    pub fn describe(&self) -> String {
        match self {
            Op::Sub { value } => format!("减去 {} kg", value.decimal()),
            Op::Div { by } => format!("除以 {}", by),
        }
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum GateType {
    And,
    Not,
}

impl GateType {
    pub fn label(self) -> &'static str {
        match self {
            GateType::And => "AND",
            GateType::Not => "NOT",
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ItemKind {
    Weight {
        mass: Rat,
    },
    Variable {
        symbol: String,
        actual: Rat,
    },
    Gate {
        gate_type: GateType,
        bonus: Rat,
        #[serde(default)]
        a: bool,
        #[serde(default)]
        b: bool,
    },
    Op {
        op: Op,
    },
    WeighBlock {
        index: u32,
        actual: Rat,
    },
}

impl ItemKind {
    pub fn is_op(&self) -> bool {
        matches!(self, ItemKind::Op { .. })
    }
    pub fn is_gate(&self) -> bool {
        matches!(self, ItemKind::Gate { .. })
    }
    pub fn is_weigh_block(&self) -> bool {
        matches!(self, ItemKind::WeighBlock { .. })
    }
    pub fn is_variable(&self) -> bool {
        matches!(self, ItemKind::Variable { .. })
    }
    pub fn gate_active(&self) -> bool {
        match self {
            ItemKind::Gate {
                gate_type,
                a,
                b,
                ..
            } => match gate_type {
                GateType::And => *a && *b,
                GateType::Not => !*a,
            },
            _ => false,
        }
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Location {
    Home,
    Left,
    Right,
    Console,
    Held,
    Removed,
    Weigh,
}

impl Location {
    pub fn side(&self) -> Option<Side> {
        match self {
            Location::Left => Some(Side::Left),
            Location::Right => Some(Side::Right),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Item {
    pub id: String,
    pub kind: ItemKind,
    pub loc: Location,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LevelKind {
    Standard,
    FindHeavy,
}

impl Default for LevelKind {
    fn default() -> Self {
        LevelKind::Standard
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Goal {
    Balanced,
    IsolateVariable,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProgramConfig {
    pub repeat: u32,
    pub add_mass: Rat,
    pub text: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WeighConfig {
    pub blocks: u32,
    /// Zero-based index of the heavy block.
    pub heavy: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Level {
    pub id: String,
    pub chapter: String,
    pub chapter_index: u32,
    pub title: String,
    pub story: String,
    pub objective: String,
    pub par: u32,
    pub hints: Vec<String>,
    #[serde(default)]
    pub kind: LevelKind,
    #[serde(default)]
    pub items: Vec<Item>,
    pub left_arm: Rat,
    pub right_arm: Rat,
    pub goal: Goal,
    #[serde(default)]
    pub program: Option<ProgramConfig>,
    #[serde(default)]
    pub weigh: Option<WeighConfig>,
    #[serde(skip, default)]
    pub is_sandbox: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LevelSummary {
    pub id: String,
    pub chapter: String,
    pub chapter_index: u32,
    pub index: u32,
    pub title: String,
    pub story: String,
    pub objective: String,
    pub par: u32,
    pub is_sandbox: bool,
    pub has_variable: bool,
    pub has_program: bool,
    pub has_gate: bool,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ConsoleMode {
    Both,
    Left,
    Right,
}

impl ConsoleMode {
    pub fn cycle(self) -> Self {
        match self {
            ConsoleMode::Both => ConsoleMode::Left,
            ConsoleMode::Left => ConsoleMode::Right,
            ConsoleMode::Right => ConsoleMode::Both,
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            ConsoleMode::Both => "双侧同步",
            ConsoleMode::Left => "仅左侧",
            ConsoleMode::Right => "仅右侧",
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum WeighResult {
    Left,
    Right,
    Equal,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WeighState {
    #[serde(default)]
    pub left: Vec<u32>,
    #[serde(default)]
    pub right: Vec<u32>,
    #[serde(default)]
    pub used: u32,
    #[serde(default)]
    pub last_result: Option<WeighResult>,
    #[serde(default)]
    pub guess: Option<u32>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct State {
    pub items: Vec<Item>,
    pub left_arm: Rat,
    pub right_arm: Rat,
    #[serde(default)]
    pub held: Option<String>,
    pub console_mode: ConsoleMode,
    #[serde(default)]
    pub moves: u32,
    #[serde(default)]
    pub solved: bool,
    #[serde(default)]
    pub revealed: bool,
    #[serde(default)]
    pub weigh: Option<WeighState>,
    #[serde(default)]
    pub sandbox_repeat: Option<u32>,
    #[serde(default)]
    pub log: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    PickUp {
        item: String,
    },
    PlacePan {
        side: Side,
    },
    ReturnHome,
    InsertConsole,
    PullConsole,
    CycleConsoleMode,
    ToggleGate {
        gate: String,
        input: String,
    },
    AdjustArm {
        side: Side,
        delta: i32,
    },
    RunProgram,
    Weigh {
        left: Vec<u32>,
        right: Vec<u32>,
    },
    Guess {
        index: u32,
    },
    SetRepeat {
        repeat: u32,
    },
}

// ---------- JSON view models for the Web front end ----------

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LevelView {
    pub id: String,
    pub chapter: String,
    pub chapter_index: u32,
    pub title: String,
    pub story: String,
    pub objective: String,
    pub par: u32,
    pub hints_total: usize,
    pub hint_costs: Vec<u32>,
    pub is_sandbox: bool,
    pub has_weigh: bool,
    pub has_program: bool,
    pub has_gate: bool,
    pub has_ops: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemView {
    pub id: String,
    pub kind: String,
    pub label: String,
    pub loc: String,
    pub mass: Option<f64>,
    pub actual: Option<f64>,
    pub symbol: Option<String>,
    pub op_label: Option<String>,
    pub gate_type: Option<String>,
    pub bonus: Option<f64>,
    pub a: Option<bool>,
    pub b: Option<bool>,
    pub active: Option<bool>,
    pub index: Option<u32>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GateView {
    pub id: String,
    pub gate_type: String,
    pub a: bool,
    pub b: bool,
    pub bonus: f64,
    pub active: bool,
    pub loc: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgramView {
    pub repeat: u32,
    pub add_mass: f64,
    pub text: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WeighView {
    pub used: u32,
    pub max: u32,
    pub last_result: Option<String>,
    pub left: Vec<u32>,
    pub right: Vec<u32>,
    pub guess: Option<u32>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StateView {
    pub items: Vec<ItemView>,
    pub held: Option<String>,
    pub left_arm: f64,
    pub right_arm: f64,
    pub console_mode: String,
    pub console_mode_label: String,
    pub console_slot: Option<String>,
    pub console_op_label: Option<String>,
    pub gates: Vec<GateView>,
    pub program: Option<ProgramView>,
    pub weigh: Option<WeighView>,
    pub moves: u32,
    pub solved: bool,
    pub revealed: BTreeMap<String, String>,
    pub repeat: Option<u32>,
    pub log: Vec<String>,
    pub is_sandbox: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BalanceView {
    pub left_mass: f64,
    pub right_mass: f64,
    pub left_arm: f64,
    pub right_arm: f64,
    pub left_torque: f64,
    pub right_torque: f64,
    pub diff: f64,
    pub balanced: bool,
    pub tilt: f64,
    pub left_items: Vec<String>,
    pub right_items: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineView {
    pub level: LevelView,
    pub state: StateView,
    pub balance: BalanceView,
    pub score: u32,
    pub stars: u32,
    pub hint_penalty: u32,
    pub hint_text: Option<String>,
    pub message: Option<String>,
    pub error: Option<String>,
    pub is_solved: bool,
    pub can_undo: bool,
    pub can_redo: bool,
    pub hint_index: u32,
}