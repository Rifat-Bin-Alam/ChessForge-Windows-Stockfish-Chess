import React from "react";
import { Award, Clock, Flame, Swords, Trophy } from "lucide-react";
import type { SavedGameRecord, StatisticsOverview } from "../types/chess";
import { formatDurationCompact } from "../utils/chessHelpers";

interface StatisticsViewProps {
  stats: StatisticsOverview | null;
  onOpenGame: (game: SavedGameRecord) => void;
}

export const StatisticsView: React.FC<StatisticsViewProps> = ({
  stats,
  onOpenGame,
}) => {
  if (!stats) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-sm text-[var(--cf-text-secondary)]">
        Loading local statistics...
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6">
      <div className="border-b border-[var(--cf-border)] pb-4">
        <h1 className="text-xl font-semibold text-[var(--cf-text-primary)]">
          Performance & Statistics
        </h1>
        <p className="text-xs text-[var(--cf-text-secondary)]">
          Computed dynamically from your saved SQLite match records
        </p>
      </div>

      {/* Primary KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          icon={<Trophy className="h-4 w-4 text-emerald-400" />}
          label="Total Games"
          value={String(stats.totalGames)}
          sub={`${stats.finishedGames} completed`}
        />
        <StatCard
          icon={<Award className="h-4 w-4 text-emerald-400" />}
          label="Win Rate"
          value={`${stats.winRate.toFixed(1)}%`}
          sub={`${stats.wins}W / ${stats.draws}D / ${stats.losses}L`}
        />
        <StatCard
          icon={<Flame className="h-4 w-4 text-amber-400" />}
          label="Best Win Streak"
          value={String(stats.bestWinStreak)}
          sub={`Current streak: ${stats.currentWinStreak}`}
        />
        <StatCard
          icon={<Swords className="h-4 w-4 text-sky-400" />}
          label="Checkmates"
          value={`${stats.checkmatesDelivered} / ${stats.checkmatesSuffered}`}
          sub="Delivered / Suffered"
        />
        <StatCard
          icon={<Clock className="h-4 w-4 text-slate-400" />}
          label="Avg Duration"
          value={formatDurationCompact(stats.averageDurationMs)}
          sub={`Longest: ${stats.longestGameMoves} plies (${formatDurationCompact(
            stats.longestGameDurationMs
          )})`}
        />
      </div>

      {/* Breakdown Tables */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* By Engine Elo */}
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-4">
          <h2 className="text-sm font-semibold text-[var(--cf-text-primary)]">
            Results by Stockfish Strength
          </h2>
          {stats.byElo.length === 0 ? (
            <p className="mt-4 text-xs text-[var(--cf-text-muted)]">
              No completed games against Stockfish recorded yet.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {stats.byElo.map((row) => (
                <div key={row.bucket} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--cf-text-primary)]">
                      {row.bucket}
                    </span>
                    <span className="font-mono text-[var(--cf-text-secondary)] tabular-nums">
                      {row.wins}W-{row.draws}D-{row.losses}L ({row.winRate.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--cf-bg-elevated)]">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${Math.min(100, row.winRate)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* By Time Control */}
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-4">
          <h2 className="text-sm font-semibold text-[var(--cf-text-primary)]">
            Games by Time Control
          </h2>
          {stats.byTimeControl.length === 0 ? (
            <p className="mt-4 text-xs text-[var(--cf-text-muted)]">
              No completed timed or untimed matches recorded yet.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-[var(--cf-border)]">
              {stats.byTimeControl.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between py-2 text-xs"
                >
                  <span className="font-semibold text-[var(--cf-text-primary)]">
                    {row.label}
                  </span>
                  <div className="flex items-center gap-3 font-mono text-[var(--cf-text-secondary)] tabular-nums">
                    <span>{row.games} games</span>
                    <span className="text-emerald-400">{row.wins}W</span>
                    <span>{row.draws}D</span>
                    <span className="text-rose-400">{row.losses}L</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Games */}
      <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-4">
        <h2 className="text-sm font-semibold text-[var(--cf-text-primary)]">
          Recent Matches
        </h2>
        {stats.recentGames.length === 0 ? (
          <p className="mt-3 text-xs text-[var(--cf-text-muted)]">
            Your recent matches will appear here once played or saved.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-[var(--cf-border)]">
            {stats.recentGames.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onOpenGame(g)}
                className="flex w-full items-center justify-between py-2 text-left text-xs transition hover:bg-[var(--cf-bg-elevated)]/60"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-bold text-emerald-300">
                    {g.result}
                  </span>
                  <span className="font-medium text-[var(--cf-text-primary)]">
                    {g.whiteName} vs {g.blackName}
                  </span>
                  <span className="rounded bg-[var(--cf-bg-elevated)] px-1.5 py-0.5 text-[10px] capitalize text-[var(--cf-text-muted)]">
                    {g.resultReason.replace(/_/g, " ")}
                  </span>
                </div>
                <span className="text-[var(--cf-text-muted)]">
                  {g.timeControlLabel} • {g.moveCount} plies
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const StatCard: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}> = ({ icon, label, value, sub }) => (
  <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-4">
    <div className="flex items-center justify-between">
      <span className="text-xs font-medium text-[var(--cf-text-secondary)]">
        {label}
      </span>
      {icon}
    </div>
    <div className="mt-2 font-mono text-2xl font-bold text-[var(--cf-text-primary)] tabular-nums">
      {value}
    </div>
    <div className="mt-1 text-[11px] text-[var(--cf-text-muted)]">{sub}</div>
  </div>
);
