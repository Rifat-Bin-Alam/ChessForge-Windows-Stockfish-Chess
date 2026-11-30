import React, { useMemo, useState } from "react";
import { X } from "lucide-react";
import { ELO_PRESETS, getDifficultyTier, TIME_CONTROL_PRESETS } from "../constants/themes";
import type {
  AppSettings,
  GameMode,
  PlayerColorChoice,
  TimeControlConfig,
} from "../types/chess";
import { STANDARD_START_FEN, validateChessFen } from "../utils/chessHelpers";

export interface StartGameOptions {
  mode: GameMode;
  playerColor: PlayerColorChoice;
  engineMode: "elo" | "max" | "none";
  engineElo: number;
  timeControl: TimeControlConfig;
  initialFen: string;
  playVsEngineInCustomFen: boolean;
}

interface NewGameModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  initialMode?: GameMode;
  onStartGame: (options: StartGameOptions) => void;
}

const MODE_LIST: Array<{ id: GameMode; label: string; desc: string }> = [
  { id: "vs_computer", label: "vs Computer", desc: "Ranked-style Stockfish match" },
  { id: "training", label: "Training", desc: "Hints, takebacks & live eval" },
  { id: "free_practice", label: "Free Practice", desc: "Untimed local board exploration" },
  { id: "timed_practice", label: "Timed Practice", desc: "Local match with chess clocks" },
  { id: "custom_fen", label: "Custom FEN", desc: "Start from any valid position" },
];

export const NewGameModal: React.FC<NewGameModalProps> = ({
  open,
  onClose,
  settings,
  initialMode = "vs_computer",
  onStartGame,
}) => {
  const [mode, setMode] = useState<GameMode>(initialMode);
  const [playerColor, setPlayerColor] = useState<PlayerColorChoice>(
    settings.defaultColor
  );
  const [engineMode, setEngineMode] = useState<"elo" | "max">(
    settings.defaultEngineMode
  );
  const [engineElo, setEngineElo] = useState<number>(settings.defaultEngineElo);
  const [selectedTcId, setSelectedTcId] = useState<string>(
    settings.defaultTimeControlId
  );

  // Custom time controls
  const [whiteMin, setWhiteMin] = useState(10);
  const [whiteSec, setWhiteSec] = useState(0);
  const [blackMin, setBlackMin] = useState(10);
  const [blackSec, setBlackSec] = useState(0);
  const [incSec, setIncSec] = useState(0);
  const [delaySec, setDelaySec] = useState(0);

  // Custom FEN
  const [customFen, setCustomFen] = useState(STANDARD_START_FEN);
  const [playVsEngineInCustom, setPlayVsEngineInCustom] = useState(true);

  const fenValidation = useMemo(
    () => validateChessFen(customFen),
    [customFen]
  );

  if (!open) return null;

  const usesEngine =
    mode === "vs_computer" ||
    mode === "training" ||
    (mode === "custom_fen" && playVsEngineInCustom);

  const isTimedAllowed = mode !== "free_practice";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "custom_fen" && !fenValidation.ok) return;

    let tc: TimeControlConfig;
    if (!isTimedAllowed) {
      tc = TIME_CONTROL_PRESETS[0];
    } else if (selectedTcId === "custom") {
      const wMs = Math.max(1000, (whiteMin * 60 + whiteSec) * 1000);
      const bMs = Math.max(1000, (blackMin * 60 + blackSec) * 1000);
      const iMs = Math.max(0, incSec * 1000);
      const dMs = Math.max(0, delaySec * 1000);
      const wLbl = whiteSec === 0 ? `${whiteMin}m` : `${whiteMin}m${whiteSec}s`;
      const bLbl = blackSec === 0 ? `${blackMin}m` : `${blackMin}m${blackSec}s`;
      const label =
        wMs === bMs
          ? `${wLbl}${iMs > 0 ? ` + ${incSec}s` : ""}${dMs > 0 ? ` d${delaySec}s` : ""}`
          : `${wLbl}/${bLbl}${iMs > 0 ? ` +${incSec}s` : ""}`;
      tc = {
        id: "custom",
        label,
        untimed: false,
        whiteInitialMs: wMs,
        blackInitialMs: bMs,
        incrementMs: iMs,
        delayMs: dMs,
      };
    } else {
      tc =
        TIME_CONTROL_PRESETS.find((t) => t.id === selectedTcId) ??
        TIME_CONTROL_PRESETS[0];
    }

    onStartGame({
      mode,
      playerColor,
      engineMode: usesEngine ? engineMode : "none",
      engineElo: Math.max(100, Math.min(3190, engineElo)),
      timeControl: tc,
      initialFen:
        mode === "custom_fen" ? customFen.trim() : STANDARD_START_FEN,
      playVsEngineInCustomFen: playVsEngineInCustom,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--cf-border-strong)] bg-[var(--cf-bg-panel)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--cf-text-primary)]">
              New Match Setup
            </h2>
            <p className="text-xs text-[var(--cf-text-secondary)]">
              Configure mode, Stockfish strength, side, and time control
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 overflow-y-auto p-5">
          {/* Game Mode */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
              Game Mode
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {MODE_LIST.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    mode === m.id
                      ? "border-emerald-500/70 bg-emerald-500/12 text-[var(--cf-text-primary)]"
                      : "border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] text-[var(--cf-text-secondary)] hover:border-[var(--cf-border-strong)]"
                  }`}
                >
                  <div className="text-xs font-semibold">{m.label}</div>
                  <div className="mt-0.5 text-[11px] text-[var(--cf-text-muted)]">
                    {m.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Custom FEN section */}
          {mode === "custom_fen" && (
            <div className="space-y-2.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] p-3.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[var(--cf-text-secondary)]">
                  Starting FEN Position
                </label>
                <label className="flex items-center gap-2 text-xs text-[var(--cf-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={playVsEngineInCustom}
                    onChange={(e) => setPlayVsEngineInCustom(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  Play against Stockfish
                </label>
              </div>
              <input
                type="text"
                value={customFen}
                onChange={(e) => setCustomFen(e.target.value)}
                placeholder={STANDARD_START_FEN}
                className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-3 py-2 font-mono text-xs text-[var(--cf-text-primary)] focus:border-emerald-500 focus:outline-none"
              />
              {!fenValidation.ok && (
                <p className="text-xs text-rose-400">{fenValidation.error}</p>
              )}
            </div>
          )}

          {/* Color selection */}
          {usesEngine && (
            <div>
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
                Play As
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["white", "random", "black"] as PlayerColorChoice[]).map(
                  (c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPlayerColor(c)}
                      className={`rounded-lg border py-2 text-xs font-semibold capitalize transition ${
                        playerColor === c
                          ? "border-emerald-500/70 bg-emerald-500/15 text-emerald-300"
                          : "border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)]"
                      }`}
                    >
                      {c}
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          {/* Stockfish Strength */}
          {usesEngine && (
            <div className="space-y-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
                    Stockfish Strength
                  </span>
                  <p className="text-[11px] text-[var(--cf-text-muted)]">
                    {getDifficultyTier(engineMode, engineElo).description}
                  </p>
                </div>
                <span className="shrink-0 rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-300 tabular-nums">
                  {engineMode === "max"
                    ? "Maximum"
                    : `${getDifficultyTier("elo", engineElo).label} • ${engineElo}`}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ELO_PRESETS.map((preset) => {
                  const active =
                    preset === "max"
                      ? engineMode === "max"
                      : engineMode === "elo" && engineElo === preset;
                  return (
                    <button
                      key={String(preset)}
                      type="button"
                      onClick={() => {
                        if (preset === "max") {
                          setEngineMode("max");
                        } else {
                          setEngineMode("elo");
                          setEngineElo(preset);
                        }
                      }}
                      className={`rounded-md border px-2 py-1 text-xs font-medium tabular-nums transition ${
                        active
                          ? "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                          : "border-[var(--cf-border)] bg-[var(--cf-bg-panel)] text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)]"
                      }`}
                    >
                      {preset === "max" ? "Max" : preset}
                    </button>
                  );
                })}
              </div>

              {engineMode === "elo" && (
                <div className="flex items-center gap-3 pt-1">
                  <input
                    type="range"
                    min={100}
                    max={3190}
                    step={25}
                    value={engineElo}
                    onChange={(e) => setEngineElo(Number(e.target.value))}
                    className="flex-1 accent-emerald-500"
                  />
                  <input
                    type="number"
                    min={100}
                    max={3190}
                    value={engineElo}
                    onChange={(e) =>
                      setEngineElo(
                        Math.max(100, Math.min(3190, Number(e.target.value) || 100))
                      )
                    }
                    className="w-20 rounded-md border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-2 py-1 text-center font-mono text-xs text-[var(--cf-text-primary)]"
                  />
                </div>
              )}
            </div>
          )}

          {/* Time Control */}
          {isTimedAllowed && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
                Time Control
              </label>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {TIME_CONTROL_PRESETS.map((tc) => (
                  <button
                    key={tc.id}
                    type="button"
                    onClick={() => setSelectedTcId(tc.id)}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                      selectedTcId === tc.id
                        ? "border-emerald-500 bg-emerald-500/18 text-emerald-300"
                        : "border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)]"
                    }`}
                  >
                    {tc.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSelectedTcId("custom")}
                  className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                    selectedTcId === "custom"
                      ? "border-emerald-500 bg-emerald-500/18 text-emerald-300"
                      : "border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)]"
                  }`}
                >
                  Custom
                </button>
              </div>

              {selectedTcId === "custom" && (
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] p-3 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-[var(--cf-text-muted)]">White (min / sec)</span>
                    <div className="mt-1 flex gap-1">
                      <input
                        type="number"
                        min={0}
                        max={180}
                        value={whiteMin}
                        onChange={(e) => setWhiteMin(Math.max(0, Number(e.target.value)))}
                        className="w-full rounded border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-2 py-1"
                      />
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={whiteSec}
                        onChange={(e) =>
                          setWhiteSec(Math.max(0, Math.min(59, Number(e.target.value))))
                        }
                        className="w-full rounded border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-2 py-1"
                      />
                    </div>
                  </div>
                  <div>
                    <span className="text-[var(--cf-text-muted)]">Black (min / sec)</span>
                    <div className="mt-1 flex gap-1">
                      <input
                        type="number"
                        min={0}
                        max={180}
                        value={blackMin}
                        onChange={(e) => setBlackMin(Math.max(0, Number(e.target.value)))}
                        className="w-full rounded border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-2 py-1"
                      />
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={blackSec}
                        onChange={(e) =>
                          setBlackSec(Math.max(0, Math.min(59, Number(e.target.value))))
                        }
                        className="w-full rounded border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-2 py-1"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <span className="text-[var(--cf-text-muted)]">Inc (s)</span>
                      <input
                        type="number"
                        min={0}
                        max={120}
                        value={incSec}
                        onChange={(e) => setIncSec(Math.max(0, Number(e.target.value)))}
                        className="mt-1 w-full rounded border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-2 py-1"
                      />
                    </div>
                    <div className="flex-1">
                      <span className="text-[var(--cf-text-muted)]">Delay (s)</span>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={delaySec}
                        onChange={(e) => setDelaySec(Math.max(0, Number(e.target.value)))}
                        className="mt-1 w-full rounded border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-2 py-1"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[var(--cf-border)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--cf-border)] px-4 py-2 text-xs font-semibold text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mode === "custom_fen" && !fenValidation.ok}
              className="rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-50"
            >
              Start Match
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
