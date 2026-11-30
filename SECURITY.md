# Security Policy

## Architecture & Privacy

ChessForge runs **100% offline** after installation:
- Game history and preferences are stored locally in SQLite (`chessforge.db`).
- Chess analysis and opponent moves are computed locally by the bundled Stockfish 19 UCI process.
- No telemetry, analytics, or external API calls are performed.

## Reporting a Vulnerability

If you discover a security issue in ChessForge, please report it privately rather than opening a public issue:

- **GitHub**: Use **Security -> Advisories -> Report a vulnerability** on the repository.
- **Email**: Contact **Rifat Bin Alam** at `rifat5566123@gmail.com`.

Please include steps to reproduce the issue and your Windows version.
