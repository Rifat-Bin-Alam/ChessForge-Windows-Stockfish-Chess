use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnginePvLine {
    pub multipv: u32,
    pub depth: u32,
    pub seldepth: u32,
    pub score_cp: Option<i32>,
    pub score_mate: Option<i32>,
    pub nodes: u64,
    pub nps: u64,
    pub time_ms: u64,
    pub pv_uci: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    pub ready: bool,
    pub thinking: bool,
    pub engine_name: String,
    pub threads: u32,
    pub hash_mb: u32,
    pub strength_mode: String,
    pub elo: u32,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineMoveResponse {
    pub best_move: String,
    pub ponder: Option<String>,
    pub score_cp: Option<i32>,
    pub score_mate: Option<i32>,
    pub depth: u32,
    #[serde(default)]
    pub seldepth: u32,
    pub nodes: u64,
    pub nps: u64,
    pub time_ms: u64,
    pub pv: Vec<String>,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineAnalysisResponse {
    pub fen: String,
    pub best_move: String,
    pub lines: Vec<EnginePvLine>,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedGameRecord {
    pub id: String,
    pub mode: String,
    pub pgn: String,
    pub initial_fen: String,
    pub final_fen: String,
    pub result: String,
    pub result_reason: String,
    pub is_finished: bool,
    pub duration_ms: i64,
    pub time_control_label: String,
    pub time_control_json: String,
    pub engine_elo: Option<i32>,
    pub engine_mode: String,
    pub player_color: String,
    pub white_name: String,
    pub black_name: String,
    pub move_count: i32,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveGamePayload {
    pub id: String,
    pub mode: String,
    pub pgn: String,
    pub initial_fen: String,
    pub final_fen: String,
    pub result: String,
    pub result_reason: String,
    pub is_finished: bool,
    pub duration_ms: i64,
    pub time_control_label: String,
    pub time_control_json: String,
    pub engine_elo: Option<i32>,
    pub engine_mode: String,
    pub player_color: String,
    pub white_name: String,
    pub black_name: String,
    pub move_count: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EloStatsRow {
    pub bucket: String,
    pub games: i64,
    pub wins: i64,
    pub losses: i64,
    pub draws: i64,
    pub win_rate: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeControlStatsRow {
    pub label: String,
    pub games: i64,
    pub wins: i64,
    pub losses: i64,
    pub draws: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatisticsOverview {
    pub total_games: i64,
    pub finished_games: i64,
    pub wins: i64,
    pub losses: i64,
    pub draws: i64,
    pub win_rate: f64,
    pub best_win_streak: i64,
    pub current_win_streak: i64,
    pub longest_game_moves: i64,
    pub longest_game_duration_ms: i64,
    pub average_duration_ms: i64,
    pub checkmates_delivered: i64,
    pub checkmates_suffered: i64,
    pub by_elo: Vec<EloStatsRow>,
    pub by_time_control: Vec<TimeControlStatsRow>,
    pub recent_games: Vec<SavedGameRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub app_theme: String,
    pub board_theme: String,
    pub piece_style: String,
    pub show_coordinates: bool,
    pub animate_pieces: bool,
    pub board_scale: u32,
    pub default_orientation: String,
    pub default_color: String,
    pub default_engine_mode: String,
    pub default_engine_elo: u32,
    pub default_time_control_id: String,
    pub allow_hints: bool,
    pub allow_takebacks: bool,
    pub sound_enabled: bool,
    pub sound_volume: u32,
    pub engine_threads: u32,
    pub engine_hash_mb: u32,
    pub show_engine_info: bool,
    pub show_eval_bar: bool,
    #[serde(default)]
    pub hardware_tuned: bool,
}

pub fn recommended_threads_for_cpus(logical_cpus: u32) -> u32 {
    let cpus = logical_cpus.max(1);
    if cpus <= 2 {
        cpus
    } else if cpus <= 4 {
        cpus - 1
    } else if cpus <= 8 {
        cpus - 2
    } else if cpus <= 16 {
        ((cpus * 2) / 3).clamp(6, 10)
    } else {
        (cpus / 2).clamp(8, 16)
    }
}

pub fn recommended_hash_mb_for_ram(total_memory_mb: u64) -> u32 {
    if total_memory_mb < 4096 {
        64
    } else if total_memory_mb < 8192 {
        128
    } else if total_memory_mb < 12288 {
        256
    } else if total_memory_mb < 24576 {
        512
    } else {
        1024
    }
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            app_theme: "dark".to_string(),
            board_theme: "slate".to_string(),
            piece_style: "classic".to_string(),
            show_coordinates: true,
            animate_pieces: true,
            board_scale: 100,
            default_orientation: "auto".to_string(),
            default_color: "white".to_string(),
            default_engine_mode: "elo".to_string(),
            default_engine_elo: 1200,
            default_time_control_id: "10+0".to_string(),
            allow_hints: true,
            allow_takebacks: true,
            sound_enabled: true,
            sound_volume: 75,
            engine_threads: 4,
            engine_hash_mb: 256,
            show_engine_info: true,
            show_eval_bar: true,
            hardware_tuned: false,
        }
    }
}

impl AppSettings {
    pub fn recommended_for_hardware(logical_cpus: u32, total_memory_mb: u64) -> Self {
        Self {
            engine_threads: recommended_threads_for_cpus(logical_cpus)
                .clamp(1, logical_cpus.max(1)),
            engine_hash_mb: recommended_hash_mb_for_ram(total_memory_mb).clamp(16, 2048),
            hardware_tuned: true,
            ..Self::default()
        }
    }

    pub fn validated(mut self, max_threads: u32) -> Self {
        if self.app_theme != "dark" && self.app_theme != "light" {
            self.app_theme = "dark".to_string();
        }
        let valid_boards = [
            "classic_wood",
            "tournament",
            "slate",
            "emerald",
            "midnight",
            "minimal",
        ];
        if !valid_boards.contains(&self.board_theme.as_str()) {
            self.board_theme = "slate".to_string();
        }
        let valid_pieces = ["classic", "modern", "minimal"];
        if !valid_pieces.contains(&self.piece_style.as_str()) {
            self.piece_style = "classic".to_string();
        }
        self.board_scale = self.board_scale.clamp(75, 115);
        if !["auto", "white", "black"].contains(&self.default_orientation.as_str()) {
            self.default_orientation = "auto".to_string();
        }
        if !["white", "black", "random"].contains(&self.default_color.as_str()) {
            self.default_color = "white".to_string();
        }
        if self.default_engine_mode != "elo" && self.default_engine_mode != "max" {
            self.default_engine_mode = "elo".to_string();
        }
        self.default_engine_elo = self.default_engine_elo.clamp(100, 3190);
        self.sound_volume = self.sound_volume.clamp(0, 100);
        self.engine_threads = self.engine_threads.clamp(1, max_threads.max(1));
        self.engine_hash_mb = self.engine_hash_mb.clamp(16, 2048);
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemCapabilities {
    pub logical_cpus: u32,
    pub total_memory_mb: u64,
    #[serde(default)]
    pub recommended_threads: u32,
    #[serde(default)]
    pub recommended_hash_mb: u32,
    pub stockfish_available: bool,
    pub stockfish_path: Option<String>,
    pub database_path: String,
    pub app_version: String,
}
