use crate::models::{
    AppSettings, EloStatsRow, SaveGamePayload, SavedGameRecord, StatisticsOverview,
    TimeControlStatsRow,
};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub struct DatabaseManager {
    db_path: PathBuf,
    conn: Mutex<Connection>,
}

impl DatabaseManager {
    pub fn open(db_path: PathBuf) -> Result<Self, String> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create database directory: {e}"))?;
        }

        let conn = Connection::open(&db_path)
            .map_err(|e| format!("Failed to open SQLite database at {}: {e}", db_path.display()))?;

        Self::init_schema(&conn)?;

        Ok(Self {
            db_path,
            conn: Mutex::new(conn),
        })
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    fn init_schema(conn: &Connection) -> Result<(), String> {
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS games (
                id TEXT PRIMARY KEY,
                mode TEXT NOT NULL,
                pgn TEXT NOT NULL,
                initial_fen TEXT NOT NULL,
                final_fen TEXT NOT NULL,
                result TEXT NOT NULL,
                result_reason TEXT NOT NULL,
                is_finished INTEGER NOT NULL DEFAULT 0,
                duration_ms INTEGER NOT NULL DEFAULT 0,
                time_control_label TEXT NOT NULL,
                time_control_json TEXT NOT NULL,
                engine_elo INTEGER,
                engine_mode TEXT NOT NULL,
                player_color TEXT NOT NULL,
                white_name TEXT NOT NULL,
                black_name TEXT NOT NULL,
                move_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_games_created_at ON games(created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_games_mode ON games(mode);
            CREATE INDEX IF NOT EXISTS idx_games_finished ON games(is_finished);

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            ",
        )
        .map_err(|e| format!("Failed to initialize SQLite schema: {e}"))?;
        Ok(())
    }

    pub fn save_game(&self, payload: SaveGamePayload) -> Result<SavedGameRecord, String> {
        let now = Utc::now().to_rfc3339();
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;

        let existing_created: Option<String> = conn
            .query_row(
                "SELECT created_at FROM games WHERE id = ?1",
                params![payload.id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed checking existing game: {e}"))?;

        let created_at = existing_created.unwrap_or_else(|| now.clone());

        conn.execute(
            "
            INSERT INTO games (
                id, mode, pgn, initial_fen, final_fen, result, result_reason,
                is_finished, duration_ms, time_control_label, time_control_json,
                engine_elo, engine_mode, player_color, white_name, black_name,
                move_count, created_at, updated_at
            ) VALUES (
                ?1, ?2, ?3, ?4, ?5, ?6, ?7,
                ?8, ?9, ?10, ?11,
                ?12, ?13, ?14, ?15, ?16,
                ?17, ?18, ?19
            )
            ON CONFLICT(id) DO UPDATE SET
                mode = excluded.mode,
                pgn = excluded.pgn,
                initial_fen = excluded.initial_fen,
                final_fen = excluded.final_fen,
                result = excluded.result,
                result_reason = excluded.result_reason,
                is_finished = excluded.is_finished,
                duration_ms = excluded.duration_ms,
                time_control_label = excluded.time_control_label,
                time_control_json = excluded.time_control_json,
                engine_elo = excluded.engine_elo,
                engine_mode = excluded.engine_mode,
                player_color = excluded.player_color,
                white_name = excluded.white_name,
                black_name = excluded.black_name,
                move_count = excluded.move_count,
                updated_at = excluded.updated_at
            ",
            params![
                payload.id,
                payload.mode,
                payload.pgn,
                payload.initial_fen,
                payload.final_fen,
                payload.result,
                payload.result_reason,
                if payload.is_finished { 1 } else { 0 },
                payload.duration_ms,
                payload.time_control_label,
                payload.time_control_json,
                payload.engine_elo,
                payload.engine_mode,
                payload.player_color,
                payload.white_name,
                payload.black_name,
                payload.move_count,
                created_at,
                now
            ],
        )
        .map_err(|e| format!("Failed saving game record: {e}"))?;

        Ok(SavedGameRecord {
            id: payload.id,
            mode: payload.mode,
            pgn: payload.pgn,
            initial_fen: payload.initial_fen,
            final_fen: payload.final_fen,
            result: payload.result,
            result_reason: payload.result_reason,
            is_finished: payload.is_finished,
            duration_ms: payload.duration_ms,
            time_control_label: payload.time_control_label,
            time_control_json: payload.time_control_json,
            engine_elo: payload.engine_elo,
            engine_mode: payload.engine_mode,
            player_color: payload.player_color,
            white_name: payload.white_name,
            black_name: payload.black_name,
            move_count: payload.move_count,
            created_at,
            updated_at: now,
        })
    }

    pub fn list_games(&self, limit: Option<u32>) -> Result<Vec<SavedGameRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        let lim = limit.unwrap_or(500).clamp(1, 2000) as i64;
        let mut stmt = conn
            .prepare(
                "SELECT id, mode, pgn, initial_fen, final_fen, result, result_reason,
                        is_finished, duration_ms, time_control_label, time_control_json,
                        engine_elo, engine_mode, player_color, white_name, black_name,
                        move_count, created_at, updated_at
                 FROM games
                 ORDER BY updated_at DESC
                 LIMIT ?1",
            )
            .map_err(|e| format!("Failed preparing games query: {e}"))?;

        let rows = stmt
            .query_map(params![lim], Self::map_game_row)
            .map_err(|e| format!("Failed querying games: {e}"))?;

        let mut games = Vec::new();
        for row in rows {
            games.push(row.map_err(|e| format!("Failed reading game row: {e}"))?);
        }
        Ok(games)
    }

    pub fn get_game(&self, id: &str) -> Result<Option<SavedGameRecord>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        conn.query_row(
            "SELECT id, mode, pgn, initial_fen, final_fen, result, result_reason,
                    is_finished, duration_ms, time_control_label, time_control_json,
                    engine_elo, engine_mode, player_color, white_name, black_name,
                    move_count, created_at, updated_at
             FROM games WHERE id = ?1",
            params![id],
            Self::map_game_row,
        )
        .optional()
        .map_err(|e| format!("Failed reading game {id}: {e}"))
    }

    pub fn delete_game(&self, id: &str) -> Result<bool, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        let affected = conn
            .execute("DELETE FROM games WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed deleting game {id}: {e}"))?;
        Ok(affected > 0)
    }

    fn map_game_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<SavedGameRecord> {
        let is_fin: i64 = row.get(7)?;
        Ok(SavedGameRecord {
            id: row.get(0)?,
            mode: row.get(1)?,
            pgn: row.get(2)?,
            initial_fen: row.get(3)?,
            final_fen: row.get(4)?,
            result: row.get(5)?,
            result_reason: row.get(6)?,
            is_finished: is_fin != 0,
            duration_ms: row.get(8)?,
            time_control_label: row.get(9)?,
            time_control_json: row.get(10)?,
            engine_elo: row.get(11)?,
            engine_mode: row.get(12)?,
            player_color: row.get(13)?,
            white_name: row.get(14)?,
            black_name: row.get(15)?,
            move_count: row.get(16)?,
            created_at: row.get(17)?,
            updated_at: row.get(18)?,
        })
    }

    pub fn get_statistics(&self) -> Result<StatisticsOverview, String> {
        let games = self.list_games(Some(2000))?;
        let total_games = games.len() as i64;
        let finished: Vec<&SavedGameRecord> = games.iter().filter(|g| g.is_finished).collect();
        let finished_games = finished.len() as i64;

        let mut wins: i64 = 0;
        let mut losses: i64 = 0;
        let mut draws: i64 = 0;
        let mut total_duration_ms: i64 = 0;
        let mut longest_game_moves: i64 = 0;
        let mut longest_game_duration_ms: i64 = 0;
        let mut checkmates_delivered: i64 = 0;
        let mut checkmates_suffered: i64 = 0;

        let mut elo_map: BTreeMap<String, (i64, i64, i64, i64)> = BTreeMap::new();
        let mut tc_map: BTreeMap<String, (i64, i64, i64, i64)> = BTreeMap::new();

        // Compute streaks chronologically (oldest -> newest)
        let mut chrono_games = finished.clone();
        chrono_games.sort_by(|a, b| a.created_at.cmp(&b.created_at));

        let mut best_win_streak: i64 = 0;
        let mut running_streak: i64 = 0;

        for g in &chrono_games {
            total_duration_ms += g.duration_ms;
            if (g.move_count as i64) > longest_game_moves {
                longest_game_moves = g.move_count as i64;
            }
            if g.duration_ms > longest_game_duration_ms {
                longest_game_duration_ms = g.duration_ms;
            }

            let outcome = classify_player_outcome(g);
            match outcome {
                PlayerOutcome::Win => {
                    wins += 1;
                    running_streak += 1;
                    if running_streak > best_win_streak {
                        best_win_streak = running_streak;
                    }
                    if g.result_reason == "checkmate" {
                        checkmates_delivered += 1;
                    }
                }
                PlayerOutcome::Loss => {
                    losses += 1;
                    running_streak = 0;
                    if g.result_reason == "checkmate" {
                        checkmates_suffered += 1;
                    }
                }
                PlayerOutcome::Draw => {
                    draws += 1;
                    running_streak = 0;
                }
                PlayerOutcome::Unclassified => {}
            }

            if g.engine_mode != "none" {
                let bucket = if g.engine_mode == "max" {
                    "Maximum".to_string()
                } else if let Some(elo) = g.engine_elo {
                    format!("{elo} Elo")
                } else {
                    "Custom Elo".to_string()
                };
                let entry = elo_map.entry(bucket).or_insert((0, 0, 0, 0));
                entry.0 += 1;
                match outcome {
                    PlayerOutcome::Win => entry.1 += 1,
                    PlayerOutcome::Loss => entry.2 += 1,
                    PlayerOutcome::Draw => entry.3 += 1,
                    PlayerOutcome::Unclassified => {}
                }
            }

            let tc_entry = tc_map
                .entry(g.time_control_label.clone())
                .or_insert((0, 0, 0, 0));
            tc_entry.0 += 1;
            match outcome {
                PlayerOutcome::Win => tc_entry.1 += 1,
                PlayerOutcome::Loss => tc_entry.2 += 1,
                PlayerOutcome::Draw => tc_entry.3 += 1,
                PlayerOutcome::Unclassified => {}
            }
        }

        let decisive_or_draw = wins + losses + draws;
        let win_rate = if decisive_or_draw > 0 {
            ((wins as f64) / (decisive_or_draw as f64)) * 100.0
        } else {
            0.0
        };
        let average_duration_ms = if finished_games > 0 {
            total_duration_ms / finished_games
        } else {
            0
        };

        let by_elo = elo_map
            .into_iter()
            .map(|(bucket, (g, w, l, d))| {
                let denom = w + l + d;
                EloStatsRow {
                    bucket,
                    games: g,
                    wins: w,
                    losses: l,
                    draws: d,
                    win_rate: if denom > 0 {
                        (w as f64 / denom as f64) * 100.0
                    } else {
                        0.0
                    },
                }
            })
            .collect();

        let by_time_control = tc_map
            .into_iter()
            .map(|(label, (g, w, l, d))| TimeControlStatsRow {
                label,
                games: g,
                wins: w,
                losses: l,
                draws: d,
            })
            .collect();

        let recent_games = games.into_iter().take(10).collect();

        Ok(StatisticsOverview {
            total_games,
            finished_games,
            wins,
            losses,
            draws,
            win_rate,
            best_win_streak,
            current_win_streak: running_streak,
            longest_game_moves,
            longest_game_duration_ms,
            average_duration_ms,
            checkmates_delivered,
            checkmates_suffered,
            by_elo,
            by_time_control,
            recent_games,
        })
    }

    pub fn get_settings(&self, max_threads: u32) -> Result<AppSettings, String> {
        self.get_settings_for_hardware(max_threads, 8192)
    }

    pub fn get_settings_for_hardware(
        &self,
        max_threads: u32,
        total_memory_mb: u64,
    ) -> Result<AppSettings, String> {
        let raw: Option<String> = {
            let conn = self
                .conn
                .lock()
                .map_err(|_| "Database lock poisoned".to_string())?;
            conn.query_row(
                "SELECT value_json FROM settings WHERE key = 'app_settings'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed loading settings: {e}"))?
        };

        if let Some(json) = raw {
            match serde_json::from_str::<AppSettings>(&json) {
                Ok(mut s) => {
                    // One-time upgrade of legacy v1.0.0 hardcoded (2T / 128M) defaults
                    if !s.hardware_tuned && s.engine_threads == 2 && s.engine_hash_mb == 128 {
                        let rec =
                            AppSettings::recommended_for_hardware(max_threads, total_memory_mb);
                        s.engine_threads = rec.engine_threads;
                        s.engine_hash_mb = rec.engine_hash_mb;
                        s.hardware_tuned = true;
                        let _ = self.save_settings(s.clone(), max_threads);
                    }
                    Ok(s.validated(max_threads))
                }
                Err(_) => Ok(AppSettings::recommended_for_hardware(
                    max_threads,
                    total_memory_mb,
                )
                .validated(max_threads)),
            }
        } else {
            Ok(
                AppSettings::recommended_for_hardware(max_threads, total_memory_mb)
                    .validated(max_threads),
            )
        }
    }

    pub fn save_settings(
        &self,
        mut settings: AppSettings,
        max_threads: u32,
    ) -> Result<AppSettings, String> {
        settings.hardware_tuned = true;
        let validated = settings.validated(max_threads);
        let json = serde_json::to_string(&validated)
            .map_err(|e| format!("Failed serializing settings: {e}"))?;
        let now = Utc::now().to_rfc3339();
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;

        conn.execute(
            "INSERT INTO settings (key, value_json, updated_at)
             VALUES ('app_settings', ?1, ?2)
             ON CONFLICT(key) DO UPDATE SET
                value_json = excluded.value_json,
                updated_at = excluded.updated_at",
            params![json, now],
        )
        .map_err(|e| format!("Failed persisting settings: {e}"))?;

        Ok(validated)
    }
}

enum PlayerOutcome {
    Win,
    Loss,
    Draw,
    Unclassified,
}

fn classify_player_outcome(game: &SavedGameRecord) -> PlayerOutcome {
    if game.result == "1/2-1/2" {
        return PlayerOutcome::Draw;
    }
    if game.result == "*" {
        return PlayerOutcome::Unclassified;
    }
    match game.player_color.as_str() {
        "white" => {
            if game.result == "1-0" {
                PlayerOutcome::Win
            } else {
                PlayerOutcome::Loss
            }
        }
        "black" => {
            if game.result == "0-1" {
                PlayerOutcome::Win
            } else {
                PlayerOutcome::Loss
            }
        }
        // Local 2-player / free practice games: attribute White outcome or keep unclassified for streak fairness?
        // Actually attributing White's outcome to stats only for vs-engine or counting local games cleanly:
        // Let's count 1-0 as Win only when player_color is white/black; for "both", treat as draw/unclassified in player W/L!
        _ => PlayerOutcome::Unclassified,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sqlite_crud_and_statistics_work_with_real_games() {
        let temp_path = std::env::temp_dir().join(format!(
            "chessforge_test_{}.db",
            Utc::now().timestamp_nanos_opt().unwrap_or(1)
        ));
        let db = DatabaseManager::open(temp_path.clone()).unwrap();

        let g1 = SaveGamePayload {
            id: "g1".into(),
            mode: "vs_computer".into(),
            pgn: "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0".into(),
            initial_fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1".into(),
            final_fen: "r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4".into(),
            result: "1-0".into(),
            result_reason: "checkmate".into(),
            is_finished: true,
            duration_ms: 42_000,
            time_control_label: "10 min".into(),
            time_control_json: "{}".into(),
            engine_elo: Some(800),
            engine_mode: "elo".into(),
            player_color: "white".into(),
            white_name: "Player".into(),
            black_name: "Stockfish (800)".into(),
            move_count: 7,
        };
        db.save_game(g1).unwrap();

        let stats = db.get_statistics().unwrap();
        assert_eq!(stats.total_games, 1);
        assert_eq!(stats.wins, 1);
        assert_eq!(stats.checkmates_delivered, 1);
        assert_eq!(stats.best_win_streak, 1);

        let loaded = db.list_games(None).unwrap();
        assert_eq!(loaded.len(), 1);
        assert!(db.delete_game("g1").unwrap());
        assert_eq!(db.list_games(None).unwrap().len(), 0);

        let _ = std::fs::remove_file(temp_path);
    }
}
