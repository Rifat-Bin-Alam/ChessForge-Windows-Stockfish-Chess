# Changelog

All notable changes to **ChessForge** are documented in this file.

## [1.0.0] - 2026-11-30

### Added
- **Phase 1 — Foundation**: Initialized Tauri 2 + React 19 + TypeScript + Vite + Tailwind CSS v4 project structure, custom ChessForge SVG/ICO branding, and Windows x64 GNU/MinGW-w64 + Rust toolchain.
- **Phase 2 — Chessboard & Rules**: Implemented interactive 8x8 board with drag-and-drop & click-to-move, legal move dots/rings, last-move & check highlights, promotion picker, castling, en passant, draw detection (stalemate, threefold repetition, insufficient material, 50-move rule), undo/redo, move history navigation, captured pieces/material advantage, FEN copy/load/validation, and PGN export/import.
- **Phase 3 — Stockfish 19 Integration**: Integrated official Stockfish 19 Windows x64 Universal (`stockfish.exe` with embedded NNUE) via async Tokio UCI manager with search cancellation, restart recovery, timeout handling, thread/hash configuration, and real strength controls (`400`–`2800`, `Max`, and custom `100`–`3000` Elo).
- **Phase 4 — Game Modes & Clocks**: Added `vs Computer`, `Training`, `Free Practice`, `Timed Practice`, and `Custom FEN` modes; `White`/`Black`/`Random` color choice; all time presets (`Untimed` through `30+20`) plus asymmetric custom clocks with increment & delay backed by monotonic `performance.now()` delta tracking.
- **Phase 5 — UI, Themes & Sound**: Designed dark graphite & optional light studio UI with 6 board themes, 3 SVG piece styles, collapsible navigation sidebar, responsive board scaling, and toggleable Web Audio API chess sounds.
- **Phase 6 — SQLite Persistence & Statistics**: Built `rusqlite` local database storing games & validated settings; implemented History browser (search, filter, resume, replay, PGN export, delete) and real aggregated Statistics dashboard.
- **Phase 7 — Analysis & Game Review**: Implemented multi-PV live Stockfish analysis studio, evaluation bar, clickable continuation lines, hint arrows, free board exploration with "Return to Original", and full Win%-based Game Review with move quality classification and accuracy metrics.
- **Phase 8 — Testing & Fixes**: Added Vitest + Testing Library unit/component suites and Rust/Stockfish/SQLite integration tests; fixed `jsdom` `PointerEvent`/`scrollIntoView` guards, synchronous New Match / Undo resets, custom FEN already-terminal handling, and Black move-1 undo safeguard.
- **Phase 9 — Windows Packaging**: Configured release build and NSIS installer with bundled Stockfish 19 and icons.

### Fixed (Post-Release Engine Turn Reliability)
- **Root-Cause Engine Cancellation Fix**: Memoized `PlayView` callbacks in `src/App.tsx` and stabilized `PlayView`'s Stockfish turn `useEffect` via `commitMoveRef` in `src/components/PlayView.tsx` so `"engine://status"` (`thinking: true/false`) re-renders from the Rust backend no longer recreate callbacks and cancel active Stockfish searches mid-flight.
- **Full UCI Move History & Non-Blocking Stop**: Updated `StockfishManager` in `src-tauri/src/stockfish.rs` to separate `stdin` from the search reader lock (allowing instant non-blocking `stop` commands) and send full `position startpos moves ...` / `position fen ... moves ...` history.
- **Diagnostics & Error Visibility**: Added ring-buffered & file-persisted (`engine.log`) UCI diagnostics (`engine_get_logs` command + collapsible terminal toggle in `EngineInfoPanel.tsx`) and explicit invalid-move/IPC error notices in `PlayView.tsx`.

### Improved (Engine Strength, Search Quality & High-ELO Intelligence)
- **Eliminated Search Time Starvation**: Replaced the hardcoded `360ms`–`600ms` fixed `movetime` caps in `src/components/PlayView.tsx` and `src-tauri/src/stockfish.rs` with graduated, clock-aware search planning (`plan_best_move_search`) passing genuine `wtime`/`btime`/`winc`/`binc` budgets for `1320+` Elo and `Maximum` difficulty so Stockfish natively allocates deeper search time on complex middlegames, sacrifices, and endgames while playing forced mates immediately.
- **Graduated 8-Tier Difficulty System (`Beginner` -> `Maximum`)**: Added `resolve_difficulty_profile` (Rust) and `getDifficultyTier` (`src/constants/themes.ts`) scaling UCI `Skill Level`, `UCI_LimitStrength`, `UCI_Elo` (`1320`–`3190`), `MultiPV`, depth limits, thread caps (`1T` for `< 1320`, full configured threads for `>= 1320`/`Maximum`), and search budgets across `Beginner`, `Easy`, `Intermediate`, `Advanced`, `Expert`, `Master`, `Grandmaster`, and `Maximum`.
- **Unrestricted Maximum Difficulty & Option Hygiene**: At `Maximum`, strictly sets `Skill Level = 20`, `UCI_LimitStrength = false`, `MultiPV = 1` in conflict-free order, clears stale transposition table state (`Clear Hash`) when switching difficulty profiles, keeps TT warm across same-difficulty moves, and configures `Move Overhead = 100` to protect timed play.
- **Hardware-Aware Optimization**: Added CPU/RAM detection helpers (`recommended_threads_for_cpus`, `recommended_hash_mb_for_ram`) in `src-tauri/src/models.rs`, automatic one-time upgrade of legacy `(2T, 128MB)` DB settings in `src-tauri/src/db.rs` while preserving explicit user overrides, and a one-click `Auto` hardware tuning action in `SettingsView.tsx`.
- **Live Telemetry, Hints & Analysis Depth**: Streamed live PV updates (`Depth/SelDepth`, `Nodes`, `NPS`, `Time`) in `EngineInfoPanel.tsx` during engine turns, added an in-panel mid-match difficulty selector, and increased Hint (`1400ms` / depth `20`) and Analysis (`2200ms` / depth `24`) search limits.
