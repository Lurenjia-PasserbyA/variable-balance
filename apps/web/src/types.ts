export type Side = 'left' | 'right';

export interface LevelSummary {
  id: string;
  chapter: string;
  chapterIndex: number;
  index: number;
  title: string;
  story: string;
  objective: string;
  par: number;
  isSandbox: boolean;
  hasVariable: boolean;
  hasProgram: boolean;
  hasGate: boolean;
}

export interface LevelView {
  id: string;
  chapter: string;
  chapterIndex: number;
  title: string;
  story: string;
  objective: string;
  par: number;
  hintsTotal: number;
  hintCosts: number[];
  isSandbox: boolean;
  hasWeigh: boolean;
  hasProgram: boolean;
  hasGate: boolean;
  hasOps: boolean;
}

export interface ItemView {
  id: string;
  kind: 'weight' | 'variable' | 'gate' | 'op' | 'weigh_block';
  label: string;
  loc: 'home' | 'left' | 'right' | 'console' | 'held' | 'removed' | 'weigh';
  mass?: number | null;
  actual?: number | null;
  symbol?: string | null;
  opLabel?: string | null;
  gateType?: 'and' | 'not' | null;
  bonus?: number | null;
  a?: boolean | null;
  b?: boolean | null;
  active?: boolean | null;
  index?: number | null;
}

export interface GateView {
  id: string;
  gateType: 'and' | 'not';
  a: boolean;
  b: boolean;
  bonus: number;
  active: boolean;
  loc: string;
}

export interface ProgramView {
  repeat: number;
  addMass: number;
  text: string;
}

export interface WeighView {
  used: number;
  max: number;
  lastResult: 'left' | 'right' | 'equal' | null;
  left: number[];
  right: number[];
  guess: number | null;
}

export interface StateView {
  items: ItemView[];
  held: string | null;
  leftArm: number;
  rightArm: number;
  consoleMode: 'both' | 'left' | 'right';
  consoleModeLabel: string;
  consoleSlot: string | null;
  consoleOpLabel: string | null;
  gates: GateView[];
  program: ProgramView | null;
  weigh: WeighView | null;
  moves: number;
  solved: boolean;
  revealed: Record<string, string>;
  repeat: number | null;
  log: string[];
  isSandbox: boolean;
}

export interface BalanceView {
  leftMass: number;
  rightMass: number;
  leftArm: number;
  rightArm: number;
  leftTorque: number;
  rightTorque: number;
  diff: number;
  balanced: boolean;
  tilt: number;
  leftItems: string[];
  rightItems: string[];
}

export interface EngineView {
  level: LevelView;
  state: StateView;
  balance: BalanceView;
  score: number;
  stars: number;
  hintPenalty: number;
  hintText: string | null;
  message: string | null;
  error: string | null;
  isSolved: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hintIndex: number;
}

export type GameAction =
  | { type: 'pick_up'; item: string }
  | { type: 'place_pan'; side: Side }
  | { type: 'return_home' }
  | { type: 'insert_console' }
  | { type: 'pull_console' }
  | { type: 'cycle_console_mode' }
  | { type: 'toggle_gate'; gate: string; input: 'a' | 'b' }
  | { type: 'adjust_arm'; side: Side; delta: number }
  | { type: 'run_program' }
  | { type: 'weigh'; left: number[]; right: number[] }
  | { type: 'guess'; index: number }
  | { type: 'set_repeat'; repeat: number };

export interface Settings {
  sensitivity: number;
  fov: number;
  invertY: boolean;
  reduceMotion: boolean;
  lowGraphics: boolean;
  auxiliary: boolean;
}

export interface BestRecord {
  levelId: string;
  score: number;
  stars: number;
  moves: number;
  timeMs: number;
  completedAt: string;
}

export interface SandboxDesign {
  id: string;
  name: string;
  code: string;
  updatedAt: string;
}

export interface SaveData {
  version: 1;
  records: Record<string, BestRecord>;
  settings: Settings;
  designs: SandboxDesign[];
}

export interface SandboxChallenge {
  v: 1;
  actions: GameAction[];
}

export const DEFAULT_SETTINGS: Settings = {
  sensitivity: 1,
  fov: 72,
  invertY: false,
  reduceMotion: false,
  lowGraphics: false,
  auxiliary: false,
};