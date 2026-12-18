use wasm_bindgen::prelude::*;
use vb_core::{levels, Action, Engine};

/// Browser-side handle around the Rust rule engine. All mutations happen here,
/// so the TypeScript layer never duplicates game rules.
#[wasm_bindgen]
pub struct Game {
    engine: Engine,
}

#[wasm_bindgen]
impl Game {
    #[wasm_bindgen(constructor)]
    pub fn new(level_id: &str) -> Result<Game, JsValue> {
        Engine::from_id(level_id)
            .map(|engine| Game { engine })
            .ok_or_else(|| JsValue::from_str(&format!("未知关卡 ID: {level_id}")))
    }

    pub fn view_json(&self) -> String {
        serde_json::to_string(&self.engine.view()).unwrap_or_else(|e| format!("{{\"error\":\"{e}\"}}"))
    }

    pub fn action_json(&mut self, action_json: &str) -> String {
        match serde_json::from_str::<Action>(action_json) {
            Ok(action) => {
                let _ = self.engine.apply(action);
            }
            Err(e) => {
                self.engine.error = Some(format!("无法解析动作: {e}"));
            }
        }
        self.view_json()
    }

    pub fn use_hint_json(&mut self) -> String {
        let _ = self.engine.use_hint();
        self.view_json()
    }

    pub fn reset_json(&mut self) -> String {
        self.engine.reset();
        self.view_json()
    }

    pub fn undo_json(&mut self) -> String {
        self.engine.undo();
        self.view_json()
    }

    pub fn redo_json(&mut self) -> String {
        self.engine.redo();
        self.view_json()
    }
}

#[wasm_bindgen]
pub fn all_levels_json() -> String {
    serde_json::to_string(&levels::summaries()).unwrap_or_else(|_| "[]".into())
}

#[wasm_bindgen]
pub fn validate_levels_json() -> String {
    let problems = levels::validate_levels(&levels::all_levels());
    serde_json::to_string(&problems).unwrap_or_else(|_| "[\"validation serialization failed\"]".into())
}