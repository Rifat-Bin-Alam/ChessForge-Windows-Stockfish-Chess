# Contributing to ChessForge

Thank you for your interest in contributing to **ChessForge**.

## Development Prerequisites (Windows x64)

- **Node.js** 22+ and **npm** 10+
- **Rust** (`x86_64-pc-windows-gnu` with WinLibs MinGW-w64 GCC, or `x86_64-pc-windows-msvc`)
- Bundled Stockfish 19 binary at `src-tauri/resources/stockfish/stockfish.exe`

## Local Setup & Verification

```powershell
# 1. Install frontend dependencies
npm install

# 2. Run frontend unit & component tests (Vitest)
npm test

# 3. Run Rust, SQLite, and Stockfish integration tests
cd src-tauri
cargo test --bin chessforge
cd ..

# 4. Launch in development mode
npm run tauri dev
```

## Pull Request Guidelines

1. Keep changes focused and preserve existing offline-first behavior.
2. Ensure `npm test`, `npm run build`, and `cargo test --bin chessforge` pass before opening a pull request.
3. Do not commit generated binaries, `node_modules/`, `src-tauri/target/`, or local `.db` / `.log` files.
