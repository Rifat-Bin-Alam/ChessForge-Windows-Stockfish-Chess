import React, { useMemo } from "react";
import { History, Microscope, Play, Settings, Swords } from "lucide-react";
import { BOARD_THEMES } from "../constants/themes";
import type {
  AppSettings,
  EngineStatus,
  PieceColor,
  PieceSymbol,
  SavedGameRecord,
} from "../types/chess";
import {
  getPieceAssetUrl,
  parsePgnToMoves,
  validateChessFen,
} from "../utils/chessHelpers";

interface WelcomeViewProps {
  settings: AppSettings;
  engineStatus: EngineStatus;
  games: SavedGameRecord[];
  onNewGame: () => void;
  onResumeGame: (game: SavedGameRecord) => void;
  onOpenHistory: () => void;
  onOpenAnalysis: () => void;
  onOpenSettings: () => void;
}

interface PreviewPiece {
  color: PieceColor;
  type: PieceSymbol;
}

const SHOWCASE_SQUARES: Array<{
  light: boolean;
  highlight?: boolean;
  piece?: PreviewPiece;
}> = [
  { light: true },
  { light: false, piece: { color: "b", type: "k" } },
  { light: true },
  { light: false, piece: { color: "b", type: "r" } },
  { light: false, piece: { color: "b", type: "p" } },
  { light: true, piece: { color: "b", type: "p" } },
  { light: false, highlight: true, piece: { color: "w", type: "n" } },
  { light: true },
  { light: true },
  { light: false, piece: { color: "w", type: "b" } },
  { light: true },
  { light: false, piece: { color: "w", type: "q" } },
  { light: false, piece: { color: "w", type: "p" } },
  { light: true },
  { light: false, piece: { color: "w", type: "k" } },
  { light: true },
];

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  settings,
  engineStatus,
  games,
  onNewGame,
  onResumeGame,
  onOpenHistory,
  onOpenAnalysis,
  onOpenSettings,
}) => {
  const theme = BOARD_THEMES[settings.boardTheme] ?? BOARD_THEMES.slate;

  const latestResumableGame = useMemo(() => {
    for (const g of games) {
      if (g.isFinished) continue;
      if (!validateChessFen(g.initialFen).ok) continue;
      if (g.pgn.trim() && !parsePgnToMoves(g.pgn).ok) continue;
      return g;
    }
    return null;
  }, [games]);

  return (
    <div
      className="relative flex h-full min-h-0 flex-1 items-center justify-center overflow-y-auto p-6 sm:p-10"
      data-testid="welcome-view"
    >
      {/* Subtle ambient background accent matching dark & light themes */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background:
            "radial-gradient(circle at 55% 42%, rgba(16, 185, 129, 0.08), transparent 58%)",
        }}
      />

      <div className="relative w-full max-w-3xl rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-7 shadow-2xl sm:p-10">
        <div className="grid items-center gap-8 md:grid-cols-[1.2fr_0.8fr] md:gap-10">
          {/* Left Hero Column */}
          <div className="flex flex-col items-start">
            <div className="flex items-center gap-3">
              <img
                src="/brand-icon.svg"
                alt=""
                aria-hidden="true"
                className="h-11 w-11 rounded-xl shadow-md ring-1 ring-emerald-500/25"
              />
              <div>
                <div className="text-base font-bold tracking-tight text-[var(--cf-text-primary)]">
                  ChessForge
                </div>
                <div className="text-[11px] text-[var(--cf-text-muted)]">
                  Desktop Chess Suite • by Rifat Bin Alam
                </div>
              </div>
            </div>

            <h1 className="mt-6 text-3xl font-bold tracking-tight text-[var(--cf-text-primary)] sm:text-4xl">
              Ready to play?
            </h1>

            <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--cf-text-secondary)]">
              Challenge Stockfish 19 offline, practice with custom clocks and
              positions, or study your games locally.
            </p>

            {/* Primary CTA */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onNewGame}
                className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
              >
                <Swords className="h-4 w-4" />
                New Game
              </button>

              {latestResumableGame && (
                <button
                  type="button"
                  onClick={() => onResumeGame(latestResumableGame)}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--cf-border-strong)] bg-[var(--cf-bg-elevated)] px-4 py-3 text-xs font-semibold text-[var(--cf-text-primary)] transition hover:bg-[var(--cf-bg-hover)]"
                  title={`${latestResumableGame.whiteName} vs ${latestResumableGame.blackName} (${latestResumableGame.moveCount} plies)`}
                >
                  <Play className="h-3.5 w-3.5 text-emerald-400" />
                  Resume Saved Match
                </button>
              )}
            </div>

            {/* Secondary Existing Navigation Actions */}
            <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[var(--cf-border)] pt-5 w-full">
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] transition hover:border-[var(--cf-border-strong)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
              >
                <History className="h-3.5 w-3.5 text-emerald-400" />
                Games History
              </button>
              <button
                type="button"
                onClick={onOpenAnalysis}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] transition hover:border-[var(--cf-border-strong)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
              >
                <Microscope className="h-3.5 w-3.5 text-emerald-400" />
                Analysis
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] transition hover:border-[var(--cf-border-strong)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
              >
                <Settings className="h-3.5 w-3.5 text-emerald-400" />
                Settings
              </button>
            </div>
          </div>

          {/* Right Decorative Chess Vignette (uses active board theme & piece set) */}
          <div
            aria-hidden="true"
            className="mx-auto flex w-full max-w-[264px] flex-col items-center gap-3"
          >
            <div
              className="grid aspect-square w-full grid-cols-4 grid-rows-4 overflow-hidden rounded-xl shadow-2xl"
              style={{ border: `3px solid ${theme.border}` }}
            >
              {SHOWCASE_SQUARES.map((sq, idx) => (
                <div
                  key={idx}
                  className="relative flex items-center justify-center"
                  style={{
                    backgroundColor: sq.light
                      ? theme.lightSquare
                      : theme.darkSquare,
                  }}
                >
                  {sq.highlight && (
                    <div
                      className="absolute inset-0"
                      style={{
                        backgroundColor: sq.light
                          ? theme.lastMoveLight
                          : theme.lastMoveDark,
                      }}
                    />
                  )}
                  {sq.piece && (
                    <img
                      src={getPieceAssetUrl(
                        settings.pieceStyle,
                        sq.piece.color,
                        sq.piece.type
                      )}
                      alt=""
                      draggable={false}
                      className="relative z-10 h-[82%] w-[82%] object-contain"
                      style={{
                        filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.42))",
                      }}
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 text-[11px] text-[var(--cf-text-muted)]">
              <span
                className={`h-2 w-2 rounded-full ${
                  engineStatus.error
                    ? "bg-rose-400"
                    : engineStatus.ready
                      ? "bg-emerald-400"
                      : "animate-pulse bg-amber-400"
                }`}
              />
              <span>
                {engineStatus.error
                  ? "Stockfish initialization issue"
                  : engineStatus.ready
                    ? `${engineStatus.engineName || "Stockfish 19"} ready offline`
                    : `Initializing ${engineStatus.engineName || "Stockfish 19"}...`}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
