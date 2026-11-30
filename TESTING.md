# Testing Report — ChessForge

## Automated Test Suites

### 1. Frontend & Chess Logic (`npm test` / Vitest + React Testing Library)
- **`src/utils/chessHelpers.test.ts` (5 tests)**
  - Legal moves, kingside castling, en passant capture, underpromotion (`Knight`), illegal move rejection.
  - Checkmate (Fool's mate), stalemate, insufficient material (`K+B vs K`), threefold repetition, and 50-move rule detection.
  - FEN validation (standard, empty, malformed) and UCI PV-to-SAN conversion.
  - PGN export and re-import round-trip integrity.
  - Captured material count, material advantage, flipped square ordering, and clock formatting (`mm:ss` and `<20s` tenths).
- **`src/utils/gameReview.test.ts` (2 tests)**
  - Centipawn and mate score to Win% sigmoid conversion.
  - Win%-loss classification thresholds (`best`, `excellent`, `good`, `inaccuracy`, `mistake`, `blunder`).
- **`src/components/Chessboard.test.tsx` (2 tests)**
  - Renders 64 squares with SVG piece graphics, executes click-to-move (`e2` -> `e4`).
  - Flips board orientation (`h1` at top-left) and opens promotion picker for pawn promotion (`a7` -> `a8` = Rook).
- **`src/components/PlayView.test.tsx` (2 tests)**
  - Free Practice move execution, board flip, Undo, Redo, Pause/Resume, and Resign flow.
  - Timed clock countdown, increment application (`+2s`), clock freeze while paused, and timeout game termination (`Time expired`).
- **`src/App.test.tsx` (1 test)**
  - Navigation across `Play`, `Analysis`, `Games History`, `Settings`, `About`, and New Match modal open/close.
- **`src/App.engineTurn.test.tsx` (1 test)**
  - Full `<StrictMode><App /></StrictMode>` simulation with `engine://status` (`thinking: true/false`) re-renders proving active Stockfish searches are not cancelled mid-flight across consecutive White/Black moves and Play As Black matches.

### 2. Backend, SQLite & Stockfish 19 Integration (`cargo test`)
- **`uci_info_normalizes_white_and_black_scores`**: Verifies UCI `info` parsing and White-perspective score normalization on both White and Black turns.
- **`low_elo_search_params_and_boltzmann_selection_work`**: Verifies `100–1319` Elo parameter scaling and MultiPV Boltzmann move selection.
- **`sqlite_crud_statistics_and_settings_validation`**: Tests real SQLite `games` and `settings` tables, CRUD operations, win/loss/draw/streak/checkmate/duration statistics aggregation, and resource settings clamping (`threads`, `hash_mb`, `elo`).
- **`stockfish_handles_missing_binary_error_cleanly`**: Confirms graceful error state if the Stockfish binary path is invalid.
- **`real_stockfish_engine_plays_strengths_cancels_and_shuts_down`**: Spawns bundled Stockfish 19, verifies `uciok`/`readyok`, queries moves at `400` Elo, `1600` Elo, and `Max` (including deterministic mate-in-1 detection `h5f7`), runs 3-PV analysis, tests mid-search `stop` cancellation, and verifies clean shutdown.

### 3. Windows Release Build & Installer Verification (`ChessForge_1.0.0_x64-setup.exe`)
- Built release binary `src-tauri/target/release/ChessForge.exe` (25,940,446 bytes) and NSIS installer `src-tauri/target/release/bundle/nsis/ChessForge_1.0.0_x64-setup.exe` (80,180,000+ bytes / 76.47 MiB).
- Performed silent end-to-end NSIS installation (`/S`) to a clean directory:
  - Verified bundled `ChessForge.exe`, `WebView2Loader.dll`, `uninstall.exe`, `resources/stockfish/stockfish.exe`, and `resources/stockfish/Copying.txt`.
  - Verified Desktop shortcut (`ChessForge.lnk`) creation.
  - Launched installed `ChessForge.exe` and verified after 5 seconds: process remained alive, bundled `stockfish.exe` child process spawned, and local SQLite database (`%APPDATA%\com.rifatbinalam.chessforge\chessforge.db`) was initialized.
  - Ran `uninstall.exe /S` and verified exit code `0` with complete removal of the installed directory and Desktop shortcut.
