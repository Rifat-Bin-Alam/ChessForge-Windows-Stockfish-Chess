# Asset & Third-Party Licenses — ChessForge

ChessForge uses properly licensed open-source engines, libraries, and graphical assets bundled for completely offline operation.

## 1. Chess Engine

| Component | Source | Version | License | Bundled Location |
|---|---|---|---|---|
| **Stockfish** | [official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish) (`stockfish-windows-x86-64-universal.zip`) | Stockfish 19 (`sf_19`) with embedded `nn-1a298aa575a0.nnue` | **GNU General Public License v3.0 (GPL-3.0)** | `src-tauri/resources/stockfish/stockfish.exe` (`Copying.txt` included alongside binary) |

Stockfish executes strictly as an external child process communicating over standard input/output using the Universal Chess Interface (UCI) protocol.

---

## 2. Chess Piece SVG Assets

All 36 SVG piece files are bundled locally under `public/pieces/` (sourced from [lichess-org/lila](https://github.com/lichess-org/lila/blob/master/COPYING.md)):

| ChessForge Style | Original Set | Author | License | Directory |
|---|---|---|---|---|
| **Classic** | `cburnett` | Colin M.L. Burnett | **GPLv2+ / CC-BY-SA 3.0** | `public/pieces/classic/` |
| **Modern** | `chessnut` | Alexis Luengas | **Apache License 2.0** | `public/pieces/modern/` |
| **Minimal** | `firi` | James Faure | **Creative Commons Attribution 4.0 (CC BY 4.0)** | `public/pieces/minimal/` |

---

## 3. Sound Effects

- **Procedural Web Audio Synthesizer (`src/utils/sound.ts`)**: Original procedural synthesis created specifically for ChessForge by Rifat Bin Alam; zero external proprietary audio files are used.

---

## 4. Application Icon & Branding

- **ChessForge Shield/Knight Icon (`public/brand-icon.svg`, `src-tauri/icons/*`)**: Original vector artwork created for ChessForge.

---

## 5. Core Software Libraries

- **chess.js** — BSD-2-Clause License
- **React & React DOM** — MIT License
- **Lucide Icons (`lucide-react`)** — ISC License
- **Tailwind CSS** — MIT License
- **Tauri v2** — MIT / Apache-2.0 License
- **rusqlite (`bundled` SQLite)** — MIT License (SQLite itself is Public Domain)
- **Tokio, Serde, Chrono** — MIT / Apache-2.0 Licenses
