import React from "react";
import { Cpu, Pause, User } from "lucide-react";
import type { PieceColor, PieceStyleId, PieceSymbol } from "../types/chess";
import { formatClockMs } from "../utils/chessHelpers";
import { CapturedPiecesStrip } from "./CapturedPiecesStrip";

interface PlayerCardProps {
  name: string;
  subtitle?: string;
  color: PieceColor;
  isEngine: boolean;
  isActiveTurn: boolean;
  isThinking?: boolean;
  isPaused?: boolean;
  untimed: boolean;
  remainingMs: number;
  incrementMs?: number;
  delayMs?: number;
  capturedPieces: PieceSymbol[];
  capturedPieceColor: PieceColor;
  pieceStyle: PieceStyleId;
  materialAdvantage: number;
  isWinner?: boolean;
}

export const PlayerCard: React.FC<PlayerCardProps> = ({
  name,
  subtitle,
  color,
  isEngine,
  isActiveTurn,
  isThinking = false,
  isPaused = false,
  untimed,
  remainingMs,
  incrementMs = 0,
  delayMs = 0,
  capturedPieces,
  capturedPieceColor,
  pieceStyle,
  materialAdvantage,
  isWinner = false,
}) => {
  const isLow = !untimed && remainingMs > 0 && remainingMs < 20_000;
  const isFlagged = !untimed && remainingMs <= 0;

  return (
    <div
      className={`flex items-center justify-between rounded-xl border px-3.5 py-2 transition-colors ${
        isWinner
          ? "border-emerald-500/70 bg-emerald-500/10"
          : isActiveTurn
            ? "border-[var(--cf-border-strong)] bg-[var(--cf-bg-panel)]"
            : "border-[var(--cf-border)] bg-[var(--cf-bg-panel)]/80"
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
            color === "w"
              ? "border-slate-300/30 bg-slate-100 text-slate-900"
              : "border-slate-600 bg-slate-800 text-slate-100"
          }`}
        >
          {isEngine ? <Cpu className="h-4 w-4" /> : <User className="h-4 w-4" />}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-[var(--cf-text-primary)]">
              {name}
            </span>
            {subtitle && (
              <span className="rounded bg-[var(--cf-bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--cf-text-secondary)]">
                {subtitle}
              </span>
            )}
            {isThinking && (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                Thinking
              </span>
            )}
            {isWinner && (
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                Winner
              </span>
            )}
          </div>

          <div className="mt-0.5">
            <CapturedPiecesStrip
              capturedPieces={capturedPieces}
              capturedPieceColor={capturedPieceColor}
              pieceStyle={pieceStyle}
              materialAdvantage={materialAdvantage}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {!untimed && (incrementMs > 0 || delayMs > 0) && (
          <span className="hidden rounded border border-[var(--cf-border)] px-1.5 py-0.5 text-[10px] text-[var(--cf-text-muted)] sm:inline-block">
            {incrementMs > 0 ? `+${Math.round(incrementMs / 1000)}s` : ""}
            {incrementMs > 0 && delayMs > 0 ? " " : ""}
            {delayMs > 0 ? `d${Math.round(delayMs / 1000)}s` : ""}
          </span>
        )}

        <div
          className={`flex min-w-[96px] items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-base font-bold tabular-nums transition-colors ${
            untimed
              ? "border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] text-[var(--cf-text-secondary)]"
              : isFlagged
                ? "border-rose-500/70 bg-rose-500/15 text-rose-400"
                : isPaused && isActiveTurn
                  ? "border-amber-500/50 bg-amber-500/10 text-amber-300"
                  : isActiveTurn
                    ? isLow
                      ? "border-rose-500/70 bg-rose-500/15 text-rose-300"
                      : "border-emerald-500/60 bg-emerald-500/12 text-emerald-300"
                    : "border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] text-[var(--cf-text-secondary)]"
          }`}
          data-testid={`clock-${color}`}
        >
          {isPaused && isActiveTurn && <Pause className="h-3.5 w-3.5" />}
          {untimed ? "Untimed" : formatClockMs(remainingMs)}
        </div>
      </div>
    </div>
  );
};
