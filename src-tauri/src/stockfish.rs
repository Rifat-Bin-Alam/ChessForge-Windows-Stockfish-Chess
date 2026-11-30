use crate::models::{
    recommended_hash_mb_for_ram, recommended_threads_for_cpus, EngineAnalysisResponse,
    EngineMoveResponse, EnginePvLine, EngineStatus,
};
use chrono::Utc;
use std::collections::{BTreeMap, VecDeque};
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};
use tokio::sync::{mpsc, Mutex};
use tokio::time::timeout;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const STANDARD_START_FEN: &str =
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DifficultyProfile {
    pub tier_name: &'static str,
    pub limit_strength: bool,
    pub uci_elo: Option<u32>,
    pub skill_level: u32,
    pub multipv: u32,
    pub threads_cap: Option<u32>,
    pub depth_limit: Option<u32>,
    pub base_movetime_ms: u64,
    pub virtual_clock_ms: Option<(u64, u64)>,
    pub timed_window_ms: u64,
    pub is_low_elo_calibrated: bool,
}

#[derive(Debug, Clone, Default)]
pub struct SearchClockOptions {
    pub untimed: Option<bool>,
    pub wtime_ms: Option<u64>,
    pub btime_ms: Option<u64>,
    pub winc_ms: Option<u64>,
    pub binc_ms: Option<u64>,
    pub depth_limit: Option<u32>,
}

#[derive(Debug, Clone)]
pub struct SearchPlan {
    pub profile: DifficultyProfile,
    pub effective_threads: u32,
    pub go_command: String,
    pub soft_stop_after_ms: Option<u64>,
    pub hard_timeout_ms: u64,
}

struct EngineProcess {
    child: Child,
    line_rx: mpsc::UnboundedReceiver<String>,
}

pub struct StockfishManager {
    exe_path: PathBuf,
    log_path: Option<PathBuf>,
    logs: Mutex<VecDeque<String>>,
    stdin: Arc<Mutex<Option<ChildStdin>>>,
    process: Mutex<Option<EngineProcess>>,
    op_lock: Mutex<()>,
    generation: Arc<AtomicU64>,
    cancel_requested: Arc<AtomicBool>,
    thinking: Arc<AtomicBool>,
    ready: Arc<AtomicBool>,
    engine_name: Mutex<String>,
    threads: AtomicU64,
    active_threads: AtomicU64,
    hash_mb: AtomicU64,
    strength_mode: Mutex<String>,
    elo: AtomicU64,
    last_profile_sig: Mutex<String>,
    last_error: Mutex<Option<String>>,
    app_handle: Option<AppHandle>,
}

pub fn resolve_stockfish_path(app: Option<&AppHandle>) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Some(handle) = app {
        if let Ok(res_dir) = handle.path().resource_dir() {
            candidates.push(res_dir.join("resources").join("stockfish").join("stockfish.exe"));
            candidates.push(res_dir.join("stockfish.exe"));
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.join("resources").join("stockfish").join("stockfish.exe"));
            candidates.push(parent.join("stockfish.exe"));
        }
    }

    let manifest_candidate = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join("stockfish")
        .join("stockfish.exe");
    candidates.push(manifest_candidate);

    candidates.into_iter().find(|p| p.is_file())
}

pub fn build_uci_position_command(
    fen: &str,
    initial_fen: Option<&str>,
    moves_uci: Option<&[String]>,
) -> String {
    if let Some(moves) = moves_uci {
        let base = initial_fen.unwrap_or(STANDARD_START_FEN).trim();
        let prefix = if base == STANDARD_START_FEN {
            "position startpos".to_string()
        } else {
            format!("position fen {base}")
        };
        if moves.is_empty() {
            return prefix;
        }
        return format!("{prefix} moves {}", moves.join(" "));
    }
    format!("position fen {}", fen.trim())
}

impl StockfishManager {
    pub fn new(exe_path: PathBuf, app_handle: Option<AppHandle>) -> Self {
        let log_path = app_handle
            .as_ref()
            .and_then(|h| h.path().app_data_dir().ok())
            .map(|dir| dir.join("engine.log"));

        let cpus = std::thread::available_parallelism()
            .map(|p| p.get() as u32)
            .unwrap_or(4)
            .clamp(1, 32);
        let default_threads = recommended_threads_for_cpus(cpus) as u64;
        let default_hash = recommended_hash_mb_for_ram(8192) as u64;

        Self {
            exe_path,
            log_path,
            logs: Mutex::new(VecDeque::with_capacity(200)),
            stdin: Arc::new(Mutex::new(None)),
            process: Mutex::new(None),
            op_lock: Mutex::new(()),
            generation: Arc::new(AtomicU64::new(1)),
            cancel_requested: Arc::new(AtomicBool::new(false)),
            thinking: Arc::new(AtomicBool::new(false)),
            ready: Arc::new(AtomicBool::new(false)),
            engine_name: Mutex::new("Stockfish 19".to_string()),
            threads: AtomicU64::new(default_threads),
            active_threads: AtomicU64::new(default_threads),
            hash_mb: AtomicU64::new(default_hash),
            strength_mode: Mutex::new("elo".to_string()),
            elo: AtomicU64::new(1200),
            last_profile_sig: Mutex::new(String::new()),
            last_error: Mutex::new(None),
            app_handle,
        }
    }

    async fn log(&self, msg: &str) {
        let line = format!("[{}] {}", Utc::now().format("%H:%M:%S%.3f"), msg);
        eprintln!("[ChessForge::Stockfish] {line}");

        {
            let mut guard = self.logs.lock().await;
            if guard.len() >= 200 {
                guard.pop_front();
            }
            guard.push_back(line.clone());
        }

        if let Some(path) = &self.log_path {
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
                let _ = writeln!(f, "{line}");
            }
        }
    }

    pub async fn recent_logs(&self) -> Vec<String> {
        self.logs.lock().await.iter().cloned().collect()
    }

    pub async fn status(&self) -> EngineStatus {
        EngineStatus {
            ready: self.ready.load(Ordering::SeqCst),
            thinking: self.thinking.load(Ordering::SeqCst),
            engine_name: self.engine_name.lock().await.clone(),
            threads: self.threads.load(Ordering::SeqCst) as u32,
            hash_mb: self.hash_mb.load(Ordering::SeqCst) as u32,
            strength_mode: self.strength_mode.lock().await.clone(),
            elo: self.elo.load(Ordering::SeqCst) as u32,
            error: self.last_error.lock().await.clone(),
        }
    }

    fn emit_status_event(&self, status: &EngineStatus) {
        if let Some(app) = &self.app_handle {
            let _ = app.emit("engine://status", status);
        }
    }

    fn emit_pv_event(&self, lines: &[EnginePvLine]) {
        if let Some(app) = &self.app_handle {
            let _ = app.emit("engine://pv", lines);
        }
    }

    async fn send_line(&self, line: &str) -> Result<(), String> {
        let mut guard = self.stdin.lock().await;
        let stdin = guard
            .as_mut()
            .ok_or_else(|| "Stockfish stdin is closed".to_string())?;
        let payload = format!("{line}\n");
        stdin
            .write_all(payload.as_bytes())
            .await
            .map_err(|e| format!("Failed writing to Stockfish stdin ({line}): {e}"))?;
        stdin
            .flush()
            .await
            .map_err(|e| format!("Failed flushing Stockfish stdin ({line}): {e}"))?;
        Ok(())
    }

    async fn spawn_and_handshake(&self) -> Result<(), String> {
        self.log(&format!("Spawning Stockfish at {}", self.exe_path.display()))
            .await;

        if !self.exe_path.is_file() {
            let msg = format!(
                "Stockfish executable not found at {}",
                self.exe_path.display()
            );
            self.log(&format!("ERROR: {msg}")).await;
            *self.last_error.lock().await = Some(msg.clone());
            self.ready.store(false, Ordering::SeqCst);
            self.emit_status_event(&self.status().await);
            return Err(msg);
        }

        let mut cmd = Command::new(&self.exe_path);
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);

        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = cmd.spawn().map_err(|e| {
            let msg = format!("Failed to spawn Stockfish: {e}");
            msg
        })?;

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Failed to attach Stockfish stdin".to_string())?;
        let stdout: ChildStdout = child
            .stdout
            .take()
            .ok_or_else(|| "Failed to attach Stockfish stdout".to_string())?;

        let (tx, rx) = mpsc::unbounded_channel::<String>();
        tokio::spawn(async move {
            let mut reader = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                if tx.send(line).is_err() {
                    break;
                }
            }
        });

        *self.stdin.lock().await = Some(stdin);
        let mut proc = EngineProcess { child, line_rx: rx };

        self.log("-> uci").await;
        self.send_line("uci").await?;

        let mut detected_name = "Stockfish".to_string();
        let uci_deadline = Duration::from_secs(10);
        let handshake_res = timeout(uci_deadline, async {
            while let Some(line) = proc.line_rx.recv().await {
                if let Some(rest) = line.strip_prefix("id name ") {
                    detected_name = rest.trim().to_string();
                } else if line.trim() == "uciok" {
                    return Ok::<(), String>(());
                }
            }
            Err("Stockfish terminated before uciok".to_string())
        })
        .await;

        match handshake_res {
            Ok(Ok(())) => self.log(&format!("<- uciok ({detected_name})")).await,
            Ok(Err(e)) => {
                self.log(&format!("ERROR uci handshake: {e}")).await;
                return Err(e);
            }
            Err(_) => {
                let msg = "Timed out waiting for Stockfish uciok".to_string();
                self.log(&format!("ERROR: {msg}")).await;
                return Err(msg);
            }
        }

        self.log("-> isready").await;
        self.send_line("isready").await?;
        Self::wait_readyok(&mut proc, Duration::from_secs(8)).await?;
        self.log("<- readyok").await;

        *self.engine_name.lock().await = detected_name;
        *self.last_error.lock().await = None;
        *self.process.lock().await = Some(proc);
        self.ready.store(true, Ordering::SeqCst);

        let threads = self.threads.load(Ordering::SeqCst) as u32;
        let hash_mb = self.hash_mb.load(Ordering::SeqCst) as u32;
        self.apply_resource_options_locked(threads, hash_mb).await?;

        let st = self.status().await;
        self.emit_status_event(&st);
        Ok(())
    }

    async fn wait_readyok(proc: &mut EngineProcess, dur: Duration) -> Result<(), String> {
        let res = timeout(dur, async {
            while let Some(line) = proc.line_rx.recv().await {
                if line.trim() == "readyok" {
                    return Ok::<(), String>(());
                }
            }
            Err("Stockfish exited while waiting for readyok".to_string())
        })
        .await;
        match res {
            Ok(Ok(())) => Ok(()),
            Ok(Err(e)) => Err(e),
            Err(_) => Err("Timed out waiting for Stockfish readyok".to_string()),
        }
    }

    async fn ensure_running(&self) -> Result<(), String> {
        let needs_spawn = {
            let mut guard = self.process.lock().await;
            if let Some(proc) = guard.as_mut() {
                match proc.child.try_wait() {
                    Ok(None) => false,
                    status => {
                        self.log(&format!("Stockfish child exited unexpectedly: {status:?}"))
                            .await;
                        *guard = None;
                        *self.stdin.lock().await = None;
                        self.ready.store(false, Ordering::SeqCst);
                        true
                    }
                }
            } else {
                true
            }
        };

        if needs_spawn {
            self.spawn_and_handshake().await?;
        }
        Ok(())
    }

    async fn apply_resource_options_locked(
        &self,
        threads: u32,
        hash_mb: u32,
    ) -> Result<(), String> {
        let mut guard = self.process.lock().await;
        if let Some(proc) = guard.as_mut() {
            self.log(&format!(
                "-> setoption Threads={threads}, Hash={hash_mb}, Move Overhead=100"
            ))
            .await;
            self.send_line(&format!("setoption name Threads value {threads}"))
                .await?;
            self.active_threads.store(threads as u64, Ordering::SeqCst);
            self.send_line(&format!("setoption name Hash value {hash_mb}"))
                .await?;
            self.send_line("setoption name Move Overhead value 100")
                .await?;
            self.send_line("isready").await?;
            Self::wait_readyok(proc, Duration::from_secs(6)).await?;
        }
        Ok(())
    }

    pub async fn init(&self) -> Result<EngineStatus, String> {
        let _op = self.op_lock.lock().await;
        self.ensure_running().await?;
        Ok(self.status().await)
    }

    pub async fn shutdown(&self) -> Result<(), String> {
        self.log("Shutting down Stockfish engine").await;
        self.request_stop().await;
        let _ = self.send_line("quit").await;
        *self.stdin.lock().await = None;

        let mut guard = self.process.lock().await;
        if let Some(mut proc) = guard.take() {
            let _ = timeout(Duration::from_millis(800), proc.child.wait()).await;
            let _ = proc.child.kill().await;
        }
        self.ready.store(false, Ordering::SeqCst);
        self.thinking.store(false, Ordering::SeqCst);
        let st = self.status().await;
        self.emit_status_event(&st);
        Ok(())
    }

    pub async fn restart(&self) -> Result<EngineStatus, String> {
        self.log("Restarting Stockfish engine").await;
        self.shutdown().await?;
        self.init().await
    }

    pub async fn request_stop(&self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        self.cancel_requested.store(true, Ordering::SeqCst);
        if self.stdin.lock().await.is_some() {
            let _ = self.send_line("stop").await;
            self.log("-> stop (cancelled active search)").await;
        }
    }

    pub async fn configure(
        &self,
        threads: u32,
        hash_mb: u32,
        strength_mode: String,
        elo: u32,
    ) -> Result<EngineStatus, String> {
        let _op = self.op_lock.lock().await;
        let max_cpus = std::thread::available_parallelism()
            .map(|p| p.get() as u32)
            .unwrap_or(4)
            .clamp(1, 32);
        let clamped_threads = threads.clamp(1, max_cpus);
        let clamped_hash = hash_mb.clamp(16, 2048);
        let clamped_elo = elo.clamp(100, 3190);
        let normalized_mode = if strength_mode == "max" {
            "max".to_string()
        } else {
            "elo".to_string()
        };

        self.threads.store(clamped_threads as u64, Ordering::SeqCst);
        self.hash_mb.store(clamped_hash as u64, Ordering::SeqCst);
        *self.strength_mode.lock().await = normalized_mode;
        self.elo.store(clamped_elo as u64, Ordering::SeqCst);

        if self.process.lock().await.is_some() {
            self.apply_resource_options_locked(clamped_threads, clamped_hash)
                .await?;
        }
        let st = self.status().await;
        self.emit_status_event(&st);
        Ok(st)
    }

    pub async fn new_game(&self) -> Result<(), String> {
        let _op = self.op_lock.lock().await;
        self.cancel_requested.store(false, Ordering::SeqCst);
        self.ensure_running().await?;
        *self.last_profile_sig.lock().await = String::new();
        let mut guard = self.process.lock().await;
        if let Some(proc) = guard.as_mut() {
            while proc.line_rx.try_recv().is_ok() {}
            self.log("-> ucinewgame").await;
            self.send_line("ucinewgame").await?;
            self.send_line("isready").await?;
            Self::wait_readyok(proc, Duration::from_secs(6)).await?;
        }
        Ok(())
    }

    pub async fn get_best_move(
        &self,
        fen: String,
        initial_fen: Option<String>,
        moves_uci: Option<Vec<String>>,
        strength_mode: Option<String>,
        elo: Option<u32>,
        movetime_ms: Option<u64>,
    ) -> Result<EngineMoveResponse, String> {
        self.get_best_move_with_options(
            fen,
            initial_fen,
            moves_uci,
            strength_mode,
            elo,
            movetime_ms,
            SearchClockOptions::default(),
        )
        .await
    }

    pub async fn get_best_move_with_options(
        &self,
        fen: String,
        initial_fen: Option<String>,
        moves_uci: Option<Vec<String>>,
        strength_mode: Option<String>,
        elo: Option<u32>,
        movetime_ms: Option<u64>,
        clock_opts: SearchClockOptions,
    ) -> Result<EngineMoveResponse, String> {
        let my_gen = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        self.cancel_requested.store(false, Ordering::SeqCst);

        let _op = self.op_lock.lock().await;
        if self.generation.load(Ordering::SeqCst) != my_gen {
            self.log("Search superseded before acquiring op_lock").await;
            return Ok(EngineMoveResponse {
                best_move: String::new(),
                ponder: None,
                score_cp: None,
                score_mate: None,
                depth: 0,
                seldepth: 0,
                nodes: 0,
                nps: 0,
                time_ms: 0,
                pv: vec![],
                cancelled: true,
            });
        }

        if let Err(e) = self.ensure_running().await {
            *self.last_error.lock().await = Some(e.clone());
            self.emit_status_event(&self.status().await);
            return Err(e);
        }

        let effective_mode = match strength_mode.as_deref() {
            Some("max") => "max".to_string(),
            Some(_) => "elo".to_string(),
            None => self.strength_mode.lock().await.clone(),
        };
        let effective_elo = elo
            .unwrap_or(self.elo.load(Ordering::SeqCst) as u32)
            .clamp(100, 3190);

        *self.strength_mode.lock().await = effective_mode.clone();
        self.elo.store(effective_elo as u64, Ordering::SeqCst);
        self.thinking.store(true, Ordering::SeqCst);
        self.emit_status_event(&self.status().await);

        let result = self
            .run_best_move_search(
                &fen,
                initial_fen.as_deref(),
                moves_uci.as_deref(),
                &effective_mode,
                effective_elo,
                movetime_ms,
                &clock_opts,
                my_gen,
            )
            .await;

        self.thinking.store(false, Ordering::SeqCst);
        self.emit_status_event(&self.status().await);

        match result {
            Ok(resp) => Ok(resp),
            Err(e) => {
                self.log(&format!("ERROR in get_best_move: {e}")).await;
                *self.last_error.lock().await = Some(e.clone());
                self.emit_status_event(&self.status().await);
                self.restart_internal_if_dead().await;
                Err(e)
            }
        }
    }

    async fn restart_internal_if_dead(&self) {
        *self.stdin.lock().await = None;
        let mut guard = self.process.lock().await;
        if let Some(mut proc) = guard.take() {
            let _ = proc.child.kill().await;
        }
        self.ready.store(false, Ordering::SeqCst);
    }

    #[allow(clippy::too_many_arguments)]
    async fn run_best_move_search(
        &self,
        fen: &str,
        initial_fen: Option<&str>,
        moves_uci: Option<&[String]>,
        mode: &str,
        elo: u32,
        movetime_ms: Option<u64>,
        clock_opts: &SearchClockOptions,
        my_gen: u64,
    ) -> Result<EngineMoveResponse, String> {
        let mut guard = self.process.lock().await;
        let proc = guard
            .as_mut()
            .ok_or_else(|| "Engine process unavailable".to_string())?;

        while proc.line_rx.try_recv().is_ok() {}

        let configured_threads = self.threads.load(Ordering::SeqCst).max(1) as u32;
        let fen_turn_is_black = fen_side_to_move_is_black(fen);
        let plan = plan_best_move_search(
            fen,
            initial_fen,
            moves_uci,
            mode,
            elo,
            configured_threads,
            movetime_ms,
            clock_opts,
        );

        let cur_active_threads = self.active_threads.load(Ordering::SeqCst) as u32;
        if cur_active_threads != plan.effective_threads {
            self.send_line(&format!(
                "setoption name Threads value {}",
                plan.effective_threads
            ))
            .await?;
            self.active_threads
                .store(plan.effective_threads as u64, Ordering::SeqCst);
        }

        // Order matters in Stockfish: set Skill Level before UCI_LimitStrength / UCI_Elo
        // so high-Elo or max mode never inherits an unintended Skill Level conflict.
        self.send_line(&format!(
            "setoption name Skill Level value {}",
            plan.profile.skill_level
        ))
        .await?;
        if plan.profile.limit_strength {
            let sf_elo = plan.profile.uci_elo.unwrap_or(elo).clamp(1320, 3190);
            self.send_line("setoption name UCI_LimitStrength value true")
                .await?;
            self.send_line(&format!("setoption name UCI_Elo value {sf_elo}"))
                .await?;
        } else {
            self.send_line("setoption name UCI_LimitStrength value false")
                .await?;
        }
        self.send_line(&format!("setoption name MultiPV value {}", plan.profile.multipv))
            .await?;

        let new_sig = format!(
            "{}:{}:{}",
            plan.profile.tier_name,
            plan.profile.limit_strength,
            plan.profile.uci_elo.unwrap_or(0)
        );
        {
            let mut sig_guard = self.last_profile_sig.lock().await;
            if !sig_guard.is_empty() && *sig_guard != new_sig {
                self.log(&format!(
                    "Difficulty changed ({} -> {}), clearing hash & resetting options",
                    *sig_guard, new_sig
                ))
                .await;
                self.send_line("setoption name Clear Hash").await?;
            }
            *sig_guard = new_sig;
        }

        self.send_line("isready").await?;
        Self::wait_readyok(proc, Duration::from_secs(6)).await?;

        let pos_cmd = build_uci_position_command(fen, initial_fen, moves_uci);
        self.log(&format!(
            "-> [{} | {}T] {}",
            plan.profile.tier_name, plan.effective_threads, pos_cmd
        ))
        .await;
        self.send_line(&pos_cmd).await?;
        self.log(&format!("-> {}", plan.go_command)).await;
        self.send_line(&plan.go_command).await?;

        let mut lines_by_pv: BTreeMap<u32, EnginePvLine> = BTreeMap::new();
        let mut raw_ponder: Option<String> = None;

        let now = tokio::time::Instant::now();
        let hard_sleep = tokio::time::sleep_until(now + Duration::from_millis(plan.hard_timeout_ms));
        let soft_sleep = async move {
            match plan.soft_stop_after_ms {
                Some(ms) => tokio::time::sleep_until(now + Duration::from_millis(ms)).await,
                None => std::future::pending::<()>().await,
            }
        };
        tokio::pin!(hard_sleep);
        tokio::pin!(soft_sleep);

        let mut soft_stop_sent = false;
        let mut cancel_stop_sent = false;
        let mut last_pv_emit = std::time::Instant::now();

        let raw_best_move = loop {
            if !cancel_stop_sent
                && (self.generation.load(Ordering::SeqCst) != my_gen
                    || self.cancel_requested.load(Ordering::SeqCst))
            {
                cancel_stop_sent = true;
                let _ = self.send_line("stop").await;
            }

            tokio::select! {
                maybe_line = proc.line_rx.recv() => {
                    let Some(line) = maybe_line else {
                        return Err("Stockfish terminated unexpectedly during search".to_string());
                    };
                    if line.starts_with("info ") {
                        if let Some(parsed) = parse_uci_info_line(&line, fen_turn_is_black) {
                            let is_pv1 = parsed.multipv == 1;
                            lines_by_pv.insert(parsed.multipv, parsed);
                            if !plan.profile.is_low_elo_calibrated
                                && is_pv1
                                && last_pv_emit.elapsed() >= Duration::from_millis(120)
                            {
                                if let Some(top) = lines_by_pv.get(&1) {
                                    self.emit_pv_event(std::slice::from_ref(top));
                                    last_pv_emit = std::time::Instant::now();
                                }
                            }
                        }
                    } else if let Some(rest) = line.strip_prefix("bestmove ") {
                        self.log(&format!("<- {line}")).await;
                        let mut parts = rest.split_whitespace();
                        let bm = parts.next().unwrap_or("").to_string();
                        if let Some(maybe_ponder_kw) = parts.next() {
                            if maybe_ponder_kw == "ponder" {
                                raw_ponder = parts.next().map(|s| s.to_string());
                            }
                        }
                        break bm;
                    }
                }
                _ = &mut soft_sleep, if plan.soft_stop_after_ms.is_some() && !soft_stop_sent => {
                    soft_stop_sent = true;
                    let _ = self.send_line("stop").await;
                    self.log("-> stop (soft time budget guard)").await;
                }
                _ = &mut hard_sleep => {
                    let _ = self.send_line("stop").await;
                    return Err("Stockfish search timed out".to_string());
                }
            }
        };

        if self.generation.load(Ordering::SeqCst) != my_gen
            || self.cancel_requested.load(Ordering::SeqCst)
        {
            self.log("Search response discarded (cancelled/superseded)")
                .await;
            return Ok(EngineMoveResponse {
                best_move: String::new(),
                ponder: None,
                score_cp: None,
                score_mate: None,
                depth: 0,
                seldepth: 0,
                nodes: 0,
                nps: 0,
                time_ms: 0,
                pv: vec![],
                cancelled: true,
            });
        }

        if raw_best_move.is_empty() || raw_best_move == "(none)" {
            return Err("No legal move returned by Stockfish for current position".to_string());
        }

        let top_line = lines_by_pv.get(&1).cloned();
        if plan.profile.is_low_elo_calibrated && !lines_by_pv.is_empty() {
            let candidates: Vec<EnginePvLine> = lines_by_pv.values().cloned().collect();
            if let Some(chosen) =
                select_calibrated_low_elo_move(&candidates, elo, fen_turn_is_black)
            {
                let chosen_move = chosen.pv_uci.first().cloned().unwrap_or(raw_best_move);
                self.log(&format!(
                    "Selected {} ({elo} Elo) move: {chosen_move} (d={}, n={})",
                    plan.profile.tier_name, chosen.depth, chosen.nodes
                ))
                .await;
                return Ok(EngineMoveResponse {
                    best_move: chosen_move,
                    ponder: None,
                    score_cp: chosen.score_cp,
                    score_mate: chosen.score_mate,
                    depth: chosen.depth,
                    seldepth: chosen.seldepth,
                    nodes: chosen.nodes,
                    nps: chosen.nps,
                    time_ms: chosen.time_ms,
                    pv: chosen.pv_uci,
                    cancelled: false,
                });
            }
        }

        Ok(EngineMoveResponse {
            best_move: raw_best_move,
            ponder: raw_ponder,
            score_cp: top_line.as_ref().and_then(|l| l.score_cp),
            score_mate: top_line.as_ref().and_then(|l| l.score_mate),
            depth: top_line.as_ref().map(|l| l.depth).unwrap_or(0),
            seldepth: top_line.as_ref().map(|l| l.seldepth).unwrap_or(0),
            nodes: top_line.as_ref().map(|l| l.nodes).unwrap_or(0),
            nps: top_line.as_ref().map(|l| l.nps).unwrap_or(0),
            time_ms: top_line.as_ref().map(|l| l.time_ms).unwrap_or(0),
            pv: top_line.map(|l| l.pv_uci).unwrap_or_default(),
            cancelled: false,
        })
    }

    pub async fn analyze_position(
        &self,
        fen: String,
        movetime_ms: Option<u64>,
        depth_limit: Option<u32>,
        multipv: Option<u32>,
    ) -> Result<EngineAnalysisResponse, String> {
        let my_gen = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        self.cancel_requested.store(false, Ordering::SeqCst);

        let _op = self.op_lock.lock().await;
        if self.generation.load(Ordering::SeqCst) != my_gen {
            return Ok(EngineAnalysisResponse {
                fen,
                best_move: String::new(),
                lines: vec![],
                cancelled: true,
            });
        }

        self.ensure_running().await?;
        self.thinking.store(true, Ordering::SeqCst);
        self.emit_status_event(&self.status().await);

        let res = self
            .run_analysis_search(&fen, movetime_ms, depth_limit, multipv, my_gen)
            .await;

        self.thinking.store(false, Ordering::SeqCst);
        self.emit_status_event(&self.status().await);
        res
    }

    async fn run_analysis_search(
        &self,
        fen: &str,
        movetime_ms: Option<u64>,
        depth_limit: Option<u32>,
        multipv: Option<u32>,
        my_gen: u64,
    ) -> Result<EngineAnalysisResponse, String> {
        let mut guard = self.process.lock().await;
        let proc = guard
            .as_mut()
            .ok_or_else(|| "Engine process unavailable".to_string())?;

        while proc.line_rx.try_recv().is_ok() {}

        let configured_threads = self.threads.load(Ordering::SeqCst).max(1) as u32;
        if self.active_threads.load(Ordering::SeqCst) as u32 != configured_threads {
            self.send_line(&format!("setoption name Threads value {configured_threads}"))
                .await?;
            self.active_threads
                .store(configured_threads as u64, Ordering::SeqCst);
        }

        let pv_count = multipv.unwrap_or(3).clamp(1, 5);
        self.send_line("setoption name Skill Level value 20").await?;
        self.send_line("setoption name UCI_LimitStrength value false")
            .await?;
        self.send_line(&format!("setoption name MultiPV value {pv_count}"))
            .await?;
        self.send_line("isready").await?;
        Self::wait_readyok(proc, Duration::from_secs(6)).await?;

        self.send_line(&format!("position fen {fen}")).await?;

        let mt = movetime_ms.unwrap_or(1800).clamp(80, 30_000);
        let go_cmd = match depth_limit {
            Some(d) => format!("go depth {} movetime {}", d.clamp(1, 32), mt),
            None => format!("go movetime {mt}"),
        };
        self.send_line(&go_cmd).await?;

        let fen_turn_is_black = fen_side_to_move_is_black(fen);
        let mut lines_by_pv: BTreeMap<u32, EnginePvLine> = BTreeMap::new();
        let mut best_move = String::new();
        let mut last_emit = std::time::Instant::now();

        let search_res = timeout(Duration::from_millis(mt + 5000), async {
            while let Some(line) = proc.line_rx.recv().await {
                if self.generation.load(Ordering::SeqCst) != my_gen
                    || self.cancel_requested.load(Ordering::SeqCst)
                {
                    let _ = self.send_line("stop").await;
                }
                if line.starts_with("info ") {
                    if let Some(parsed) = parse_uci_info_line(&line, fen_turn_is_black) {
                        lines_by_pv.insert(parsed.multipv, parsed);
                        if last_emit.elapsed() >= Duration::from_millis(80) {
                            let snapshot: Vec<EnginePvLine> =
                                lines_by_pv.values().cloned().collect();
                            self.emit_pv_event(&snapshot);
                            last_emit = std::time::Instant::now();
                        }
                    }
                } else if let Some(rest) = line.strip_prefix("bestmove ") {
                    best_move = rest.split_whitespace().next().unwrap_or("").to_string();
                    return Ok::<(), String>(());
                }
            }
            Err("Stockfish exited during analysis".to_string())
        })
        .await;

        if search_res.is_err() {
            let _ = self.send_line("stop").await;
            return Err("Analysis search timed out".to_string());
        }
        search_res.unwrap()?;

        let _ = self.send_line("setoption name MultiPV value 1").await;

        let final_lines: Vec<EnginePvLine> = lines_by_pv.values().cloned().collect();
        self.emit_pv_event(&final_lines);

        let cancelled = self.generation.load(Ordering::SeqCst) != my_gen
            || self.cancel_requested.load(Ordering::SeqCst);

        Ok(EngineAnalysisResponse {
            fen: fen.to_string(),
            best_move: if best_move == "(none)" {
                String::new()
            } else {
                best_move
            },
            lines: final_lines,
            cancelled,
        })
    }
}

pub fn fen_side_to_move_is_black(fen: &str) -> bool {
    fen.split_whitespace().nth(1) == Some("b")
}

/// Parses a UCI `info ...` line and normalizes `score_cp` / `score_mate`
/// to **White's perspective** (positive = White advantage, negative = Black advantage).
pub fn parse_uci_info_line(line: &str, side_to_move_is_black: bool) -> Option<EnginePvLine> {
    let tokens: Vec<&str> = line.split_whitespace().collect();
    if tokens.first().copied() != Some("info") {
        return None;
    }

    let mut depth: Option<u32> = None;
    let mut seldepth: u32 = 0;
    let mut multipv: u32 = 1;
    let mut score_cp: Option<i32> = None;
    let mut score_mate: Option<i32> = None;
    let mut nodes: u64 = 0;
    let mut nps: u64 = 0;
    let mut time_ms: u64 = 0;
    let mut pv_uci: Vec<String> = Vec::new();

    let mut i = 1;
    while i < tokens.len() {
        match tokens[i] {
            "depth" if i + 1 < tokens.len() => {
                depth = tokens[i + 1].parse().ok();
                i += 2;
            }
            "seldepth" if i + 1 < tokens.len() => {
                seldepth = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
            }
            "multipv" if i + 1 < tokens.len() => {
                multipv = tokens[i + 1].parse().unwrap_or(1);
                i += 2;
            }
            "nodes" if i + 1 < tokens.len() => {
                nodes = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
            }
            "nps" if i + 1 < tokens.len() => {
                nps = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
            }
            "time" if i + 1 < tokens.len() => {
                time_ms = tokens[i + 1].parse().unwrap_or(0);
                i += 2;
            }
            "score" if i + 2 < tokens.len() => {
                let kind = tokens[i + 1];
                let val: Option<i32> = tokens[i + 2].parse().ok();
                if let Some(v) = val {
                    let normalized = if side_to_move_is_black { -v } else { v };
                    if kind == "cp" {
                        score_cp = Some(normalized);
                        score_mate = None;
                    } else if kind == "mate" {
                        score_mate = Some(normalized);
                        score_cp = None;
                    }
                }
                i += 3;
            }
            "pv" => {
                pv_uci = tokens[i + 1..].iter().map(|s| (*s).to_string()).collect();
                break;
            }
            _ => {
                i += 1;
            }
        }
    }

    let d = depth?;
    if pv_uci.is_empty() || (score_cp.is_none() && score_mate.is_none()) {
        return None;
    }

    Some(EnginePvLine {
        multipv,
        depth: d,
        seldepth,
        score_cp,
        score_mate,
        nodes,
        nps,
        time_ms,
        pv_uci,
    })
}

/// Maps Elo 100..1319 to Stockfish Skill Level (0..6), depth (1..5), and search budget.
pub fn low_elo_search_params(elo: u32) -> (u32, u32, u64) {
    let clamped = elo.clamp(100, 1319);
    match clamped {
        100..=450 => (0, 1, 140),
        451..=650 => (1, 2, 180),
        651..=850 => (1, 2, 230),
        851..=1050 => (2, 3, 290),
        1051..=1200 => (4, 4, 360),
        _ => (6, 5, 440),
    }
}

/// Maps strength mode (`"max"` | `"elo"`) and Elo (`100..=3190`) to an explicit,
/// graduated Stockfish configuration profile (Beginner -> Maximum).
pub fn resolve_difficulty_profile(mode: &str, elo: u32) -> DifficultyProfile {
    if mode == "max" {
        return DifficultyProfile {
            tier_name: "Maximum",
            limit_strength: false,
            uci_elo: None,
            skill_level: 20,
            multipv: 1,
            threads_cap: None,
            depth_limit: None,
            base_movetime_ms: 5500,
            virtual_clock_ms: Some((55_000, 1_500)),
            timed_window_ms: 85_000,
            is_low_elo_calibrated: false,
        };
    }

    let clamped = elo.clamp(100, 3190);
    if clamped < 1320 {
        let (skill, depth, mt) = low_elo_search_params(clamped);
        let (tier_name, multipv, timed_window_ms) = match clamped {
            100..=650 => ("Beginner", 8, 600),
            651..=1050 => ("Easy", 6, 950),
            _ => ("Intermediate", 5, 1400),
        };
        return DifficultyProfile {
            tier_name,
            limit_strength: false,
            uci_elo: None,
            skill_level: skill,
            multipv,
            threads_cap: Some(1),
            depth_limit: Some(depth),
            base_movetime_ms: mt,
            virtual_clock_ms: None,
            timed_window_ms,
            is_low_elo_calibrated: true,
        };
    }

    match clamped {
        1320..=1799 => DifficultyProfile {
            tier_name: "Advanced",
            limit_strength: true,
            uci_elo: Some(clamped),
            skill_level: 20,
            multipv: 1,
            threads_cap: None,
            depth_limit: None,
            base_movetime_ms: 1400,
            virtual_clock_ms: Some((16_000, 400)),
            timed_window_ms: 28_000,
            is_low_elo_calibrated: false,
        },
        1800..=2199 => DifficultyProfile {
            tier_name: "Expert",
            limit_strength: true,
            uci_elo: Some(clamped),
            skill_level: 20,
            multipv: 1,
            threads_cap: None,
            depth_limit: None,
            base_movetime_ms: 2200,
            virtual_clock_ms: Some((26_000, 800)),
            timed_window_ms: 42_000,
            is_low_elo_calibrated: false,
        },
        2200..=2599 => DifficultyProfile {
            tier_name: "Master",
            limit_strength: true,
            uci_elo: Some(clamped),
            skill_level: 20,
            multipv: 1,
            threads_cap: None,
            depth_limit: None,
            base_movetime_ms: 3400,
            virtual_clock_ms: Some((38_000, 1_100)),
            timed_window_ms: 58_000,
            is_low_elo_calibrated: false,
        },
        _ => DifficultyProfile {
            tier_name: "Grandmaster",
            limit_strength: true,
            uci_elo: Some(clamped),
            skill_level: 20,
            multipv: 1,
            threads_cap: None,
            depth_limit: None,
            base_movetime_ms: 4800,
            virtual_clock_ms: Some((48_000, 1_300)),
            timed_window_ms: 72_000,
            is_low_elo_calibrated: false,
        },
    }
}

pub fn is_standard_early_opening(
    fen: &str,
    initial_fen: Option<&str>,
    moves_uci: Option<&[String]>,
) -> bool {
    let base = initial_fen.unwrap_or(fen).trim();
    if base != STANDARD_START_FEN {
        return false;
    }
    match moves_uci {
        Some(m) => m.len() < 6,
        None => fen.trim() == STANDARD_START_FEN,
    }
}

#[allow(clippy::too_many_arguments)]
pub fn plan_best_move_search(
    fen: &str,
    initial_fen: Option<&str>,
    moves_uci: Option<&[String]>,
    mode: &str,
    elo: u32,
    configured_threads: u32,
    movetime_ms: Option<u64>,
    clock_opts: &SearchClockOptions,
) -> SearchPlan {
    let profile = resolve_difficulty_profile(mode, elo);
    let effective_threads = match profile.threads_cap {
        Some(cap) => configured_threads.max(1).min(cap),
        None => configured_threads.max(1),
    };
    let fen_turn_is_black = fen_side_to_move_is_black(fen);
    let untimed = clock_opts.untimed.unwrap_or_else(|| {
        clock_opts.wtime_ms.is_none() || clock_opts.btime_ms.is_none()
    });
    let early_opening = is_standard_early_opening(fen, initial_fen, moves_uci);

    // 1. Calibrated Low Elo (< 1320): shallow iterative depth + MultiPV Boltzmann
    if profile.is_low_elo_calibrated {
        let depth = clock_opts
            .depth_limit
            .or(profile.depth_limit)
            .unwrap_or(4)
            .clamp(1, 8);
        let mut effective_mt = movetime_ms
            .map(|m| m.clamp(40, profile.base_movetime_ms))
            .unwrap_or(profile.base_movetime_ms);

        if !untimed {
            if let (Some(wt), Some(bt)) = (clock_opts.wtime_ms, clock_opts.btime_ms) {
                let engine_rem = if fen_turn_is_black { bt } else { wt };
                let safe_cap = engine_rem
                    .saturating_sub(250)
                    .max(40)
                    .min(engine_rem / 8 + 60);
                effective_mt = effective_mt.min(safe_cap).max(40);
            }
        }

        return SearchPlan {
            profile,
            effective_threads,
            go_command: format!("go depth {depth} movetime {effective_mt}"),
            soft_stop_after_ms: None,
            hard_timeout_ms: effective_mt + 5_000,
        };
    }

    // 2. Explicit depth / movetime override (e.g. deterministic callers or tests)
    if let Some(mt) = movetime_ms {
        let clamped_mt = mt.clamp(50, 60_000);
        let go_command = match clock_opts.depth_limit {
            Some(d) => format!("go depth {} movetime {}", d.clamp(1, 40), clamped_mt),
            None => format!("go movetime {clamped_mt}"),
        };
        return SearchPlan {
            profile,
            effective_threads,
            go_command,
            soft_stop_after_ms: None,
            hard_timeout_ms: clamped_mt + 8_000,
        };
    }

    if let Some(d) = clock_opts.depth_limit {
        let clamped_d = d.clamp(1, 40);
        return SearchPlan {
            profile,
            effective_threads,
            go_command: format!("go depth {clamped_d}"),
            soft_stop_after_ms: Some(30_000),
            hard_timeout_ms: 40_000,
        };
    }

    // 3. Timed High-Elo / Max: native Stockfish UCI clock management (wtime/btime/winc/binc)
    if !untimed {
        if let (Some(wt), Some(bt)) = (clock_opts.wtime_ms, clock_opts.btime_ms) {
            let winc = clock_opts.winc_ms.unwrap_or(0);
            let binc = clock_opts.binc_ms.unwrap_or(0);
            let (engine_rem, opp_rem, engine_inc, opp_inc) = if fen_turn_is_black {
                (bt, wt, binc, winc)
            } else {
                (wt, bt, winc, binc)
            };

            let usable_engine = engine_rem.saturating_sub(300).max(50);
            let tier_window = if early_opening {
                (profile.timed_window_ms / 3).max(10_000)
            } else {
                profile.timed_window_ms
            };

            let eff_engine = usable_engine.min(tier_window);
            let eff_inc = if usable_engine <= tier_window {
                engine_inc
            } else {
                engine_inc.min((eff_engine / 28).max(800))
            };
            let eff_opp = opp_rem.max(100).min(tier_window.max(eff_engine));
            let eff_opp_inc = opp_inc.min((eff_opp / 25).max(500).max(opp_inc.min(2_000)));

            let (out_wt, out_bt, out_wi, out_bi) = if fen_turn_is_black {
                (eff_opp, eff_engine, eff_opp_inc, eff_inc)
            } else {
                (eff_engine, eff_opp, eff_inc, eff_opp_inc)
            };

            let soft_stop = ((usable_engine * 70) / 100)
                .max(120)
                .min(tier_window / 2 + 6_000);

            return SearchPlan {
                profile,
                effective_threads,
                go_command: format!(
                    "go wtime {out_wt} btime {out_bt} winc {out_wi} binc {out_bi}"
                ),
                soft_stop_after_ms: Some(soft_stop),
                hard_timeout_ms: soft_stop + 10_000,
            };
        }
    }

    // 4. Untimed High-Elo / Max: native Stockfish adaptive virtual clock so critical/sharp
    // positions automatically search deeper while trivial/forced mates finish immediately.
    let (base_bank, base_inc) = profile.virtual_clock_ms.unwrap_or((48_000, 1_300));
    let (bank, inc) = if early_opening {
        ((base_bank / 3).max(8_000), (base_inc / 3).max(300))
    } else {
        (base_bank, base_inc)
    };
    let soft_stop = (bank / 2).max(10_000).min(30_000);

    SearchPlan {
        profile,
        effective_threads,
        go_command: format!("go wtime {bank} btime {bank} winc {inc} binc {inc}"),
        soft_stop_after_ms: Some(soft_stop),
        hard_timeout_ms: soft_stop + 10_000,
    }
}

fn line_score_for_mover(line: &EnginePvLine, side_to_move_is_black: bool) -> f64 {
    let sign = if side_to_move_is_black { -1.0 } else { 1.0 };
    if let Some(mate) = line.score_mate {
        let mover_mate = (mate as f64) * sign;
        if mover_mate > 0.0 {
            30_000.0 - mover_mate * 10.0
        } else {
            -30_000.0 - mover_mate * 10.0
        }
    } else {
        (line.score_cp.unwrap_or(0) as f64) * sign
    }
}

/// Boltzmann softmax move selector over real Stockfish MultiPV lines for 100..1319 Elo.
pub fn select_calibrated_low_elo_move(
    lines: &[EnginePvLine],
    elo: u32,
    side_to_move_is_black: bool,
) -> Option<EnginePvLine> {
    if lines.is_empty() {
        return None;
    }
    if lines.len() == 1 {
        return Some(lines[0].clone());
    }

    let clamped = elo.clamp(100, 1319) as f64;
    let temperature = (340.0 * ((1320.0 - clamped) / 1220.0).powf(1.35)).max(22.0);

    let best_score = lines
        .iter()
        .map(|l| line_score_for_mover(l, side_to_move_is_black))
        .fold(f64::NEG_INFINITY, f64::max);

    let filtered: Vec<&EnginePvLine> = if clamped >= 700.0 {
        let non_self_mate: Vec<&EnginePvLine> = lines
            .iter()
            .filter(|l| line_score_for_mover(l, side_to_move_is_black) > -20_000.0)
            .collect();
        if non_self_mate.is_empty() {
            lines.iter().collect()
        } else {
            non_self_mate
        }
    } else {
        lines.iter().collect()
    };

    let weights: Vec<f64> = filtered
        .iter()
        .map(|l| {
            let s = line_score_for_mover(l, side_to_move_is_black);
            let loss = (best_score - s).max(0.0).min(1200.0);
            (-loss / temperature).exp()
        })
        .collect();

    let total_weight: f64 = weights.iter().sum();
    if total_weight <= 0.0 {
        return Some(filtered[0].clone());
    }

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_nanos() as u64 ^ d.as_secs())
        .unwrap_or(42);
    let mut x = nanos ^ 0x9E37_79B9_7F4A_7C15;
    x ^= x << 13;
    x ^= x >> 7;
    x ^= x << 17;
    let u = ((x % 1_000_000) as f64) / 1_000_000.0;

    let mut accum = 0.0;
    for (idx, w) in weights.iter().enumerate() {
        accum += w / total_weight;
        if u <= accum {
            return Some(filtered[idx].clone());
        }
    }

    Some((*filtered.last().unwrap()).clone())
}
