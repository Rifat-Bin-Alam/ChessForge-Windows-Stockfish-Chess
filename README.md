# ChessForge — Offline Windows Chess Game Powered by Stockfish

[![Latest Release](https://img.shields.io/github/v/release/Rifat-Bin-Alam/ChessForge-Windows-Stockfish-Chess?label=Download&color=2ea44f)](https://github.com/Rifat-Bin-Alam/ChessForge-Windows-Stockfish-Chess/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078D6)](#system-requirements)
[![Engine](https://img.shields.io/badge/Engine-Stockfish%2019%20NNUE-1f2937)](#stockfish-19-ai--playing-strength)
[![Mode](https://img.shields.io/badge/Mode-100%25%20Offline-0f766e)](#installation)

**ChessForge** is a standalone offline desktop chess game and analysis suite for Windows, developed by **Rifat Bin Alam**. Powered by **Stockfish 19** (`UCI` with embedded NNUE evaluation), it lets you play chess against the computer at calibrated playing strengths, practice with precision chess clocks, analyze lines in multi-PV mode, and track your games locally with SQLite.

Once installed, ChessForge runs completely offline with no accounts, browser tabs, or internet connection required.

---

## Screenshots

### Active Match & Engine Telemetry
![ChessForge Gameplay](docs/screenshots/play-view.png)

### Match Setup (Game Modes, Difficulty & Time Controls)
![ChessForge New Match Setup](docs/screenshots/new-game-modal.png)

### Multi-PV Analysis & Game Review
![ChessForge Analysis Studio](docs/screenshots/analysis-view.png)

### Performance & Statistics Dashboard
![ChessForge Statistics Dashboard](docs/screenshots/statistics-view.png)

---

## Features

### Gameplay & Board Interaction

- **Welcome Screen & Clean Match Startup**: Launches into a focused welcome screen with quick access to **New Game**, saved-match continuation (when an unfinished game exists), **Games History**, **Analysis**, and **Settings**.
- **Interactive 8x8 Chessboard**: Smooth drag-and-drop and click-to-move controls backed by `chess.js`, legal move indicators, last-move highlights, check highlights, and an interactive pawn promotion picker.
- **Complete Chess Rules**: Enforces castling, en passant, pawn promotion, checkmate, stalemate, threefold repetition, insufficient material, and the 50-move rule.
- **Match Controls**: Supports Undo/Redo, move history scrubbing, captured-piece & material advantage tracking, board flip (`F`), Pause/Resume, Draw offers/claims, Resign, and in-match FEN copy/load.

### Stockfish 19 AI & Playing Strength

- **Bundled Stockfish 19 Engine**: Spawns the official Windows x64 Stockfish 19 executable (`stockfish.exe` with embedded `nn-1a298aa575a0.nnue`) asynchronously over stdio (`CREATE_NO_WINDOW`).
- **8-Tier Difficulty Scaling (`Beginner` to `Maximum`)**:
  - Presets from `400` to `2800` Elo plus `Max`, alongside a continuous `100`–`3190` Elo slider.
  - **Low Elo (`100–1319`)**: Calibrated `Skill Level` and `MultiPV` Boltzmann move selection for approachable beginner and casual play.
  - **High Elo (`1320–3190`)**: Native `UCI_LimitStrength` and `UCI_Elo` with adaptive clock-aware search budgets.
  - **Maximum**: Full unrestricted Stockfish strength (`UCI_LimitStrength = false`, `Skill Level = 20`, `MultiPV = 1`).
- **Hardware-Aware Defaults**: Automatically detects CPU cores and RAM to suggest optimal `Threads` and `Hash` settings while allowing manual override in Preferences.
- **Live Search Telemetry**: Displays live evaluation bar, score, `Depth / SelDepth`, nodes, nodes per second, search time, principal variation, optional UCI log inspection, and mid-match difficulty switching.

### Game Modes & Time Controls

- **5 Game Modes**: `vs Computer`, `Training` (hints & takebacks enabled), `Free Practice` (untimed local board), `Timed Practice` (two-player local clocks), and `Custom FEN`.
- **Side Selection**: Play as `White`, `Black`, or `Random`.
- **Time Controls**: `Untimed`, `1 min`, `2 min`, `3 min`, `3 + 2`, `5 min`, `5 + 3`, `10 min`, `10 + 5`, `15 min`, `15 + 10`, `30 min`, `30 + 20`, plus `Custom` clocks supporting asymmetric White/Black starting times, increment, and delay.

### Analysis Studio, Game History & Customization

- **Multi-PV Analysis & Game Review**: Inspect top-3 Stockfish variations, click continuations onto the board, toggle arrows/evaluation bar, explore side lines with **Return to Original**, and run full-game accuracy reviews (`Best`, `Excellent`, `Good`, `Inaccuracy`, `Mistake`, `Blunder`).
- **Local SQLite History & Statistics**: Stores games, PGNs, FENs, and user preferences in local SQLite (`chessforge.db`), with search/filtering, unfinished match **Resume**, native PGN import/export, and lifetime win-rate/streak/Elo statistics.
- **Themes & Sound**: `Dark Graphite` and `Light Studio` interface modes, 6 board themes (`Classic Wood`, `Tournament`, `Slate`, `Emerald`, `Midnight`, `Minimal`), 3 open-source SVG piece styles (`Classic`, `Modern`, `Minimal`), board scaling, and synthesized Web Audio sound effects.

---

## How to Use

1. Launch **ChessForge** to open the Welcome screen and click **New Game** (or **New Match** in the sidebar).
2. Choose a mode (e.g., `vs Computer` or `Training`), your side (`White`, `Black`, or `Random`), Stockfish strength (`400`–`3190` or `Max`), and a time control (`Untimed` or timed with optional increment/delay).
3. Play moves by dragging pieces or clicking source and destination squares; use **Pause**, **Undo**, **Flip** (`F`), **Hint**, **Save**, or **Analyze** at any time.
4. Visit **Games History** to resume saved unfinished games, export `.pgn` files, or open completed matches in **Analysis** for a move-by-move review.

---

## System Requirements

| Requirement | Details |
|---|---|
| **Operating System** | Windows 11 x64 (or Windows 10 x64 with Microsoft Edge WebView2 Runtime) |
| **Architecture** | x86_64 (64-bit Windows) |
| **Network** | Offline after installation (no internet connection required) |

---

## Installation

Download pre-built Windows x64 binaries from the [**GitHub Releases**](https://github.com/Rifat-Bin-Alam/ChessForge-Windows-Stockfish-Chess/releases/latest) page.

### Option 1: Windows Setup Installer (Recommended)

1. Download **`ChessForge_1.0.0_x64-setup.exe`** from the [Latest Release](https://github.com/Rifat-Bin-Alam/ChessForge-Windows-Stockfish-Chess/releases/latest).
2. Double-click the installer to run the **ChessForge Setup Wizard** (no administrator privileges required; automatically installs Microsoft Edge WebView2 on Windows 10 if needed).
   - *Windows SmartScreen note*: Because this is an independent open-source release without a paid code-signing certificate, Windows Defender SmartScreen may display *"Windows protected your PC"*. Click **More info** -> **Run anyway**, or verify the file against `SHA256SUMS.txt` first.
3. Launch **ChessForge** from the **Start Menu (`ChessForge`)** or your **Desktop** shortcut.
4. To uninstall cleanly at any time, open **Windows Settings -> Apps -> Installed apps -> ChessForge -> Uninstall**.

### Option 2: PowerShell Quick Setup (Auto-Download + SHA-256 Verification)

Run this single command in Windows PowerShell to fetch the latest installer from GitHub Releases, verify its SHA-256 checksum against `SHA256SUMS.txt`, and launch the setup wizard:

```powershell
irm https://raw.githubusercontent.com/Rifat-Bin-Alam/ChessForge-Windows-Stockfish-Chess/main/install.ps1 | iex
```

For unattended silent installation, download `install.ps1` and run `.\install.ps1 -Silent`.

### Option 3: Portable ZIP (No Installation Required)

1. Download **`ChessForge_1.0.0_x64-portable.zip`** from the [Latest Release](https://github.com/Rifat-Bin-Alam/ChessForge-Windows-Stockfish-Chess/releases/latest).
2. Extract the entire archive to any folder (keep `ChessForge.exe`, `WebView2Loader.dll`, and `resources/stockfish/stockfish.exe` with `Copying.txt` together).
3. Double-click **`ChessForge.exe`** to play immediately.

### Verify Download Integrity (SHA-256)

Every release includes a `SHA256SUMS.txt` file. Verify your download in PowerShell:

```powershell
Get-FileHash .\ChessForge_1.0.0_x64-setup.exe -Algorithm SHA256
```

Compare the output hash with the matching entry in `SHA256SUMS.txt` on the Releases page.

---

## Building from Source

### Prerequisites

- **Node.js** 22+ and **npm** 10+
- **Rust** toolchain (`x86_64-pc-windows-gnu` with WinLibs MinGW-w64 GCC, or `x86_64-pc-windows-msvc`)
- Bundled Stockfish 19 binary at `src-tauri/resources/stockfish/stockfish.exe` (included in repository)

### Build & Test Commands

```powershell
# 1. Install frontend dependencies
npm install

# 2. Run frontend unit and component tests (Vitest)
npm test

# 3. Build TypeScript & Vite production assets
npm run build

# 4. Run Rust backend, SQLite, and Stockfish integration tests
cd src-tauri
cargo test --bin chessforge
cd ..

# 5. Launch desktop app in development mode
npm run tauri dev

# 6. Build release executable and NSIS Windows installer
npm run tauri build

# 7. Full release package (tests + NSIS setup installer + Portable ZIP + SHA256SUMS.txt)
npm run package:release
```

Release artifacts are output to `src-tauri/target/release/ChessForge.exe`, `src-tauri/target/release/bundle/nsis/ChessForge_1.0.0_x64-setup.exe`, and (when using `npm run package:release`) `release-artifacts/` (`ChessForge_1.0.0_x64-setup.exe`, `ChessForge_1.0.0_x64-portable.zip`, and `SHA256SUMS.txt`).

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Desktop Shell & Backend** | Tauri 2, Rust, Tokio (async UCI process manager), `rusqlite` (bundled SQLite) |
| **Chess Engine** | Stockfish 19 (`UCI` protocol with embedded NNUE) |
| **Frontend UI** | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons |
| **Chess Rules & Review** | `chess.js`, PGN/FEN utilities, Win%-based accuracy analyzer |
| **Testing** | Vitest, React Testing Library, `cargo test` |

---

## Project Documentation

- [Technical Architecture](TECHNICAL_ARCHITECTURE.md)
- [Testing Report](TESTING.md)
- [Changelog](CHANGELOG.md)
- [Project Status](PROJECT_STATUS.md)
- [Asset & Third-Party Licenses](ASSET_LICENSES.md)
- [Contributing Guidelines](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)

---

## Stockfish Distribution & Licensing

ChessForge executes the official **Stockfish 19** binary ([official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish)) as an external UCI child process over standard I/O. Stockfish is licensed under the **GNU General Public License v3.0 (GPL-3.0)**, and its verbatim license document is included alongside the executable at [src-tauri/resources/stockfish/Copying.txt](src-tauri/resources/stockfish/Copying.txt) (and bundled in packaged Windows releases).

Licenses and attributions for the bundled SVG piece sets (`cburnett`, `chessnut`, `firi`) and frontend/Rust libraries are detailed in [ASSET_LICENSES.md](ASSET_LICENSES.md).

---

## Contributing

Contributions are welcome. Please review [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request and ensure `npm test`, `npm run build`, and `cargo test --bin chessforge` pass locally.

---

## Developer

**Developed by Rifat Bin Alam**

- **Portfolio**: [rifat-bin-alam.vercel.app](https://rifat-bin-alam.vercel.app/)
- **GitHub**: [@Rifat-Bin-Alam](https://github.com/Rifat-Bin-Alam)
- **LinkedIn**: [linkedin.com/in/rifat-bin-alam](https://www.linkedin.com/in/rifat-bin-alam/)
