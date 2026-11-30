import React, { useEffect, useRef } from "react";
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import type { MoveQuality, RecordedMove, ReviewedMove } from "../types/chess";

interface MoveHistoryPanelProps {
  moves: RecordedMove[];
  viewPly: number; // 0 = initial, moves.length = latest
  onSelectPly: (ply: number) => void;
  reviewedMoves?: ReviewedMove[];
  onReturnToLive?: () => void;
}

const QUALITY_DOT: Record<MoveQuality, string> = {
  best: "bg-emerald-400",
  excellent: "bg-teal-400",
  good: "bg-sky-400",
  book: "bg-slate-400",
  inaccuracy: "bg-amber-400",
  mistake: "bg-orange-500",
  blunder: "bg-rose-500",
};

export const MoveHistoryPanel: React.FC<MoveHistoryPanelProps> = ({
  moves,
  viewPly,
  onSelectPly,
  reviewedMoves,
  onReturnToLive,
}) => {
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [viewPly]);

  const reviewByPly = new Map<number, ReviewedMove>();
  if (reviewedMoves) {
    for (const r of reviewedMoves) {
      reviewByPly.set(r.ply, r);
    }
  }

  const rows: Array<{
    moveNumber: number;
    white?: RecordedMove;
    black?: RecordedMove;
  }> = [];

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (i === 0 || m.color === "w") {
      rows.push({
        moveNumber: m.moveNumber,
        white: m.color === "w" ? m : undefined,
        black: m.color === "b" ? m : undefined,
      });
    } else {
      const last = rows[rows.length - 1];
      if (last && !last.black) {
        last.black = m;
      } else {
        rows.push({ moveNumber: m.moveNumber, black: m });
      }
    }
  }

  const isViewingHistory = viewPly < moves.length;

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)]">
      <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-3.5 py-2.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
          Move History
        </span>
        <span className="text-xs text-[var(--cf-text-muted)] tabular-nums">
          {moves.length} {moves.length === 1 ? "ply" : "plies"}
        </span>
      </div>

      {isViewingHistory && (
        <div className="flex items-center justify-between border-b border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300">
          <span>
            Viewing ply {viewPly} / {moves.length}
          </span>
          {onReturnToLive && (
            <button
              type="button"
              onClick={onReturnToLive}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium hover:bg-amber-500/20"
            >
              <RotateCcw className="h-3 w-3" />
              Live
            </button>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {rows.length === 0 ? (
          <div className="flex h-full min-h-[120px] items-center justify-center text-xs text-[var(--cf-text-muted)]">
            No moves played yet.
          </div>
        ) : (
          <div className="space-y-0.5 text-sm">
            {rows.map((row, idx) => (
              <div
                key={`${row.moveNumber}-${idx}`}
                className="grid grid-cols-[36px_1fr_1fr] items-center gap-1 rounded px-1 py-0.5 hover:bg-[var(--cf-bg-elevated)]/60"
              >
                <span className="text-right pr-2 font-mono text-xs text-[var(--cf-text-muted)] tabular-nums">
                  {row.moveNumber}.
                </span>

                {row.white ? (
                  <button
                    ref={viewPly === row.white.ply ? activeRef : undefined}
                    type="button"
                    onClick={() => onSelectPly(row.white!.ply)}
                    className={`flex items-center justify-between rounded px-2 py-1 text-left font-mono text-xs transition-colors ${
                      viewPly === row.white.ply
                        ? "bg-emerald-500/20 font-semibold text-emerald-300 ring-1 ring-emerald-500/40"
                        : "text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-hover)]"
                    }`}
                  >
                    <span>{row.white.san}</span>
                    {reviewByPly.get(row.white.ply) && (
                      <span
                        className={`h-2 w-2 rounded-full ${
                          QUALITY_DOT[reviewByPly.get(row.white.ply)!.quality]
                        }`}
                        title={reviewByPly.get(row.white.ply)!.quality}
                      />
                    )}
                  </button>
                ) : (
                  <span className="px-2 py-1 font-mono text-xs text-[var(--cf-text-muted)]">
                    ...
                  </span>
                )}

                {row.black ? (
                  <button
                    ref={viewPly === row.black.ply ? activeRef : undefined}
                    type="button"
                    onClick={() => onSelectPly(row.black!.ply)}
                    className={`flex items-center justify-between rounded px-2 py-1 text-left font-mono text-xs transition-colors ${
                      viewPly === row.black.ply
                        ? "bg-emerald-500/20 font-semibold text-emerald-300 ring-1 ring-emerald-500/40"
                        : "text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-hover)]"
                    }`}
                  >
                    <span>{row.black.san}</span>
                    {reviewByPly.get(row.black.ply) && (
                      <span
                        className={`h-2 w-2 rounded-full ${
                          QUALITY_DOT[reviewByPly.get(row.black.ply)!.quality]
                        }`}
                        title={reviewByPly.get(row.black.ply)!.quality}
                      />
                    )}
                  </button>
                ) : (
                  <span />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Transport Bar */}
      <div className="grid grid-cols-4 gap-1 border-t border-[var(--cf-border)] p-1.5">
        <button
          type="button"
          onClick={() => onSelectPly(0)}
          disabled={viewPly <= 0}
          title="First position (Home)"
          className="flex items-center justify-center rounded-md py-1.5 text-[var(--cf-text-secondary)] transition hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)] disabled:opacity-35"
        >
          <ChevronFirst className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onSelectPly(Math.max(0, viewPly - 1))}
          disabled={viewPly <= 0}
          title="Previous move (Left Arrow)"
          className="flex items-center justify-center rounded-md py-1.5 text-[var(--cf-text-secondary)] transition hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)] disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onSelectPly(Math.min(moves.length, viewPly + 1))}
          disabled={viewPly >= moves.length}
          title="Next move (Right Arrow)"
          className="flex items-center justify-center rounded-md py-1.5 text-[var(--cf-text-secondary)] transition hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)] disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onSelectPly(moves.length)}
          disabled={viewPly >= moves.length}
          title="Latest position (End)"
          className="flex items-center justify-center rounded-md py-1.5 text-[var(--cf-text-secondary)] transition hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)] disabled:opacity-35"
        >
          <ChevronLast className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
