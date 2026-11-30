import React, { useMemo, useState } from "react";
import {
  Download,
  Microscope,
  Play,
  Search,
  Trash2,
} from "lucide-react";
import type { SavedGameRecord } from "../types/chess";
import { formatDurationCompact } from "../utils/chessHelpers";

interface HistoryViewProps {
  games: SavedGameRecord[];
  onReplayInAnalysis: (game: SavedGameRecord) => void;
  onResumeGame: (game: SavedGameRecord) => void;
  onExportPgn: (game: SavedGameRecord) => void;
  onDeleteGame: (id: string) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  games,
  onReplayInAnalysis,
  onResumeGame,
  onExportPgn,
  onDeleteGame,
}) => {
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<string>("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return games.filter((g) => {
      if (filterMode === "unfinished" && g.isFinished) return false;
      if (filterMode === "finished" && !g.isFinished) return false;
      if (
        filterMode !== "all" &&
        filterMode !== "unfinished" &&
        filterMode !== "finished" &&
        g.mode !== filterMode
      ) {
        return false;
      }
      if (!q) return true;
      return (
        g.whiteName.toLowerCase().includes(q) ||
        g.blackName.toLowerCase().includes(q) ||
        g.resultReason.toLowerCase().includes(q) ||
        g.timeControlLabel.toLowerCase().includes(q) ||
        g.pgn.toLowerCase().includes(q)
      );
    });
  }, [games, search, filterMode]);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--cf-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--cf-text-primary)]">
            Saved Games History
          </h1>
          <p className="text-xs text-[var(--cf-text-secondary)]">
            Stored locally in SQLite • Replay, analyze, resume, or export PGN
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search players, moves, mode..."
              className="w-56 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] py-1.5 pr-3 pl-8 text-xs text-[var(--cf-text-primary)] focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <select
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value)}
            className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] px-2.5 py-1.5 text-xs text-[var(--cf-text-primary)] focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All Games</option>
            <option value="finished">Completed</option>
            <option value="unfinished">In Progress</option>
            <option value="vs_computer">vs Computer</option>
            <option value="training">Training</option>
            <option value="free_practice">Free Practice</option>
            <option value="timed_practice">Timed Practice</option>
            <option value="custom_fen">Custom FEN</option>
          </select>
        </div>
      </div>

      <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--cf-border)] text-center">
            <p className="text-sm font-medium text-[var(--cf-text-secondary)]">
              No saved games match your filter
            </p>
            <p className="mt-1 text-xs text-[var(--cf-text-muted)]">
              Play a match or save a game in progress to see it recorded here.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((game) => {
              const dateLabel = new Date(game.createdAt).toLocaleString();
              return (
                <div
                  key={game.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] px-4 py-3 transition hover:border-[var(--cf-border-strong)]"
                >
                  <div className="min-w-[260px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--cf-text-primary)]">
                        {game.whiteName} vs {game.blackName}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-xs font-bold ${
                          game.result === "*"
                            ? "bg-amber-500/15 text-amber-300"
                            : game.result === "1/2-1/2"
                              ? "bg-slate-500/20 text-slate-300"
                              : "bg-emerald-500/15 text-emerald-300"
                        }`}
                      >
                        {game.result}
                      </span>
                      <span className="rounded bg-[var(--cf-bg-elevated)] px-2 py-0.5 text-[11px] capitalize text-[var(--cf-text-secondary)]">
                        {game.resultReason.replace(/_/g, " ")}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--cf-text-muted)]">
                      <span className="capitalize">
                        {game.mode.replace(/_/g, " ")}
                      </span>
                      <span>• {game.timeControlLabel}</span>
                      <span>• {game.moveCount} plies</span>
                      <span>• {formatDurationCompact(game.durationMs)}</span>
                      <span>• {dateLabel}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!game.isFinished && (
                      <button
                        type="button"
                        onClick={() => onResumeGame(game)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Resume
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onReplayInAnalysis(game)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-hover)]"
                    >
                      <Microscope className="h-3.5 w-3.5 text-emerald-400" />
                      Replay & Analyze
                    </button>
                    <button
                      type="button"
                      onClick={() => onExportPgn(game)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      PGN
                    </button>
                    {confirmDeleteId === game.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteGame(game.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(game.id)}
                        title="Delete game"
                        className="rounded-lg border border-[var(--cf-border)] p-1.5 text-[var(--cf-text-muted)] hover:border-rose-500/50 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
