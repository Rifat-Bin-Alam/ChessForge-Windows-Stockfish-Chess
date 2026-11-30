// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    chessforge_lib::run()
}

#[cfg(test)]
mod tests {
    use chessforge_lib::db::DatabaseManager;
    use chessforge_lib::models::{
        recommended_hash_mb_for_ram, recommended_threads_for_cpus, AppSettings, SaveGamePayload,
    };
    use chessforge_lib::stockfish::{
        build_uci_position_command, low_elo_search_params, parse_uci_info_line,
        plan_best_move_search, resolve_difficulty_profile, resolve_stockfish_path,
        select_calibrated_low_elo_move, SearchClockOptions, StockfishManager,
        STANDARD_START_FEN,
    };
    use chrono::Utc;
    use std::path::PathBuf;
    use std::sync::Arc;
    use std::time::Duration;

    #[test]
    fn uci_position_commands_include_move_history() {
        assert_eq!(
            build_uci_position_command(STANDARD_START_FEN, Some(STANDARD_START_FEN), Some(&[])),
            "position startpos"
        );
        assert_eq!(
            build_uci_position_command(
                "fen",
                Some(STANDARD_START_FEN),
                Some(&["e2e4".into(), "e7e5".into()])
            ),
            "position startpos moves e2e4 e7e5"
        );
        let custom_fen = "4k3/P7/8/8/8/8/8/4K3 w - - 0 1";
        assert_eq!(
            build_uci_position_command(custom_fen, Some(custom_fen), Some(&["a7a8q".into()])),
            "position fen 4k3/P7/8/8/8/8/8/4K3 w - - 0 1 moves a7a8q"
        );
    }

    #[test]
    fn uci_info_normalizes_white_and_black_scores() {
        let white_line =
            "info depth 12 seldepth 16 multipv 1 score cp 85 nodes 12000 nps 500000 time 24 pv e2e4 e7e5";
        let parsed_w = parse_uci_info_line(white_line, false).unwrap();
        assert_eq!(parsed_w.score_cp, Some(85));
        assert_eq!(parsed_w.depth, 12);

        let black_line =
            "info depth 10 seldepth 14 multipv 2 score mate 3 nodes 8000 nps 400000 time 20 pv d8h4 g2g3";
        let parsed_b = parse_uci_info_line(black_line, true).unwrap();
        assert_eq!(parsed_b.score_mate, Some(-3));
    }

    #[test]
    fn low_elo_search_params_and_boltzmann_selection_work() {
        let (s1, d1, _) = low_elo_search_params(400);
        let (s2, d2, _) = low_elo_search_params(1000);
        let (s3, d3, _) = low_elo_search_params(1200);
        assert!(d1 <= d2 && d2 <= d3);
        assert!(s1 <= s2 && s2 <= s3);

        let lines = vec![
            parse_uci_info_line("info depth 2 multipv 1 score cp 50 pv e2e4", false).unwrap(),
            parse_uci_info_line("info depth 2 multipv 2 score cp -400 pv g2g4", false).unwrap(),
        ];
        let picked = select_calibrated_low_elo_move(&lines, 1200, false).unwrap();
        assert!(!picked.pv_uci.is_empty());
    }

    #[test]
    fn sqlite_crud_statistics_and_settings_validation() {
        let temp_path = std::env::temp_dir().join(format!(
            "chessforge_test_{}.db",
            Utc::now().timestamp_nanos_opt().unwrap_or(1)
        ));
        let db = DatabaseManager::open(temp_path.clone()).unwrap();

        let make_game = |id: &str,
                         res: &str,
                         reason: &str,
                         dur: i64,
                         tc: &str,
                         elo: Option<i32>,
                         pcolor: &str,
                         moves: i32| SaveGamePayload {
            id: id.into(),
            mode: "vs_computer".into(),
            pgn: "1. e4 e5 *".into(),
            initial_fen: STANDARD_START_FEN.into(),
            final_fen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2".into(),
            result: res.into(),
            result_reason: reason.into(),
            is_finished: res != "*",
            duration_ms: dur,
            time_control_label: tc.into(),
            time_control_json: "{}".into(),
            engine_elo: elo,
            engine_mode: "elo".into(),
            player_color: pcolor.into(),
            white_name: "Player".into(),
            black_name: "Stockfish".into(),
            move_count: moves,
        };

        db.save_game(make_game("g1", "1-0", "checkmate", 40_000, "10 min", Some(800), "white", 12))
            .unwrap();
        db.save_game(make_game("g2", "0-1", "checkmate", 60_000, "5 + 3", Some(1600), "white", 34))
            .unwrap();
        db.save_game(make_game("g3", "1/2-1/2", "stalemate", 20_000, "5 + 3", Some(1200), "black", 50))
            .unwrap();
        db.save_game(make_game("g4", "*", "in_progress", 10_000, "Untimed", Some(1000), "white", 4))
            .unwrap();

        let stats = db.get_statistics().unwrap();
        assert_eq!(stats.total_games, 4);
        assert_eq!(stats.finished_games, 3);
        assert_eq!(stats.wins, 1);
        assert_eq!(stats.losses, 1);
        assert_eq!(stats.draws, 1);
        assert_eq!(stats.checkmates_delivered, 1);
        assert_eq!(stats.checkmates_suffered, 1);
        assert_eq!(stats.longest_game_moves, 50);
        assert_eq!(stats.longest_game_duration_ms, 60_000);
        assert_eq!(stats.average_duration_ms, 40_000);
        assert_eq!(stats.by_time_control.len(), 2);

        let mut s = AppSettings::default();
        s.engine_threads = 999;
        s.engine_hash_mb = 99999;
        s.default_engine_elo = 50;
        let saved = db.save_settings(s, 8).unwrap();
        assert_eq!(saved.engine_threads, 8);
        assert_eq!(saved.engine_hash_mb, 2048);
        assert_eq!(saved.default_engine_elo, 100);

        for id in ["g1", "g2", "g3", "g4"] {
            assert!(db.delete_game(id).unwrap());
        }
        assert_eq!(db.list_games(None).unwrap().len(), 0);
        let _ = std::fs::remove_file(temp_path);
    }

    #[tokio::test]
    async fn stockfish_handles_missing_binary_error_cleanly() {
        let mgr = StockfishManager::new(PathBuf::from("Z:\\nonexistent\\stockfish.exe"), None);
        let res = mgr.init().await;
        assert!(res.is_err());
        assert!(!mgr.status().await.ready);
        assert!(mgr.status().await.error.is_some());
        assert!(!mgr.recent_logs().await.is_empty());
    }

    #[tokio::test]
    async fn real_stockfish_engine_full_lifecycle_and_scenarios() {
        let sf_path =
            resolve_stockfish_path(None).expect("Stockfish binary should exist in resources");
        let mgr = Arc::new(StockfishManager::new(sf_path, None));

        let status = mgr.init().await.expect("Stockfish should init cleanly");
        assert!(status.ready);
        assert!(status.engine_name.contains("Stockfish"));

        // 1. Player Black: Stockfish plays White first from startpos
        let first_white = mgr
            .get_best_move(
                STANDARD_START_FEN.into(),
                Some(STANDARD_START_FEN.into()),
                Some(vec![]),
                Some("elo".into()),
                Some(1200),
                Some(150),
            )
            .await
            .expect("White opening move should succeed");
        assert!(!first_white.cancelled);
        assert!(first_white.best_move.len() >= 4);

        // 2. Player White: plays e2e4, Stockfish plays Black response, then consecutive moves
        mgr.new_game().await.expect("ucinewgame should succeed");
        let after_e4_fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
        let black_reply_1 = mgr
            .get_best_move(
                after_e4_fen.into(),
                Some(STANDARD_START_FEN.into()),
                Some(vec!["e2e4".into()]),
                Some("elo".into()),
                Some(1200),
                Some(180),
            )
            .await
            .expect("Black reply to e4 should succeed");
        assert!(!black_reply_1.cancelled);
        assert!(black_reply_1.best_move.len() >= 4);

        // Consecutive move 2 after e2e4 <reply> g1f3
        let black_reply_2 = mgr
            .get_best_move(
                "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2".into(),
                Some(STANDARD_START_FEN.into()),
                Some(vec!["e2e4".into(), "e7e5".into(), "g1f3".into()]),
                Some("elo".into()),
                Some(800),
                Some(180),
            )
            .await
            .expect("Consecutive move at 800 Elo should succeed");
        assert!(!black_reply_2.cancelled);
        assert!(black_reply_2.best_move.len() >= 4);

        // 3. Different Elo settings & reconfiguring Threads/Hash mid-session
        mgr.configure(4, 64, "elo".into(), 1800)
            .await
            .expect("Reconfigure threads/hash should succeed");
        let elo_1800 = mgr
            .get_best_move(
                STANDARD_START_FEN.into(),
                Some(STANDARD_START_FEN.into()),
                Some(vec!["d2d4".into()]),
                Some("elo".into()),
                Some(1800),
                Some(200),
            )
            .await
            .expect("1800 Elo after settings change should succeed");
        assert!(!elo_1800.cancelled);

        // 4. Tactical mate-in-1 detection at Max strength
        let mate_in_one_fen =
            "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";
        let max_move = mgr
            .get_best_move(
                mate_in_one_fen.into(),
                None,
                None,
                Some("max".into()),
                None,
                Some(250),
            )
            .await
            .expect("Max search should find mate in 1");
        assert_eq!(max_move.best_move, "h5f7");

        // 5. MultiPV analysis
        let analysis = mgr
            .analyze_position(STANDARD_START_FEN.into(), Some(250), Some(10), Some(3))
            .await
            .expect("Analysis should succeed");
        assert!(!analysis.cancelled);
        assert!(!analysis.lines.is_empty());

        // 6. Instant search cancellation without waiting for movetime
        let mgr_clone = Arc::clone(&mgr);
        let search_task = tokio::spawn(async move {
            mgr_clone
                .get_best_move(
                    STANDARD_START_FEN.into(),
                    Some(STANDARD_START_FEN.into()),
                    Some(vec![]),
                    Some("max".into()),
                    None,
                    Some(8000),
                )
                .await
        });
        tokio::time::sleep(Duration::from_millis(120)).await;
        mgr.request_stop().await;
        let cancelled_res = search_task
            .await
            .unwrap()
            .expect("Cancelled search should resolve cleanly");
        assert!(cancelled_res.cancelled);

        // Verify diagnostic logs captured commands & bestmoves
        let logs = mgr.recent_logs().await;
        assert!(logs.iter().any(|l| l.contains("uciok")));
        assert!(logs.iter().any(|l| l.contains("position startpos")));
        assert!(logs.iter().any(|l| l.contains("bestmove")));

        mgr.shutdown().await.expect("Shutdown should succeed");
        assert!(!mgr.status().await.ready);
    }

    #[test]
    fn difficulty_profiles_and_hardware_scaling_work_properly() {
        assert_eq!(recommended_threads_for_cpus(1), 1);
        assert_eq!(recommended_threads_for_cpus(4), 3);
        assert_eq!(recommended_threads_for_cpus(8), 6);
        assert_eq!(recommended_threads_for_cpus(12), 8);
        assert_eq!(recommended_hash_mb_for_ram(2048), 64);
        assert_eq!(recommended_hash_mb_for_ram(8192), 256);
        assert_eq!(recommended_hash_mb_for_ram(16384), 512);

        let beg = resolve_difficulty_profile("elo", 400);
        let easy = resolve_difficulty_profile("elo", 800);
        let mid = resolve_difficulty_profile("elo", 1200);
        let adv = resolve_difficulty_profile("elo", 1600);
        let exp = resolve_difficulty_profile("elo", 2000);
        let mas = resolve_difficulty_profile("elo", 2400);
        let gm = resolve_difficulty_profile("elo", 2800);
        let max = resolve_difficulty_profile("max", 1200);

        assert_eq!(beg.tier_name, "Beginner");
        assert_eq!(easy.tier_name, "Easy");
        assert_eq!(mid.tier_name, "Intermediate");
        assert_eq!(adv.tier_name, "Advanced");
        assert_eq!(exp.tier_name, "Expert");
        assert_eq!(mas.tier_name, "Master");
        assert_eq!(gm.tier_name, "Grandmaster");
        assert_eq!(max.tier_name, "Maximum");

        assert!(beg.is_low_elo_calibrated && mid.is_low_elo_calibrated);
        assert!(!adv.is_low_elo_calibrated && adv.limit_strength);
        assert!(!max.limit_strength);
        assert_eq!(max.skill_level, 20);
        assert_eq!(max.multipv, 1);
        assert!(max.depth_limit.is_none());
        assert!(max.threads_cap.is_none());

        // Custom tactical FEN at Max (untimed) must receive full adaptive wtime/btime budget
        let shirov_fen = "8/8/4kpp1/3p1b2/p6P/2B5/6P1/6K1 b - - 2 47";
        let max_plan = plan_best_move_search(
            shirov_fen,
            Some(shirov_fen),
            Some(&[]),
            "max",
            2800,
            8,
            None,
            &SearchClockOptions {
                untimed: Some(true),
                ..Default::default()
            },
        );
        assert_eq!(max_plan.effective_threads, 8);
        assert!(max_plan.go_command.starts_with("go wtime 55000 btime 55000"));

        // Low-clock timed safety guard prevents flagging
        let low_clock = plan_best_move_search(
            shirov_fen,
            None,
            None,
            "max",
            2800,
            8,
            None,
            &SearchClockOptions {
                untimed: Some(false),
                wtime_ms: Some(15_000),
                btime_ms: Some(2_000),
                winc_ms: Some(0),
                binc_ms: Some(0),
                depth_limit: None,
            },
        );
        assert!(low_clock.go_command.contains("btime 1700"));
        assert!(low_clock.soft_stop_after_ms.unwrap() <= 1400);
    }

    #[test]
    fn hardware_legacy_db_settings_upgrade_preserves_explicit_user_choice() {
        let temp_path = std::env::temp_dir().join(format!(
            "chessforge_hw_test_{}.db",
            Utc::now().timestamp_nanos_opt().unwrap_or(1)
        ));
        let db = DatabaseManager::open(temp_path.clone()).unwrap();

        // Simulate legacy v1.0.0 settings saved with hardware_tuned = false and (2T, 128M)
        let mut legacy = AppSettings::default();
        legacy.engine_threads = 2;
        legacy.engine_hash_mb = 128;
        legacy.hardware_tuned = false;
        let legacy_json = serde_json::to_string(&legacy).unwrap();
        {
            // Write raw legacy JSON without calling save_settings (which marks hardware_tuned = true)
            let conn = rusqlite::Connection::open(&temp_path).unwrap();
            conn.execute(
                "INSERT INTO settings (key, value_json, updated_at) VALUES ('app_settings', ?1, '2026-01-01T00:00:00Z')",
                rusqlite::params![legacy_json],
            )
            .unwrap();
        }

        // Loading on a 12-CPU / 16GB machine upgrades once cleanly
        let upgraded = db.get_settings_for_hardware(12, 16384).unwrap();
        assert_eq!(upgraded.engine_threads, 8);
        assert_eq!(upgraded.engine_hash_mb, 512);
        assert!(upgraded.hardware_tuned);

        // If user explicitly chooses 2 threads & 64 MB later, DB preserves that explicit choice
        let mut manual = upgraded.clone();
        manual.engine_threads = 2;
        manual.engine_hash_mb = 64;
        db.save_settings(manual, 12).unwrap();
        let reloaded = db.get_settings_for_hardware(12, 16384).unwrap();
        assert_eq!(reloaded.engine_threads, 2);
        assert_eq!(reloaded.engine_hash_mb, 64);

        let _ = std::fs::remove_file(temp_path);
    }

    #[tokio::test]
    async fn real_stockfish_max_strength_solves_deep_tactics_and_endgames() {
        let sf_path =
            resolve_stockfish_path(None).expect("Stockfish binary should exist in resources");
        let mgr = Arc::new(StockfishManager::new(sf_path, None));
        mgr.init().await.expect("Stockfish should init cleanly");

        let cpus = std::thread::available_parallelism()
            .map(|p| p.get() as u32)
            .unwrap_or(4)
            .clamp(1, 32);
        let rec_threads = recommended_threads_for_cpus(cpus);
        mgr.configure(rec_threads, 256, "elo".into(), 400)
            .await
            .expect("Configure should succeed");

        // 1. Start with Beginner (400 Elo) -> verify shallow 1-thread mode works
        let beginner_move = mgr
            .get_best_move_with_options(
                STANDARD_START_FEN.into(),
                Some(STANDARD_START_FEN.into()),
                Some(vec!["e2e4".into()]),
                Some("elo".into()),
                Some(400),
                None,
                SearchClockOptions {
                    untimed: Some(true),
                    ..Default::default()
                },
            )
            .await
            .expect("Beginner search should succeed");
        assert!(beginner_move.depth <= 3);

        // 2. Switch from Beginner directly to Maximum -> must reset options, restore threads,
        //    use genuine deep search (not 600ms), and solve Shirov's famous 47...Bh3!! tactic!
        mgr.new_game().await.expect("ucinewgame should succeed");
        let shirov_fen = "8/8/4kpp1/3p1b2/p6P/2B5/6P1/6K1 b - - 2 47";
        let shirov_res = mgr
            .get_best_move_with_options(
                shirov_fen.into(),
                Some(shirov_fen.into()),
                Some(vec![]),
                Some("max".into()),
                None,
                None,
                SearchClockOptions {
                    untimed: Some(true),
                    ..Default::default()
                },
            )
            .await
            .expect("Maximum search on Shirov puzzle should succeed");
        assert!(!shirov_res.cancelled);
        assert_eq!(
            shirov_res.best_move, "f5h3",
            "Max strength must find winning 47...Bh3!! (got {}, d={}, n={}, time={}ms)",
            shirov_res.best_move, shirov_res.depth, shirov_res.nodes, shirov_res.time_ms
        );
        assert!(shirov_res.depth >= 26);

        // 3. Forced Mate-in-2 (WAC.001) at Maximum: native clock finds immediate mate without fake delay
        let wac1_fen = "2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1";
        let wac1_res = mgr
            .get_best_move_with_options(
                wac1_fen.into(),
                Some(wac1_fen.into()),
                Some(vec![]),
                Some("max".into()),
                None,
                None,
                SearchClockOptions {
                    untimed: Some(true),
                    ..Default::default()
                },
            )
            .await
            .expect("Maximum search on WAC.001 should succeed");
        assert_eq!(wac1_res.best_move, "g3g6");
        assert_eq!(wac1_res.score_mate, Some(2));
        assert!(
            wac1_res.time_ms < 2500,
            "Immediate forced mate should not have artificial delay (took {}ms)",
            wac1_res.time_ms
        );

        // 4. Saavedra Endgame study (must reach deep depth & find c6c7)
        let saavedra_fen = "8/8/1KP5/3r4/8/8/8/k7 w - - 0 1";
        let saavedra_res = mgr
            .get_best_move_with_options(
                saavedra_fen.into(),
                Some(saavedra_fen.into()),
                Some(vec![]),
                Some("max".into()),
                None,
                None,
                SearchClockOptions {
                    untimed: Some(true),
                    ..Default::default()
                },
            )
            .await
            .expect("Saavedra endgame search should succeed");
        assert_eq!(saavedra_res.best_move, "c6c7");
        assert!(
            saavedra_res.depth >= 18 && saavedra_res.nodes >= 5_000_000,
            "Saavedra should run a deep multi-million-node search (got d={}, n={}, t={}ms, cp={:?}, mate={:?})",
            saavedra_res.depth,
            saavedra_res.nodes,
            saavedra_res.time_ms,
            saavedra_res.score_cp,
            saavedra_res.score_mate
        );
        assert!(
            saavedra_res.score_cp.unwrap_or(0) >= 600 || saavedra_res.score_mate.is_some(),
            "Saavedra search should prove decisive winning advantage (got cp={:?}, mate={:?})",
            saavedra_res.score_cp,
            saavedra_res.score_mate
        );

        // 5. Timed low-clock scramble test (2.5s left -> finishes well within clock!)
        let timed_res = mgr
            .get_best_move_with_options(
                STANDARD_START_FEN.into(),
                Some(STANDARD_START_FEN.into()),
                Some(vec!["e2e4".into(), "e7e5".into(), "g1f3".into(), "b8c6".into(), "f1b5".into(), "a7a6".into()]),
                Some("max".into()),
                None,
                None,
                SearchClockOptions {
                    untimed: Some(false),
                    wtime_ms: Some(2500),
                    btime_ms: Some(18000),
                    winc_ms: Some(0),
                    binc_ms: Some(0),
                    depth_limit: None,
                },
            )
            .await
            .expect("Low-clock timed search should succeed");
        assert!(!timed_res.best_move.is_empty());
        assert!(timed_res.time_ms < 2000);

        mgr.shutdown().await.expect("Shutdown should succeed");
    }
}
