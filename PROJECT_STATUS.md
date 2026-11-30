# ChessForge — Project Status

**Application:** ChessForge v1.0.0  
**Developer:** Rifat Bin Alam  
**Target Platform:** Windows 11 x64

## Phase Completion Matrix

| Phase | Scope | Status | Verification |
|---|---|---|---|
| **Phase 1** | Project Foundation & Architecture | Complete | React 19 + TypeScript + Vite + Tailwind CSS + Tauri 2 (`x86_64-pc-windows-gnu`) verified |
| **Phase 2** | Full Chessboard & Rules (`chess.js`) | Complete | Interactive drag-and-drop & click-to-move, promotion, castling, en passant, draw rules tested |
| **Phase 3** | Stockfish 19 Integration & Elo Controls | Complete | Official Stockfish 19 (`sf_19`) bundled; graduated 8-tier difficulty scaling (`Beginner`–`Maximum`), native clock/adaptive search, hardware-aware `Threads`/`Hash` auto-tuning, `Move Overhead` safety, clean UCI option resets |
| **Phase 4** | Game Modes & Monotonic Clocks | Complete | `WelcomeView` startup landing flow + guarded `PlayView` initialization; `vs_computer`, `training`, `free_practice`, `timed_practice`, `custom_fen`, presets + custom clocks tested |
| **Phase 5** | UI Polish, 6 Board Themes, 3 Piece Styles, Sound | Complete | Dark/Light themes, 6 board themes, 3 SVG piece sets, Web Audio sound effects implemented |
| **Phase 6** | SQLite Persistence, History & Statistics | Complete | Local `chessforge.db` (`rusqlite` bundled), History CRUD, legacy hardware settings upgrade, and Statistics verified |
| **Phase 7** | Multi-PV Analysis, Hints, FEN/PGN & Game Review | Complete | Deep Multi-PV analysis (2200ms / depth 24), Hints (1400ms / depth 20), Win%-based review, live UCI telemetry (`Depth/SelDepth`, `Nodes`, `NPS`, `Time`), mid-match strength switcher |
| **Phase 8** | Comprehensive Testing & Bug Fixing | Complete | 21/21 Vitest tests + 9/9 Rust/Stockfish/SQLite tests passing; verified WelcomeView startup, timed-game integer clock IPC across presets, New Match / History resume, and zero DB pollution on launch |
| **Phase 9** | Windows Release Build & NSIS Installer | Complete | Rebuilt `ChessForge.exe` & `ChessForge_1.0.0_x64-setup.exe` with `WelcomeView` startup screen, timed-game Stockfish clock fix, and Stockfish 19 bundle |

## Recent Fixes Summary

- **Startup Screen Fix — Root Cause & Resolution**: `App.tsx` previously defaulted to `activeTab = "play"` and unconditionally mounted `PlayView`, creating a synthetic default match in `useState` before async SQLite settings and `engineInit()` resolved, bypassing `engineNewGame()` synchronization and starting a match clock immediately on launch. Added `src/components/WelcomeView.tsx`, kept `PlayView` unmounted until a match starts or resumes, removed fallback match auto-creation inside `PlayView`, and mounted `NewGameModal` on open.
- **Timed-Game Engine Response Fix — Root Cause & Resolution**: `performance.now()` in WebView2 returns sub-millisecond floats, leaving the non-moving side's `whiteBaseMs`/`blackBaseMs` (and pause-adjusted clocks) as floating-point numbers; Tauri's `serde_json` deserialization into Rust `Option<u64>` rejected `engine_get_best_move` in timed games before Stockfish ran, whereas untimed games sent `null`. Normalized all clock state calculations and IPC `u64` fields to rounded integers in `PlayView.tsx` and `tauriBridge.ts`, verified across timed presets (`1+0` through `30+20`, White/Black, pause/resume, restart). *(Note: End-to-end automated mouse clicking inside the live WebView2 desktop window was not run externally; desktop behavior is verified via Vitest integration tests, Rust/Stockfish tests, and release executable startup verification.)*
