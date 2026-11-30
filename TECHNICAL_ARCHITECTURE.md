# Technical Architecture — ChessForge

## 1. High-Level Overview

ChessForge is structured as a two-layer local desktop application using **Tauri 2**:

```
┌────────────────────────────────────────────────────────────────┐
│                  Frontend (React 19 + TypeScript)              │
│  ┌───────────┐  ┌──────────────┐  ┌──────────┐  ┌───────────┐  │
│  │ PlayView  │  │ AnalysisView │  │ History  │  │ Settings  │  │
│  └─────┬─────┘  └──────┬───────┘  └────┬─────┘  └─────┬─────┘  │
│        └───────────────┴───────┬───────┴──────────────┘        │
│                    chess.js + soundEngine + tauriBridge        │
└────────────────────────────────┼───────────────────────────────┘
                                 │ Tauri IPC (invoke & events)
┌────────────────────────────────▼───────────────────────────────┐
│                     Rust Backend (src-tauri)                   │
│  ┌──────────────────────────┐  ┌────────────────────────────┐  │
│  │    StockfishManager      │  │      DatabaseManager       │  │
│  │  (Tokio async UCI actor) │  │   (rusqlite WAL SQLite)    │  │
│  └────────────┬─────────────┘  └──────────────┬─────────────┘  │
│               │ stdio (CREATE_NO_WINDOW)      │                │
│        stockfish.exe (SF 19)            chessforge.db          │
└────────────────────────────────────────────────────────────────┘
```

## 2. Frontend Modules (`src/`)

- `src/types/chess.ts`: Canonical TypeScript contracts shared across views and matching Rust serde camelCase payloads.
- `src/constants/themes.ts`: Six board theme palettes, three piece styles, Elo presets, time control presets, and default settings.
- `src/utils/chessHelpers.ts`: Pure `chess.js` wrappers for board square ordering, captured pieces/material calculation, FEN validation, PGN generation/parsing, SAN/UCI translation, terminal state detection, and clock formatting.
- `src/utils/gameReview.ts`: Genuine post-game move evaluation using Stockfish positional scores normalized via the Lichess Win% curve (`50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`), accuracy calculation, and move quality classification.
- `src/utils/sound.ts`: Zero-dependency Web Audio API procedural wooden piece & event sound synthesizer.
- `src/components/Chessboard.tsx`: Custom pointer-event drag-and-drop & click-to-move 8x8 board with SVG piece rendering, legal dots/rings, check radial glow, promotion picker popover, and SVG hint/analysis arrows.
- `src/components/PlayView.tsx`: Full game orchestration, generation-guarded Stockfish turn synchronization, monotonic `performance.now()` clock engine, undo/redo snapshots, pause/resume, draw/resign handling, and SQLite auto-saving.
- `src/components/AnalysisView.tsx`: Multi-PV Stockfish analyzer, free exploration + "Return to Original", FEN/PGN import/export, and full Game Review runner.
- `src/components/HistoryView.tsx`, `StatisticsView.tsx`, `SettingsView.tsx`, `AboutView.tsx`: Persistent SQLite history browser, live aggregated metrics, validated preferences, and hardware/license inspection.

## 3. Rust Backend Modules (`src-tauri/src/`)

- `src-tauri/src/models.rs`: Serde data structures (`EngineStatus`, `EnginePvLine`, `EngineMoveResponse`, `EngineAnalysisResponse`, `SavedGameRecord`, `SaveGamePayload`, `StatisticsOverview`, `AppSettings` with clamping validation, `SystemCapabilities`).
- `src-tauri/src/stockfish.rs`:
  - Resolves bundled `stockfish.exe` from Tauri `resource_dir`, executable directory, or Cargo manifest resources.
  - Spawns `tokio::process::Command` with `CREATE_NO_WINDOW` (`0x08000000`) to avoid flashing console windows on Windows.
  - Performs `uci` -> `uciok` and `isready` -> `readyok` handshakes with explicit timeouts.
  - Uses an atomic `generation` counter and `cancel_requested` flag so stale searches cancelled by Undo/Pause/New Game never bleed into newer board states.
  - Normalizes all UCI `score cp` and `score mate` values from side-to-move perspective into White's perspective.
  - Implements genuine strength scaling:
    - `max`: `UCI_LimitStrength = false`, `Skill Level = 20`.
    - `1320–3000 Elo`: `UCI_LimitStrength = true`, `UCI_Elo = elo`.
    - `100–1319 Elo`: `Skill Level` `0–4`, shallow depth `1–4`, `MultiPV = 8`, and Boltzmann softmax selection over centipawn loss.
- `src-tauri/src/db.rs`:
  - Opens `%APPDATA%\com.rifatbinalam.chessforge\chessforge.db` with `WAL` journal mode.
  - Maintains `games` and `settings` tables with indexed lookups and computes `StatisticsOverview` directly from stored game rows.
- `src-tauri/src/lib.rs`: Registers Tauri commands, manages `AppState`, queries Windows physical memory via `GlobalMemoryStatusEx`, and shuts down Stockfish cleanly on `RunEvent::Exit`.
