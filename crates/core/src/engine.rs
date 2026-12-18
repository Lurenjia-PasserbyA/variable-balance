use crate::levels;
use crate::model::*;
use crate::rat::Rat;
use std::collections::BTreeMap;

pub const HINT_COSTS: [u32; 3] = [30, 70, 150];
const ARM_MIN: &str = "0.5";
const ARM_MAX: &str = "2.0";
const ARM_STEP: &str = "0.5";

#[derive(Clone)]
pub struct Engine {
    pub level: Level,
    pub state: State,
    initial: State,
    history: Vec<State>,
    future: Vec<State>,
    pub hints_used: u32,
    pub hint_text: Option<String>,
    pub message: Option<String>,
    pub error: Option<String>,
}

#[derive(Clone, Debug)]
pub struct BalanceCalc {
    pub left_mass: Rat,
    pub right_mass: Rat,
    pub left_torque: Rat,
    pub right_torque: Rat,
    pub diff: Rat,
}

impl BalanceCalc {
    pub fn balanced(&self) -> bool {
        self.diff.is_zero()
    }
}

impl Engine {
    pub fn new(level: Level) -> Self {
        let weigh = if level.kind == LevelKind::FindHeavy {
            Some(WeighState::default())
        } else {
            None
        };
        let sandbox_repeat = if level.is_sandbox {
            Some(level.program.as_ref().map(|p| p.repeat).unwrap_or(3))
        } else {
            None
        };
        let initial = State {
            items: level.items.clone(),
            left_arm: level.left_arm.clone(),
            right_arm: level.right_arm.clone(),
            held: None,
            console_mode: ConsoleMode::Both,
            moves: 0,
            solved: false,
            revealed: false,
            weigh,
            sandbox_repeat,
            log: vec![if level.is_sandbox {
                "进入沙盒实验室：自由摆放、运算和观察。".to_string()
            } else {
                format!("进入 {} · {}：{}", level.chapter, level.title, level.objective)
            }],
        };
        Engine {
            level,
            state: initial.clone(),
            initial,
            history: Vec::new(),
            future: Vec::new(),
            hints_used: 0,
            hint_text: None,
            message: None,
            error: None,
        }
    }

    pub fn from_id(id: &str) -> Option<Self> {
        levels::find_level(id).map(Engine::new)
    }

    fn is_held(&self, id: &str) -> bool {
        self.state.held.as_deref() == Some(id)
    }

    fn item_index(&self, id: &str) -> Result<usize, String> {
        self.state
            .items
            .iter()
            .position(|it| it.id == id)
            .ok_or_else(|| format!("找不到物体 {id}"))
    }

    fn item_label(kind: &ItemKind) -> String {
        match kind {
            ItemKind::Weight { mass } => format!("{} kg 砝码", mass.decimal()),
            ItemKind::Variable { symbol, .. } => format!("变量 {symbol}"),
            ItemKind::Gate {
                gate_type, bonus, ..
            } => format!("{} 门（+{} kg）", gate_type.label(), bonus.decimal()),
            ItemKind::Op { op } => format!("运算块 {}", op.label()),
            ItemKind::WeighBlock { index, .. } => format!("变量块 {}", block_letter(*index)),
        }
    }

    fn side_mass(&self, side: Side) -> Rat {
        let mut total = Rat::zero();
        for it in &self.state.items {
            if self.is_held(&it.id) {
                continue;
            }
            if it.loc.side() != Some(side) {
                continue;
            }
            match &it.kind {
                ItemKind::Weight { mass } => total = total + mass.clone(),
                ItemKind::Variable { actual, .. } => total = total + actual.clone(),
                ItemKind::Gate { bonus, .. } => {
                    if it.kind.gate_active() {
                        total = total + bonus.clone();
                    }
                }
                _ => {}
            }
        }
        total
    }

    pub fn balance_calc(&self) -> BalanceCalc {
        let left_mass = self.side_mass(Side::Left);
        let right_mass = self.side_mass(Side::Right);
        let left_torque = left_mass.clone() * self.state.left_arm.clone();
        let right_torque = right_mass.clone() * self.state.right_arm.clone();
        let diff = left_torque.clone() - right_torque.clone();
        BalanceCalc {
            left_mass,
            right_mass,
            left_torque,
            right_torque,
            diff,
        }
    }

    fn isolate_ok(&self) -> bool {
        let mut vars: Vec<&Item> = Vec::new();
        for it in &self.state.items {
            if self.is_held(&it.id) {
                continue;
            }
            if it.kind.is_variable() && it.loc.side().is_some() {
                vars.push(it);
            }
        }
        if vars.len() != 1 {
            return false;
        }
        let var = vars[0];
        let side = var.loc.side().unwrap();
        let other = side.other();
        let mut other_has_weight = false;
        for it in &self.state.items {
            if self.is_held(&it.id) {
                continue;
            }
            if it.loc.side() == Some(side) && it.id != var.id {
                return false;
            }
            if it.loc.side() == Some(other) {
                if it.kind.is_variable() {
                    return false;
                }
                if matches!(it.kind, ItemKind::Weight { .. }) {
                    other_has_weight = true;
                }
            }
        }
        other_has_weight
    }

    fn check_solved(&mut self) {
        if self.level.is_sandbox || self.level.kind == LevelKind::FindHeavy {
            return;
        }
        if self.state.solved {
            return;
        }
        let bal = self.balance_calc();
        if !bal.balanced() {
            return;
        }
        let ok = match self.level.goal {
            Goal::Balanced => true,
            Goal::IsolateVariable => self.isolate_ok(),
        };
        if ok {
            self.state.solved = true;
        }
    }

    pub fn hint_penalty(&self) -> u32 {
        (0..self.hints_used)
            .map(|i| HINT_COSTS.get(i as usize).copied().unwrap_or(150))
            .sum()
    }

    pub fn score(&self) -> u32 {
        if self.level.is_sandbox {
            return 1000;
        }
        let over = self.state.moves.saturating_sub(self.level.par);
        let raw = 1000i64 - over as i64 * 40 - self.hint_penalty() as i64;
        raw.clamp(100, 1000) as u32
    }

    pub fn stars(&self) -> u32 {
        let s = self.score();
        if s >= 850 {
            3
        } else if s >= 600 {
            2
        } else {
            1
        }
    }

    pub fn apply(&mut self, action: Action) -> Result<(), String> {
        self.error = None;
        self.message = None;
        if self.state.solved {
            let msg = "关卡已完成，重置或撤销后可继续操作".to_string();
            self.error = Some(msg.clone());
            return Err(msg);
        }
        let backup = self.state.clone();
        match self.inner_apply(&action) {
            Ok(msg) => {
                let changed = self.state != backup;
                if changed {
                    self.check_solved();
                    if self.state.solved && !self.state.revealed {
                        self.state.revealed = true;
                    }
                    self.history.push(backup);
                    if self.history.len() > 200 {
                        self.history.remove(0);
                    }
                    self.future.clear();
                    if self.state.solved {
                        let done = format!(
                            "关卡完成！得分 {}（{} 星），步数 {}，目标步数 {}。",
                            self.score(),
                            self.stars(),
                            self.state.moves,
                            self.level.par
                        );
                        self.state.log.push(done);
                        if self.state.log.len() > 40 {
                            let overflow = self.state.log.len() - 40;
                            self.state.log.drain(0..overflow);
                        }
                    }
                }
                self.state.log.push(msg.clone());
                if self.state.log.len() > 40 {
                    let overflow = self.state.log.len() - 40;
                    self.state.log.drain(0..overflow);
                }
                self.message = Some(msg);
                Ok(())
            }
            Err(e) => {
                self.state = backup;
                self.error = Some(e.clone());
                Err(e)
            }
        }
    }

    fn inner_apply(&mut self, action: &Action) -> Result<String, String> {
        match action {
            Action::PickUp { item } => {
                if self.state.held.is_some() {
                    return Err("手里已经拿着东西了：先放到托盘/运算台，或按 Q 还回收纳处".into());
                }
                let idx = self.item_index(item)?;
                let kind = self.state.items[idx].kind.clone();
                let loc = self.state.items[idx].loc;
                if kind.is_weigh_block() || loc == Location::Weigh {
                    return Err("分治称量块请通过中央运算台的称量记录面板操作".into());
                }
                if matches!(loc, Location::Removed) {
                    return Err("这个物体已经用掉了".into());
                }
                let label = Self::item_label(&kind);
                self.state.held = Some(item.clone());
                Ok(format!("拿起了 {label}"))
            }
            Action::PlacePan { side } => {
                let held_id = self
                    .state
                    .held
                    .clone()
                    .ok_or_else(|| "手里没有东西：先瞄准物体按 E 拿起".to_string())?;
                let idx = self.item_index(&held_id)?;
                let kind = self.state.items[idx].kind.clone();
                if kind.is_op() {
                    return Err("运算块不能放到托盘上，请插入中央运算台".into());
                }
                if kind.is_weigh_block() {
                    return Err("分治称量块不能放到托盘上".into());
                }
                let label = Self::item_label(&kind);
                self.state.items[idx].loc = match side {
                    Side::Left => Location::Left,
                    Side::Right => Location::Right,
                };
                self.state.held = None;
                self.state.moves += 1;
                Ok(format!("把 {label} 放到{}托盘", side.zh()))
            }
            Action::ReturnHome => {
                let held_id = self
                    .state
                    .held
                    .clone()
                    .ok_or_else(|| "手里没有东西".to_string())?;
                let idx = self.item_index(&held_id)?;
                let old_loc = self.state.items[idx].loc;
                let kind = self.state.items[idx].kind.clone();
                self.state.items[idx].loc = Location::Home;
                self.state.held = None;
                if matches!(old_loc, Location::Left | Location::Right) {
                    self.state.moves += 1;
                }
                Ok(format!("把 {} 收到收纳架", Self::item_label(&kind)))
            }
            Action::InsertConsole => {
                let held_id = self
                    .state
                    .held
                    .clone()
                    .ok_or_else(|| "手里没有东西".to_string())?;
                let idx = self.item_index(&held_id)?;
                let kind = self.state.items[idx].kind.clone();
                if !kind.is_op() {
                    return Err("只有运算块可以插入中央运算台".into());
                }
                if self.console_op_index().is_some() {
                    return Err("中央运算台已经有一个运算块了，先把它拿走".into());
                }
                self.state.items[idx].loc = Location::Console;
                self.state.held = None;
                let label = Self::item_label(&kind);
                Ok(format!("把 {label} 插入中央运算台"))
            }
            Action::CycleConsoleMode => {
                self.state.console_mode = self.state.console_mode.clone().cycle();
                Ok(format!(
                    "运算台模式切换为：{}",
                    self.state.console_mode.label()
                ))
            }
            Action::PullConsole => {
                if self.state.held.is_some() {
                    return Err("请先放下手里的物体，再拉运算台拉杆".into());
                }
                let idx = self
                    .console_op_index()
                    .ok_or_else(|| "请先把运算块插入中央运算台".to_string())?;
                let op = match &self.state.items[idx].kind {
                    ItemKind::Op { op } => op.clone(),
                    _ => return Err("中央槽里不是运算块".into()),
                };
                let mode = self.state.console_mode.clone();
                let sides: Vec<Side> = match mode {
                    ConsoleMode::Both => vec![Side::Left, Side::Right],
                    ConsoleMode::Left => vec![Side::Left],
                    ConsoleMode::Right => vec![Side::Right],
                };
                for side in &sides {
                    self.apply_op_to_side(*side, &op)?;
                }
                self.state.moves += 1;
                let scope = match mode {
                    ConsoleMode::Both => "两侧同步".to_string(),
                    ConsoleMode::Left => "仅左侧（注意：天平会失去平衡）".to_string(),
                    ConsoleMode::Right => "仅右侧（注意：天平会失去平衡）".to_string(),
                };
                Ok(format!("运算台对{scope}执行 {}（{}）", op.label(), op.describe()))
            }
            Action::ToggleGate { gate, input } => {
                let idx = self.item_index(gate)?;
                let gate_type = match &self.state.items[idx].kind {
                    ItemKind::Gate { gate_type, .. } => *gate_type,
                    _ => return Err(format!("{gate} 不是逻辑门")),
                };
                let input = input.to_ascii_lowercase();
                match (gate_type, input.as_str()) {
                    (GateType::And, "a") | (GateType::And, "b") | (GateType::Not, "a") => {}
                    (GateType::Not, "b") => return Err("NOT 门只有一个输入 A".into()),
                    _ => return Err(format!("未知的开关输入 {input}")),
                }
                let (new_a, new_b, active, label) = if let ItemKind::Gate {
                    gate_type,
                    a,
                    b,
                    bonus,
                } = &mut self.state.items[idx].kind
                {
                    if input == "a" {
                        *a = !*a;
                    } else {
                        *b = !*b;
                    }
                    let active = match gate_type {
                        GateType::And => *a && *b,
                        GateType::Not => !*a,
                    };
                    (
                        *a,
                        *b,
                        active,
                        format!("{}（A={} B={}，+{} kg）", gate_type.label(), *a as u8, *b as u8, bonus.decimal()),
                    )
                } else {
                    unreachable!()
                };
                let _ = new_a;
                let _ = new_b;
                self.state.moves += 1;
                Ok(format!("切换 {label}：{}", if active { "输出开启" } else { "输出关闭" }))
            }
            Action::AdjustArm { side, delta } => {
                if *delta == 0 {
                    return Err("力臂没有变化".into());
                }
                let step = Rat::parse(ARM_STEP).unwrap();
                let min = Rat::parse(ARM_MIN).unwrap();
                let max = Rat::parse(ARM_MAX).unwrap();
                let current = match side {
                    Side::Left => self.state.left_arm.clone(),
                    Side::Right => self.state.right_arm.clone(),
                };
                let raw = current.clone() + step * Rat::new(*delta as i64, 1);
                let next = if raw < min {
                    min
                } else if raw > max {
                    max
                } else {
                    raw
                };
                if next == current {
                    return Err(format!(
                        "{}盘力臂已经到达极限（0.5–2.0 m）",
                        side.zh()
                    ));
                }
                match side {
                    Side::Left => self.state.left_arm = next.clone(),
                    Side::Right => self.state.right_arm = next.clone(),
                }
                self.state.moves += 1;
                Ok(format!(
                    "{}盘力臂调整为 {} m",
                    side.zh(),
                    next.decimal()
                ))
            }
            Action::RunProgram => {
                if self.state.held.is_some() {
                    return Err("请先放下手里的物体，再运行程序".into());
                }
                let (repeat, add_mass) = if self.level.is_sandbox {
                    (
                        self.state.sandbox_repeat.unwrap_or(3),
                        Rat::one(),
                    )
                } else {
                    let p = self
                        .level
                        .program
                        .as_ref()
                        .ok_or_else(|| "本关没有程序".to_string())?;
                    (p.repeat, p.add_mass.clone())
                };
                if repeat == 0 {
                    return Err("重复次数为 0，程序没有可执行的内容".into());
                }
                let mut triggered = 0u32;
                for _ in 0..repeat {
                    let bal = self.balance_calc();
                    if bal.left_torque > bal.right_torque {
                        let id = self.next_program_weight_id();
                        self.state.items.push(Item {
                            id,
                            kind: ItemKind::Weight {
                                mass: add_mass.clone(),
                            },
                            loc: Location::Right,
                        });
                        triggered += 1;
                    }
                }
                self.state.moves += 1;
                if triggered == 0 {
                    Ok(format!("程序执行完成：重复 {repeat} 次，条件始终为假，没有加砝码"))
                } else {
                    Ok(format!(
                        "程序执行完成：重复 {repeat} 次，触发 {triggered} 次，右盘共 +{} kg",
                        (add_mass * Rat::new(triggered as i64, 1)).decimal()
                    ))
                }
            }
            Action::Weigh { left, right } => self.apply_weigh(left, right),
            Action::Guess { index } => self.apply_guess(*index),
            Action::SetRepeat { repeat } => {
                if !self.level.is_sandbox {
                    return Err("只有沙盒可以自由设置重复次数".into());
                }
                if *repeat > 12 {
                    return Err("沙盒重复次数最多 12".into());
                }
                self.state.sandbox_repeat = Some(*repeat);
                Ok(format!("沙盒程序重复次数设为 {repeat}"))
            }
        }
    }

    fn console_op_index(&self) -> Option<usize> {
        self.state.items.iter().position(|it| {
            it.loc == Location::Console && it.kind.is_op() && !self.is_held(&it.id)
        })
    }

    fn apply_op_to_side(&mut self, side: Side, op: &Op) -> Result<(), String> {
        let loc = match side {
            Side::Left => Location::Left,
            Side::Right => Location::Right,
        };
        let idxs: Vec<usize> = self
            .state
            .items
            .iter()
            .enumerate()
            .filter(|(_, it)| it.loc == loc && !self.is_held(&it.id))
            .map(|(i, _)| i)
            .collect();
        match op {
            Op::Sub { value } => {
                let weight_idxs: Vec<usize> = idxs
                    .iter()
                    .copied()
                    .filter(|&i| matches!(self.state.items[i].kind, ItemKind::Weight { .. }))
                    .collect();
                if weight_idxs.is_empty() {
                    return Err(format!(
                        "{}盘没有已知砝码，无法执行 {}——先看看两边是否都有可减去的常数",
                        side.zh(),
                        op.label()
                    ));
                }
                let total = weight_idxs.iter().fold(Rat::zero(), |acc, &i| {
                    if let ItemKind::Weight { mass } = &self.state.items[i].kind {
                        acc + mass.clone()
                    } else {
                        acc
                    }
                });
                if total < *value {
                    return Err(format!(
                        "{}盘只有 {} kg 砝码，不足以执行 {}",
                        side.zh(),
                        total.decimal(),
                        op.label()
                    ));
                }
                let mut remaining = value.clone();
                for i in weight_idxs {
                    if remaining.is_zero() {
                        break;
                    }
                    if let ItemKind::Weight { mass } = &mut self.state.items[i].kind {
                        if mass.clone() <= remaining {
                            remaining = remaining - mass.clone();
                            self.state.items[i].loc = Location::Removed;
                        } else {
                            *mass = mass.clone() - remaining.clone();
                            remaining = Rat::zero();
                        }
                    }
                }
                Ok(())
            }
            Op::Div { by } => {
                if *by == 0 {
                    return Err("除数不能为零".into());
                }
                let var_idxs: Vec<usize> = idxs
                    .iter()
                    .copied()
                    .filter(|&i| self.state.items[i].kind.is_variable())
                    .collect();
                let weight_idxs: Vec<usize> = idxs
                    .iter()
                    .copied()
                    .filter(|&i| matches!(self.state.items[i].kind, ItemKind::Weight { .. }))
                    .collect();
                if var_idxs.is_empty() && weight_idxs.is_empty() {
                    return Err(format!(
                        "{}盘没有可以执行 {} 的变量或砝码",
                        side.zh(),
                        op.label()
                    ));
                }
                if var_idxs.len() as u32 % *by != 0 {
                    return Err(format!(
                        "{}盘有 {} 块变量，不能被 {} 整除；先做减法，让变量块数量能被整除",
                        side.zh(),
                        var_idxs.len(),
                        by
                    ));
                }
                let keep = var_idxs.len() / *by as usize;
                for &i in var_idxs.iter().skip(keep) {
                    self.state.items[i].loc = Location::Removed;
                }
                if !weight_idxs.is_empty() {
                    let total = weight_idxs.iter().fold(Rat::zero(), |acc, &i| {
                        if let ItemKind::Weight { mass } = &self.state.items[i].kind {
                            acc + mass.clone()
                        } else {
                            acc
                        }
                    });
                    let new_total = total / Rat::new(*by as i64, 1);
                    let first = weight_idxs[0];
                    for &i in weight_idxs.iter().skip(1) {
                        self.state.items[i].loc = Location::Removed;
                    }
                    if new_total.is_zero() {
                        self.state.items[first].loc = Location::Removed;
                    } else if let ItemKind::Weight { mass } = &mut self.state.items[first].kind {
                        *mass = new_total;
                    }
                }
                Ok(())
            }
        }
    }

    fn next_program_weight_id(&self) -> String {
        let mut n = self.state.items.len();
        loop {
            let id = format!("prog_w{n}");
            if !self.state.items.iter().any(|it| it.id == id) {
                return id;
            }
            n += 1;
        }
    }

    fn weigh_block_mass(&self, index: u32) -> Option<Rat> {
        self.state.items.iter().find_map(|it| match &it.kind {
            ItemKind::WeighBlock { index: i, actual } if *i == index => Some(actual.clone()),
            _ => None,
        })
    }

    fn apply_weigh(&mut self, left: &[u32], right: &[u32]) -> Result<String, String> {
        let cfg = self
            .level
            .weigh
            .clone()
            .ok_or_else(|| "本关不支持分治称量".to_string())?;
        let mut state = self
            .state
            .weigh
            .clone()
            .ok_or_else(|| "称量状态缺失".to_string())?;
        if state.used >= 2 {
            return Err("最多只能称量 2 次；现在请提交答案，或重置关卡重新开始".into());
        }
        if left.is_empty() || right.is_empty() {
            return Err("左右两侧都要至少放一个变量块".into());
        }
        let mut seen = std::collections::HashSet::new();
        for &i in left.iter().chain(right.iter()) {
            if i >= cfg.blocks {
                return Err(format!("变量块编号 {i} 不存在"));
            }
            if !seen.insert(i) {
                return Err("同一个变量块不能同时放在两边".into());
            }
        }
        let left_mass = left.iter().fold(Rat::zero(), |acc, &i| {
            acc + self.weigh_block_mass(i).unwrap_or_else(Rat::zero)
        });
        let right_mass = right.iter().fold(Rat::zero(), |acc, &i| {
            acc + self.weigh_block_mass(i).unwrap_or_else(Rat::zero)
        });
        let result = if left_mass > right_mass {
            WeighResult::Left
        } else if right_mass > left_mass {
            WeighResult::Right
        } else {
            WeighResult::Equal
        };
        state.left = left.to_vec();
        state.right = right.to_vec();
        state.used += 1;
        state.last_result = Some(result.clone());
        state.guess = None;
        let result_zh = match result {
            WeighResult::Left => "左侧更重",
            WeighResult::Right => "右侧更重",
            WeighResult::Equal => "平衡",
        };
        self.state.weigh = Some(state.clone());
        self.state.moves += 1;
        Ok(format!(
            "第 {} 次称量：{}（左 {} vs 右 {}）",
            state.used,
            result_zh,
            left.iter().map(|i| block_letter(*i).to_string()).collect::<Vec<_>>().join(" "),
            right.iter().map(|i| block_letter(*i).to_string()).collect::<Vec<_>>().join(" ")
        ))
    }

    fn apply_guess(&mut self, index: u32) -> Result<String, String> {
        let cfg = self
            .level
            .weigh
            .clone()
            .ok_or_else(|| "本关不支持分治称量".to_string())?;
        if index >= cfg.blocks {
            return Err(format!("变量块编号 {index} 不存在"));
        }
        let mut state = self.state.weigh.clone().unwrap_or_default();
        state.guess = Some(index);
        self.state.weigh = Some(state);
        self.state.moves += 1;
        if index == cfg.heavy {
            self.state.solved = true;
            self.state.revealed = true;
            Ok(format!(
                "答案正确！{} 是偏重块，用了 {} 次称量。",
                block_letter(index),
                self.state.weigh.as_ref().map(|w| w.used).unwrap_or(0)
            ))
        } else {
            Ok(format!(
                "{} 不是偏重块。再检查一下称量结果，再试一次（这次尝试计入步数）。",
                block_letter(index)
            ))
        }
    }

    pub fn use_hint(&mut self) -> Result<String, String> {
        self.error = None;
        self.message = None;
        let idx = self.hints_used as usize;
        if self.level.is_sandbox || idx >= self.level.hints.len() {
            let msg = "已经看完本关的全部提示了".to_string();
            self.error = Some(msg.clone());
            return Err(msg);
        }
        let text = self.level.hints[idx].clone();
        self.hints_used += 1;
        self.hint_text = Some(text.clone());
        self.message = Some(format!("提示 {} / {}（扣分 {}）", idx + 1, self.level.hints.len(), HINT_COSTS.get(idx).copied().unwrap_or(150)));
        Ok(text)
    }

    pub fn reset(&mut self) {
        self.state = self.initial.clone();
        self.history.clear();
        self.future.clear();
        self.hints_used = 0;
        self.hint_text = None;
        self.error = None;
        self.message = Some("关卡已重置".into());
    }

    pub fn undo(&mut self) -> bool {
        if let Some(prev) = self.history.pop() {
            self.error = None;
            self.hint_text = None;
            let current = std::mem::replace(&mut self.state, prev);
            self.future.push(current);
            self.message = Some("已撤销上一步".into());
            true
        } else {
            self.error = Some("没有可以撤销的操作".into());
            false
        }
    }

    pub fn redo(&mut self) -> bool {
        if let Some(next) = self.future.pop() {
            self.error = None;
            self.hint_text = None;
            let current = std::mem::replace(&mut self.state, next);
            self.history.push(current);
            self.message = Some("已重做一步".into());
            true
        } else {
            self.error = Some("没有可以重做的操作".into());
            false
        }
    }

    pub fn view(&self) -> EngineView {
        let bal = self.balance_calc();
        let max_sum = bal.left_torque.abs().to_f64() + bal.right_torque.abs().to_f64();
        let diff_f = bal.diff.to_f64();
        let tilt = (diff_f / max_sum.max(1.0)).clamp(-1.0, 1.0) * 0.20;

        let console_idx = self.console_op_index();
        let console_slot = console_idx.map(|i| self.state.items[i].id.clone());
        let console_op_label = console_idx.map(|i| Self::item_label(&self.state.items[i].kind));

        let items: Vec<ItemView> = self
            .state
            .items
            .iter()
            .map(|it| match &it.kind {
                ItemKind::Weight { mass } => ItemView {
                    id: it.id.clone(),
                    kind: "weight".into(),
                    label: format!("{} kg", mass.decimal()),
                    loc: loc_key(it.loc),
                    mass: Some(mass.to_f64()),
                    actual: Some(mass.to_f64()),
                    symbol: None,
                    op_label: None,
                    gate_type: None,
                    bonus: None,
                    a: None,
                    b: None,
                    active: None,
                    index: None,
                },
                ItemKind::Variable { symbol, actual } => ItemView {
                    id: it.id.clone(),
                    kind: "variable".into(),
                    label: symbol.clone(),
                    loc: loc_key(it.loc),
                    mass: Some(actual.to_f64()),
                    actual: if self.state.revealed {
                        Some(actual.to_f64())
                    } else {
                        None
                    },
                    symbol: Some(symbol.clone()),
                    op_label: None,
                    gate_type: None,
                    bonus: None,
                    a: None,
                    b: None,
                    active: None,
                    index: None,
                },
                ItemKind::Gate {
                    gate_type,
                    bonus,
                    a,
                    b,
                } => ItemView {
                    id: it.id.clone(),
                    kind: "gate".into(),
                    label: format!("{} +{} kg", gate_type.label(), bonus.decimal()),
                    loc: loc_key(it.loc),
                    mass: None,
                    actual: None,
                    symbol: None,
                    op_label: None,
                    gate_type: Some(match gate_type {
                        GateType::And => "and".into(),
                        GateType::Not => "not".into(),
                    }),
                    bonus: Some(bonus.to_f64()),
                    a: Some(*a),
                    b: Some(*b),
                    active: Some(it.kind.gate_active()),
                    index: None,
                },
                ItemKind::Op { op } => ItemView {
                    id: it.id.clone(),
                    kind: "op".into(),
                    label: op.label(),
                    loc: loc_key(it.loc),
                    mass: None,
                    actual: None,
                    symbol: None,
                    op_label: Some(op.label()),
                    gate_type: None,
                    bonus: None,
                    a: None,
                    b: None,
                    active: None,
                    index: None,
                },
                ItemKind::WeighBlock { index, .. } => ItemView {
                    id: it.id.clone(),
                    kind: "weigh_block".into(),
                    label: block_letter(*index).to_string(),
                    loc: loc_key(it.loc),
                    mass: Some(1.0),
                    actual: None,
                    symbol: None,
                    op_label: None,
                    gate_type: None,
                    bonus: None,
                    a: None,
                    b: None,
                    active: None,
                    index: Some(*index),
                },
            })
            .collect();

        let gates: Vec<GateView> = self
            .state
            .items
            .iter()
            .filter_map(|it| match &it.kind {
                ItemKind::Gate {
                    gate_type,
                    bonus,
                    a,
                    b,
                } if it.loc != Location::Removed => Some(GateView {
                    id: it.id.clone(),
                    gate_type: match gate_type {
                        GateType::And => "and".into(),
                        GateType::Not => "not".into(),
                    },
                    a: *a,
                    b: *b,
                    bonus: bonus.to_f64(),
                    active: it.kind.gate_active(),
                    loc: loc_key(it.loc),
                }),
                _ => None,
            })
            .collect();

        let program = self.level.program.as_ref().map(|p| ProgramView {
            repeat: if self.level.is_sandbox {
                self.state.sandbox_repeat.unwrap_or(p.repeat)
            } else {
                p.repeat
            },
            add_mass: p.add_mass.to_f64(),
            text: p.text.clone(),
        });

        let weigh = self.state.weigh.as_ref().map(|w| WeighView {
            used: w.used,
            max: 2,
            last_result: w.last_result.as_ref().map(|r| match r {
                WeighResult::Left => "left".into(),
                WeighResult::Right => "right".into(),
                WeighResult::Equal => "equal".into(),
            }),
            left: w.left.clone(),
            right: w.right.clone(),
            guess: w.guess,
        });

        let mut revealed = BTreeMap::new();
        if self.state.revealed {
            for it in &self.state.items {
                if let ItemKind::Variable { symbol, actual } = &it.kind {
                    revealed.insert(symbol.clone(), actual.decimal());
                }
            }
        }

        let has_ops = self.state.items.iter().any(|it| it.kind.is_op());
        let has_gate = self.state.items.iter().any(|it| it.kind.is_gate());
        let has_program = self.level.program.is_some();
        let has_weigh = self.level.kind == LevelKind::FindHeavy;

        let level = LevelView {
            id: self.level.id.clone(),
            chapter: self.level.chapter.clone(),
            chapter_index: self.level.chapter_index,
            title: self.level.title.clone(),
            story: self.level.story.clone(),
            objective: self.level.objective.clone(),
            par: self.level.par,
            hints_total: self.level.hints.len(),
            hint_costs: HINT_COSTS.to_vec(),
            is_sandbox: self.level.is_sandbox,
            has_weigh,
            has_program,
            has_gate,
            has_ops,
        };

        let left_items: Vec<String> = self
            .state
            .items
            .iter()
            .filter(|it| it.loc == Location::Left && !self.is_held(&it.id))
            .map(|it| Self::item_label(&it.kind))
            .collect();
        let right_items: Vec<String> = self
            .state
            .items
            .iter()
            .filter(|it| it.loc == Location::Right && !self.is_held(&it.id))
            .map(|it| Self::item_label(&it.kind))
            .collect();

        let balance = BalanceView {
            left_mass: bal.left_mass.to_f64(),
            right_mass: bal.right_mass.to_f64(),
            left_arm: self.state.left_arm.to_f64(),
            right_arm: self.state.right_arm.to_f64(),
            left_torque: bal.left_torque.to_f64(),
            right_torque: bal.right_torque.to_f64(),
            diff: bal.diff.to_f64(),
            balanced: bal.balanced(),
            tilt,
            left_items,
            right_items,
        };

        let state = StateView {
            items,
            held: self.state.held.clone(),
            left_arm: self.state.left_arm.to_f64(),
            right_arm: self.state.right_arm.to_f64(),
            console_mode: console_mode_key(&self.state.console_mode).into(),
            console_mode_label: self.state.console_mode.label().into(),
            console_slot,
            console_op_label,
            gates,
            program,
            weigh,
            moves: self.state.moves,
            solved: self.state.solved,
            revealed,
            repeat: self.state.sandbox_repeat,
            log: self.state.log.clone(),
            is_sandbox: self.level.is_sandbox,
        };

        EngineView {
            level,
            state,
            balance,
            score: self.score(),
            stars: self.stars(),
            hint_penalty: self.hint_penalty(),
            hint_text: self.hint_text.clone(),
            message: self.message.clone(),
            error: self.error.clone(),
            is_solved: self.state.solved,
            can_undo: !self.history.is_empty(),
            can_redo: !self.future.is_empty(),
            hint_index: self.hints_used,
        }
    }
}

fn loc_key(loc: Location) -> String {
    match loc {
        Location::Home => "home",
        Location::Left => "left",
        Location::Right => "right",
        Location::Console => "console",
        Location::Held => "held",
        Location::Removed => "removed",
        Location::Weigh => "weigh",
    }
    .into()
}

fn console_mode_key(mode: &ConsoleMode) -> &'static str {
    match mode {
        ConsoleMode::Both => "both",
        ConsoleMode::Left => "left",
        ConsoleMode::Right => "right",
    }
}

pub fn block_letter(index: u32) -> char {
    (b'A' + (index as u8 % 26)) as char
}

#[cfg(test)]
mod tests {
    use super::*;

    fn eng(id: &str) -> Engine {
        Engine::from_id(id).unwrap_or_else(|| panic!("missing level {id}"))
    }

    fn act(e: &mut Engine, action: Action) {
        if let Err(err) = e.apply(action) {
            panic!("{} action failed: {err}", e.level.id);
        }
    }

    fn pick_place(e: &mut Engine, item: &str, side: Side) {
        act(e, Action::PickUp { item: item.into() });
        act(e, Action::PlacePan { side });
    }

    #[test]
    fn l01_solves_in_par() {
        let mut e = eng("L01");
        pick_place(&mut e, "w5", Side::Right);
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 1);
        assert_eq!(e.score(), 1000);
        assert_eq!(e.stars(), 3);
    }

    fn put_op(e: &mut Engine, item: &str) {
        act(e, Action::PickUp { item: item.into() });
        act(e, Action::InsertConsole);
        act(e, Action::PullConsole);
    }

    #[test]
    fn algebra_levels_solve() {
        let mut e = eng("L02");
        assert!(!e.state.solved);
        put_op(&mut e, "op_sub2");
        assert!(e.state.solved, "L02 should solve");
        assert_eq!(e.state.moves, 1);
        assert_eq!(e.view().balance.left_mass, 3.0);
        assert_eq!(e.view().balance.right_mass, 3.0);

        let mut e = eng("L03");
        put_op(&mut e, "op_div2");
        assert!(e.state.solved, "L03 should solve");
        assert_eq!(e.state.moves, 1);

        let mut e = eng("L04");
        put_op(&mut e, "op_sub1");
        assert!(!e.state.solved);
        // remove the used op block before inserting the next one
        act(&mut e, Action::PickUp { item: "op_sub1".into() });
        act(&mut e, Action::ReturnHome);
        put_op(&mut e, "op_div2");
        assert!(e.state.solved, "L04 should solve");
        assert_eq!(e.state.moves, 2);
    }

    #[test]
    fn l04_wrong_order_gets_stuck() {
        let mut e = eng("L04");
        act(&mut e, Action::PickUp { item: "op_div2".into() });
        act(&mut e, Action::InsertConsole);
        act(&mut e, Action::PullConsole);
        // ÷2 first is mathematically legal: x + 0.5 = 3.5, but x is not isolated.
        assert!(!e.state.solved);
        assert_eq!(e.view().balance.left_mass, 3.5);
        act(&mut e, Action::PickUp { item: "op_div2".into() });
        act(&mut e, Action::ReturnHome);
        act(&mut e, Action::PickUp { item: "op_sub1".into() });
        act(&mut e, Action::InsertConsole);
        // The left side only has 0.5 kg of known weights, so −1 kg cannot be applied.
        assert!(e.apply(Action::PullConsole).is_err());
        assert!(!e.state.solved);
    }

    #[test]
    fn physics_levels_solve() {
        let mut e = eng("L05");
        act(&mut e, Action::AdjustArm { side: Side::Right, delta: 1 });
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 1);

        let mut e = eng("L06");
        act(&mut e, Action::AdjustArm { side: Side::Right, delta: -1 });
        assert!(!e.state.solved);
        act(&mut e, Action::AdjustArm { side: Side::Right, delta: -1 });
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 2);

        let mut e = eng("L07");
        pick_place(&mut e, "w2", Side::Right);
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 1);

        let mut e = eng("L08");
        pick_place(&mut e, "w2", Side::Left);
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 1);
    }

    #[test]
    fn computer_levels_solve() {
        let mut e = eng("L09");
        act(&mut e, Action::ToggleGate { gate: "gate_and".into(), input: "a".into() });
        assert!(!e.state.solved);
        act(&mut e, Action::ToggleGate { gate: "gate_and".into(), input: "b".into() });
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 2);

        let mut e = eng("L10");
        for w in ["b8", "b4", "b1"] {
            pick_place(&mut e, w, Side::Right);
        }
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 3);

        let mut e = eng("L11");
        act(&mut e, Action::RunProgram);
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 1);

        let mut e = eng("L12");
        act(&mut e, Action::Weigh { left: vec![0, 1, 2], right: vec![3, 4, 5] });
        assert_eq!(e.state.weigh.as_ref().unwrap().last_result, Some(WeighResult::Right));
        act(&mut e, Action::Weigh { left: vec![3], right: vec![4] });
        assert_eq!(e.state.weigh.as_ref().unwrap().last_result, Some(WeighResult::Equal));
        act(&mut e, Action::Guess { index: 5 });
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 3);
        assert!(e.apply(Action::Weigh { left: vec![0], right: vec![1] }).is_err());
    }

    #[test]
    fn fusion_levels_solve() {
        let mut e = eng("L13");
        pick_place(&mut e, "w2", Side::Right);
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 1);

        let mut e = eng("L14");
        act(&mut e, Action::RunProgram);
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 1);

        let mut e = eng("L15");
        act(&mut e, Action::ToggleGate { gate: "gate_and".into(), input: "a".into() });
        act(&mut e, Action::ToggleGate { gate: "gate_and".into(), input: "b".into() });
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 2);
        assert_eq!(e.view().balance.left_torque, 8.0);

        let mut e = eng("L16");
        act(&mut e, Action::AdjustArm { side: Side::Right, delta: -1 });
        act(&mut e, Action::AdjustArm { side: Side::Right, delta: -1 });
        act(&mut e, Action::ToggleGate { gate: "gate_and".into(), input: "a".into() });
        assert!(!e.state.solved);
        act(&mut e, Action::ToggleGate { gate: "gate_and".into(), input: "b".into() });
        assert!(e.state.solved);
        assert_eq!(e.state.moves, 4);
        assert_eq!(e.view().state.revealed.get("x").map(String::as_str), Some("2.5"));
    }

    #[test]
    fn one_sided_operation_unbalances() {
        let mut e = eng("L03");
        act(&mut e, Action::CycleConsoleMode);
        act(&mut e, Action::PickUp { item: "op_div2".into() });
        act(&mut e, Action::InsertConsole);
        act(&mut e, Action::PullConsole);
        assert!(!e.state.solved);
        assert!(e.view().balance.diff != 0.0);
    }

    #[test]
    fn hint_penalties_and_reset() {
        let mut e = eng("L04");
        e.use_hint().unwrap();
        assert_eq!(e.hint_penalty(), 30);
        e.use_hint().unwrap();
        assert_eq!(e.hint_penalty(), 100);
        e.use_hint().unwrap();
        assert_eq!(e.hint_penalty(), 250);
        assert!(e.use_hint().is_err());
        e.reset();
        assert_eq!(e.hints_used, 0);
        assert_eq!(e.score(), 1000);
    }

    #[test]
    fn undo_redo_restore_state() {
        let mut e = eng("L01");
        pick_place(&mut e, "w5", Side::Right);
        assert!(e.state.solved);
        assert!(e.undo());
        assert!(!e.state.solved);
        assert_eq!(e.view().balance.right_mass, 0.0);
        assert!(e.redo());
        assert!(e.state.solved);
    }

    #[test]
    fn sandbox_program_and_repeat() {
        let mut e = eng("sandbox");
        assert!(!e.state.solved);
        // 5kg left vs 2kg right
        pick_place(&mut e, "sw5", Side::Left);
        pick_place(&mut e, "sw2", Side::Right);
        act(&mut e, Action::SetRepeat { repeat: 3 });
        act(&mut e, Action::RunProgram);
        let view = e.view();
        assert_eq!(view.balance.left_torque, 5.0);
        assert_eq!(view.balance.right_torque, 5.0);
        assert!(view.balance.balanced);
        assert!(!e.state.solved, "sandbox never locks as solved");
    }
}