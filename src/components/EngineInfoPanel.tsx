import React, { useState } from "react";
import { Activity, RefreshCw, Terminal } from "lucide-react";
import { ELO_PRESETS, getDifficultyTier } from "../constants/themes";
import { tauriBridge } from "../services/tauriBridge";
import type { EnginePvLine, EngineStatus } from "../types/chess";
import { pvUciToSanList } from "../utils/chessHelpers";
import { formatEvalScore } from "./EvalBar";

interface EngineInfoPanelProps {
  status: EngineStatus;
  fen: string;
  lines: EnginePvLine[];
  matchStrengthMode?: "elo" | "max";
  matchElo?: number;
  onChangeStrength?: (mode: "elo" | "max", elo: number) => void;
  onRestartEngine: () => void;
}

function formatCompactNodes(nodes: number): string {
  if (nodes >= 1_000_000) return `${(nodes / 1_000_000).toFixed(1)}M`;
  if (nodes >= 1_000) return `${Math.round(nodes / 1_000)}k`;
  return String(nodes);
}

export const EngineInfoPanel: React.FC<EngineInfoPanelProps> = ({
  status,
  fen,
  lines,
  matchStrengthMode,
  matchElo,
  onChangeStrength,
  onRestartEngine,
}) => {
  const [showLogs, setShowLogs] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const top = lines[0];
  const sanPreview = top ? pvUciToSanList(fen, top.pvUci.slice(0, 8)) : [];
  const activeMode = matchStrengthMode ?? status.strengthMode;
  const activeElo = matchElo ?? status.elo;
  const tier = getDifficultyTier(activeMode, activeElo);
  const selectValue =
    activeMode === "max"
      ? "max"
      : ELO_PRESETS.includes(activeElo as (typeof ELO_PRESETS)[number])
        ? String(activeElo)
        : "custom";

  const handleToggleLogs = async () => {
    const next = !showLogs;
    setShowLogs(next);
    if (next) {
      const recent = await tauriBridge.engineGetLogs().catch(() => []);
      setLogs(recent.slice(-18));
    }
  };

  return (
    <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="h-3.5 w-3.5 text-emerald-400" />
          <span className="text-xs font-semibold text-[var(--cf-text-primary)]">
            {status.engineName || "Stockfish 19"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
              status.error
                ? "bg-rose-500/15 text-rose-400"
                : status.thinking
                  ? "bg-amber-500/15 text-amber-300"
                  : status.ready
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-slate-500/15 text-slate-400"
            }`}
          >
            {status.error
              ? "Error"
              : status.thinking
                ? "Searching"
                : status.ready
                  ? "Ready"
                  : "Standby"}
          </span>
          <button
            type="button"
            onClick={() => void handleToggleLogs()}
            title="Toggle Stockfish UCI diagnostics"
            className="rounded p-1 text-[var(--cf-text-muted)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
          >
            <Terminal className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRestartEngine}
            title="Restart Stockfish process"
            className="rounded p-1 text-[var(--cf-text-muted)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {onChangeStrength && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-[var(--cf-bg-elevated)] px-2.5 py-1.5">
          <span className="text-[11px] font-medium text-[var(--cf-text-secondary)]">
            Difficulty:{" "}
            <strong className="text-emerald-300">{tier.label}</strong>
          </span>
          <select
            aria-label="Match Engine Difficulty"
            value={selectValue}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "max") {
                onChangeStrength("max", activeElo);
              } else if (val !== "custom") {
                onChangeStrength("elo", Number(val));
              }
            }}
            className="rounded border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-2 py-0.5 text-[11px] font-medium text-[var(--cf-text-primary)] focus:border-emerald-500 focus:outline-none"
          >
            {selectValue === "custom" && (
              <option value="custom">{activeElo} Elo (Custom)</option>
            )}
            {ELO_PRESETS.map((p) => (
              <option key={String(p)} value={String(p)}>
                {p === "max"
                  ? "Maximum (Full)"
                  : `${p} Elo • ${getDifficultyTier("elo", p).label}`}
              </option>
            ))}
          </select>
        </div>
      )}

      {showLogs && (
        <div className="mt-2 max-h-28 overflow-y-auto rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-app)] p-2 font-mono text-[10px] leading-tight text-[var(--cf-text-secondary)]">
          {logs.length === 0 ? "No UCI log entries yet." : logs.join("\n")}
        </div>
      )}

      {status.error && (
        <p className="mt-2 rounded border border-rose-500/30 bg-rose-500/10 p-2 text-[11px] text-rose-300">
          {status.error}
        </p>
      )}

      <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
        <div className="rounded-lg bg-[var(--cf-bg-elevated)] px-1.5 py-1">
          <div className="text-[10px] text-[var(--cf-text-muted)]">Eval</div>
          <div className="font-mono text-xs font-bold text-[var(--cf-text-primary)] tabular-nums">
            {top ? formatEvalScore(top.scoreCp, top.scoreMate) : "—"}
          </div>
        </div>
        <div className="rounded-lg bg-[var(--cf-bg-elevated)] px-1.5 py-1">
          <div className="text-[10px] text-[var(--cf-text-muted)]">Depth</div>
          <div className="font-mono text-xs font-bold text-[var(--cf-text-primary)] tabular-nums">
            {top
              ? top.seldepth > top.depth
                ? `${top.depth}/${top.seldepth}`
                : top.depth
              : "—"}
          </div>
        </div>
        <div className="rounded-lg bg-[var(--cf-bg-elevated)] px-1.5 py-1">
          <div className="text-[10px] text-[var(--cf-text-muted)]">Nodes</div>
          <div
            className="font-mono text-[11px] font-semibold text-[var(--cf-text-secondary)] tabular-nums"
            title={
              top
                ? `${top.nodes.toLocaleString()} nodes @ ${Math.round(top.nps / 1000)}k n/s (${top.timeMs}ms)`
                : undefined
            }
          >
            {top ? formatCompactNodes(top.nodes) : "—"}
          </div>
        </div>
        <div className="rounded-lg bg-[var(--cf-bg-elevated)] px-1.5 py-1">
          <div className="text-[10px] text-[var(--cf-text-muted)]">Config</div>
          <div className="font-mono text-[11px] font-semibold text-[var(--cf-text-secondary)] tabular-nums">
            {status.threads}T/{status.hashMb}M
          </div>
        </div>
      </div>

      {top && (top.nps > 0 || top.timeMs > 0) && (
        <div className="mt-1.5 flex items-center justify-between px-0.5 font-mono text-[10px] text-[var(--cf-text-muted)] tabular-nums">
          <span>
            {top.nps > 0 ? `${Math.round(top.nps / 1000).toLocaleString()}k n/s` : "—"}
          </span>
          <span>
            {top.timeMs >= 1000
              ? `${(top.timeMs / 1000).toFixed(2)}s`
              : `${top.timeMs}ms`}
          </span>
        </div>
      )}

      {sanPreview.length > 0 && (
        <div className="mt-1.5 truncate rounded-lg bg-[var(--cf-bg-elevated)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--cf-text-secondary)]">
          {sanPreview.join(" ")}
        </div>
      )}
    </div>
  );
};
