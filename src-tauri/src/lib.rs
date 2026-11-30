pub mod db;
pub mod models;
pub mod stockfish;

use db::DatabaseManager;
use models::{
    recommended_hash_mb_for_ram, recommended_threads_for_cpus, AppSettings,
    EngineAnalysisResponse, EngineMoveResponse, EngineStatus, SaveGamePayload, SavedGameRecord,
    StatisticsOverview, SystemCapabilities,
};
use std::path::PathBuf;
use std::sync::Arc;
use stockfish::{resolve_stockfish_path, SearchClockOptions, StockfishManager};
use tauri::{Manager, RunEvent, State};

pub struct AppState {
    pub engine: Arc<StockfishManager>,
    pub db: Arc<DatabaseManager>,
    pub stockfish_path: Option<PathBuf>,
    pub logical_cpus: u32,
    pub total_memory_mb: u64,
}

#[cfg(windows)]
fn query_total_memory_mb() -> u64 {
    #[repr(C)]
    struct MemoryStatusEx {
        dw_length: u32,
        dw_memory_load: u32,
        ull_total_phys: u64,
        ull_avail_phys: u64,
        ull_total_page_file: u64,
        ull_avail_page_file: u64,
        ull_total_virtual: u64,
        ull_avail_virtual: u64,
        ull_avail_extended_virtual: u64,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GlobalMemoryStatusEx(lp_buffer: *mut MemoryStatusEx) -> i32;
    }

    let mut status = MemoryStatusEx {
        dw_length: std::mem::size_of::<MemoryStatusEx>() as u32,
        dw_memory_load: 0,
        ull_total_phys: 0,
        ull_avail_phys: 0,
        ull_total_page_file: 0,
        ull_avail_page_file: 0,
        ull_total_virtual: 0,
        ull_avail_virtual: 0,
        ull_avail_extended_virtual: 0,
    };

    unsafe {
        if GlobalMemoryStatusEx(&mut status) != 0 {
            return status.ull_total_phys / (1024 * 1024);
        }
    }
    8192
}

#[cfg(not(windows))]
fn query_total_memory_mb() -> u64 {
    8192
}

#[tauri::command]
async fn engine_init(state: State<'_, AppState>) -> Result<EngineStatus, String> {
    let settings = state
        .db
        .get_settings_for_hardware(state.logical_cpus, state.total_memory_mb)?;
    state
        .engine
        .configure(
            settings.engine_threads,
            settings.engine_hash_mb,
            settings.default_engine_mode,
            settings.default_engine_elo,
        )
        .await?;
    state.engine.init().await
}

#[tauri::command]
async fn engine_status(state: State<'_, AppState>) -> Result<EngineStatus, String> {
    Ok(state.engine.status().await)
}

#[tauri::command]
async fn engine_configure(
    state: State<'_, AppState>,
    threads: u32,
    hash_mb: u32,
    strength_mode: String,
    elo: u32,
) -> Result<EngineStatus, String> {
    state
        .engine
        .configure(threads, hash_mb, strength_mode, elo)
        .await
}

#[tauri::command]
async fn engine_new_game(state: State<'_, AppState>) -> Result<(), String> {
    state.engine.new_game().await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn engine_get_best_move(
    state: State<'_, AppState>,
    fen: String,
    initial_fen: Option<String>,
    moves_uci: Option<Vec<String>>,
    strength_mode: Option<String>,
    elo: Option<u32>,
    movetime_ms: Option<u64>,
    untimed: Option<bool>,
    wtime_ms: Option<u64>,
    btime_ms: Option<u64>,
    winc_ms: Option<u64>,
    binc_ms: Option<u64>,
    depth_limit: Option<u32>,
) -> Result<EngineMoveResponse, String> {
    state
        .engine
        .get_best_move_with_options(
            fen,
            initial_fen,
            moves_uci,
            strength_mode,
            elo,
            movetime_ms,
            SearchClockOptions {
                untimed,
                wtime_ms,
                btime_ms,
                winc_ms,
                binc_ms,
                depth_limit,
            },
        )
        .await
}

#[tauri::command]
async fn engine_get_logs(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    Ok(state.engine.recent_logs().await)
}

#[tauri::command]
async fn engine_analyze_position(
    state: State<'_, AppState>,
    fen: String,
    movetime_ms: Option<u64>,
    depth_limit: Option<u32>,
    multipv: Option<u32>,
) -> Result<EngineAnalysisResponse, String> {
    state
        .engine
        .analyze_position(fen, movetime_ms, depth_limit, multipv)
        .await
}

#[tauri::command]
async fn engine_stop(state: State<'_, AppState>) -> Result<(), String> {
    state.engine.request_stop().await;
    Ok(())
}

#[tauri::command]
async fn engine_restart(state: State<'_, AppState>) -> Result<EngineStatus, String> {
    state.engine.restart().await
}

#[tauri::command]
fn db_save_game(
    state: State<'_, AppState>,
    payload: SaveGamePayload,
) -> Result<SavedGameRecord, String> {
    state.db.save_game(payload)
}

#[tauri::command]
fn db_list_games(
    state: State<'_, AppState>,
    limit: Option<u32>,
) -> Result<Vec<SavedGameRecord>, String> {
    state.db.list_games(limit)
}

#[tauri::command]
fn db_get_game(
    state: State<'_, AppState>,
    id: String,
) -> Result<Option<SavedGameRecord>, String> {
    state.db.get_game(&id)
}

#[tauri::command]
fn db_delete_game(state: State<'_, AppState>, id: String) -> Result<bool, String> {
    state.db.delete_game(&id)
}

#[tauri::command]
fn db_get_statistics(state: State<'_, AppState>) -> Result<StatisticsOverview, String> {
    state.db.get_statistics()
}

#[tauri::command]
fn settings_get(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state
        .db
        .get_settings_for_hardware(state.logical_cpus, state.total_memory_mb)
}

#[tauri::command]
async fn settings_save(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let saved = state.db.save_settings(settings, state.logical_cpus)?;
    let _ = state
        .engine
        .configure(
            saved.engine_threads,
            saved.engine_hash_mb,
            saved.default_engine_mode.clone(),
            saved.default_engine_elo,
        )
        .await;
    Ok(saved)
}

#[tauri::command]
fn system_capabilities(state: State<'_, AppState>) -> SystemCapabilities {
    let rec_threads =
        recommended_threads_for_cpus(state.logical_cpus).clamp(1, state.logical_cpus.max(1));
    let rec_hash = recommended_hash_mb_for_ram(state.total_memory_mb).clamp(16, 2048);
    SystemCapabilities {
        logical_cpus: state.logical_cpus,
        total_memory_mb: state.total_memory_mb,
        recommended_threads: rec_threads,
        recommended_hash_mb: rec_hash,
        stockfish_available: state
            .stockfish_path
            .as_ref()
            .map(|p| p.is_file())
            .unwrap_or(false),
        stockfish_path: state
            .stockfish_path
            .as_ref()
            .map(|p| p.display().to_string()),
        database_path: state.db.db_path().display().to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

#[tauri::command]
fn export_text_file(path: String, content: String) -> Result<(), String> {
    std::fs::write(&path, content.as_bytes())
        .map_err(|e| format!("Failed writing file {path}: {e}"))
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| format!("Failed reading file {path}: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_handle = app.handle().clone();
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("ChessForge"));
            let db_path = data_dir.join("chessforge.db");
            let db = Arc::new(
                DatabaseManager::open(db_path)
                    .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?,
            );

            let stockfish_path = resolve_stockfish_path(Some(&app_handle));
            let sf_resolved = stockfish_path.clone().unwrap_or_else(|| {
                PathBuf::from("resources")
                    .join("stockfish")
                    .join("stockfish.exe")
            });

            let engine = Arc::new(StockfishManager::new(sf_resolved, Some(app_handle.clone())));
            let logical_cpus = std::thread::available_parallelism()
                .map(|p| p.get() as u32)
                .unwrap_or(4)
                .clamp(1, 32);
            let total_memory_mb = query_total_memory_mb();

            app.manage(AppState {
                engine,
                db,
                stockfish_path,
                logical_cpus,
                total_memory_mb,
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            engine_init,
            engine_status,
            engine_configure,
            engine_new_game,
            engine_get_best_move,
            engine_get_logs,
            engine_analyze_position,
            engine_stop,
            engine_restart,
            db_save_game,
            db_list_games,
            db_get_game,
            db_delete_game,
            db_get_statistics,
            settings_get,
            settings_save,
            system_capabilities,
            export_text_file,
            read_text_file
        ])
        .build(tauri::generate_context!())
        .expect("error while building ChessForge application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<AppState>() {
                let engine = Arc::clone(&state.engine);
                tauri::async_runtime::block_on(async move {
                    let _ = engine.shutdown().await;
                });
            }
        }
    });
}
