import React, { useEffect, useState } from "react";
import { Check, RotateCcw, Volume2 } from "lucide-react";
import {
  BOARD_THEMES,
  DEFAULT_SETTINGS,
  ELO_PRESETS,
  PIECE_STYLES,
  TIME_CONTROL_PRESETS,
  getDifficultyTier,
} from "../constants/themes";
import type {
  AppSettings,
  BoardThemeId,
  PieceStyleId,
  PlayerColorChoice,
  SystemCapabilities,
} from "../types/chess";
import { getPieceAssetUrl } from "../utils/chessHelpers";
import { soundEngine } from "../utils/sound";

interface SettingsViewProps {
  settings: AppSettings;
  capabilities: SystemCapabilities | null;
  onSaveSettings: (next: AppSettings) => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  capabilities,
  onSaveSettings,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const maxThreads = Math.max(1, capabilities?.logicalCpus ?? 8);
  const maxHashMb = Math.min(
    2048,
    Math.max(128, Math.floor((capabilities?.totalMemoryMb ?? 8192) * 0.35))
  );
  const recThreads = capabilities?.recommendedThreads ?? DEFAULT_SETTINGS.engineThreads;
  const recHashMb = capabilities?.recommendedHashMb ?? DEFAULT_SETTINGS.engineHashMb;

  const commit = async (next: AppSettings) => {
    const validated: AppSettings = {
      ...next,
      boardScale: Math.max(75, Math.min(115, next.boardScale)),
      defaultEngineElo: Math.max(100, Math.min(3190, next.defaultEngineElo)),
      engineThreads: Math.max(1, Math.min(maxThreads, next.engineThreads)),
      engineHashMb: Math.max(16, Math.min(maxHashMb, next.engineHashMb)),
      soundVolume: Math.max(0, Math.min(100, next.soundVolume)),
    };
    setDraft(validated);
    await onSaveSettings(validated);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1200);
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6">
      <div className="flex items-center justify-between border-b border-[var(--cf-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--cf-text-primary)]">
            Preferences & Engine Settings
          </h1>
          <p className="text-xs text-[var(--cf-text-secondary)]">
            Persisted automatically to local SQLite storage
          </p>
        </div>

        <div className="flex items-center gap-2">
          {savedToast && (
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
              <Check className="h-3.5 w-3.5" />
              Saved
            </span>
          )}
          <button
            type="button"
            onClick={() =>
              void commit({
                ...DEFAULT_SETTINGS,
                engineThreads: recThreads,
                engineHashMb: recHashMb,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] px-3 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Appearance */}
      <section className="space-y-4 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
          Appearance
        </h2>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-[var(--cf-text-secondary)]">
              Interface Theme
            </label>
            <div className="mt-1.5 flex gap-2">
              {(["dark", "light"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => void commit({ ...draft, appTheme: t })}
                  className={`flex-1 rounded-lg border py-2 text-xs font-semibold capitalize ${
                    draft.appTheme === t
                      ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                      : "border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] text-[var(--cf-text-secondary)]"
                  }`}
                >
                  {t === "dark" ? "Dark Graphite" : "Light Studio"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-[var(--cf-text-secondary)]">
              Default Board Orientation
            </label>
            <div className="mt-1.5 flex gap-2">
              {(["auto", "white", "black"] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => void commit({ ...draft, defaultOrientation: o })}
                  className={`flex-1 rounded-lg border py-2 text-xs font-semibold capitalize ${
                    draft.defaultOrientation === o
                      ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                      : "border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] text-[var(--cf-text-secondary)]"
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Board Themes */}
        <div>
          <label className="mb-2 block text-xs font-medium text-[var(--cf-text-secondary)]">
            Board Theme
          </label>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
              const th = BOARD_THEMES[id];
              const active = draft.boardTheme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => void commit({ ...draft, boardTheme: id })}
                  className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                    active
                      ? "border-emerald-500 bg-emerald-500/12"
                      : "border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] hover:border-[var(--cf-border-strong)]"
                  }`}
                >
                  <div className="mb-2 grid h-8 w-8 grid-cols-2 overflow-hidden rounded border border-black/30">
                    <span style={{ backgroundColor: th.lightSquare }} />
                    <span style={{ backgroundColor: th.darkSquare }} />
                    <span style={{ backgroundColor: th.darkSquare }} />
                    <span style={{ backgroundColor: th.lightSquare }} />
                  </div>
                  <span className="text-xs font-semibold text-[var(--cf-text-primary)]">
                    {th.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Piece Styles */}
        <div>
          <label className="mb-2 block text-xs font-medium text-[var(--cf-text-secondary)]">
            Piece Style
          </label>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {(Object.keys(PIECE_STYLES) as PieceStyleId[]).map((id) => {
              const ps = PIECE_STYLES[id];
              const active = draft.pieceStyle === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => void commit({ ...draft, pieceStyle: id })}
                  className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-emerald-500 bg-emerald-500/12"
                      : "border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] hover:border-[var(--cf-border-strong)]"
                  }`}
                >
                  <div className="flex items-center gap-1 rounded-lg bg-slate-800/70 p-1.5">
                    <img
                      src={getPieceAssetUrl(id, "w", "n")}
                      alt={ps.name}
                      className="h-7 w-7"
                    />
                    <img
                      src={getPieceAssetUrl(id, "b", "q")}
                      alt={ps.name}
                      className="h-7 w-7"
                    />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[var(--cf-text-primary)]">
                      {ps.name}
                    </div>
                    <div className="text-[11px] text-[var(--cf-text-muted)]">
                      {ps.licenseLabel}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Toggles & Scale */}
        <div className="grid gap-4 pt-2 sm:grid-cols-3">
          <ToggleRow
            label="Show Coordinates (a-h, 1-8)"
            checked={draft.showCoordinates}
            onChange={(v) => void commit({ ...draft, showCoordinates: v })}
          />
          <ToggleRow
            label="Piece Animations"
            checked={draft.animatePieces}
            onChange={(v) => void commit({ ...draft, animatePieces: v })}
          />
          <div>
            <div className="flex justify-between text-xs text-[var(--cf-text-secondary)]">
              <span>Board Scale</span>
              <span className="font-mono">{draft.boardScale}%</span>
            </div>
            <input
              type="range"
              min={75}
              max={115}
              step={5}
              value={draft.boardScale}
              onChange={(e) =>
                void commit({ ...draft, boardScale: Number(e.target.value) })
              }
              className="mt-2 w-full accent-emerald-500"
            />
          </div>
        </div>
      </section>

      {/* Gameplay */}
      <section className="space-y-4 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
          Gameplay Defaults
        </h2>

        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-[var(--cf-text-secondary)]">
              Default Color
            </label>
            <select
              value={draft.defaultColor}
              onChange={(e) =>
                void commit({
                  ...draft,
                  defaultColor: e.target.value as PlayerColorChoice,
                })
              }
              className="mt-1.5 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-3 py-2 text-xs text-[var(--cf-text-primary)]"
            >
              <option value="white">White</option>
              <option value="black">Black</option>
              <option value="random">Random</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-[var(--cf-text-secondary)]">
              Default Engine Elo
            </label>
            <select
              value={
                draft.defaultEngineMode === "max"
                  ? "max"
                  : String(draft.defaultEngineElo)
              }
              onChange={(e) => {
                if (e.target.value === "max") {
                  void commit({ ...draft, defaultEngineMode: "max" });
                } else {
                  void commit({
                    ...draft,
                    defaultEngineMode: "elo",
                    defaultEngineElo: Number(e.target.value),
                  });
                }
              }}
              className="mt-1.5 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-3 py-2 text-xs text-[var(--cf-text-primary)]"
            >
              {ELO_PRESETS.map((p) => (
                <option key={String(p)} value={String(p)}>
                  {p === "max"
                    ? "Maximum Strength (Unlimited)"
                    : `${p} Elo • ${getDifficultyTier("elo", p).label}`}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-[var(--cf-text-secondary)]">
              Default Time Control
            </label>
            <select
              value={draft.defaultTimeControlId}
              onChange={(e) =>
                void commit({ ...draft, defaultTimeControlId: e.target.value })
              }
              className="mt-1.5 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-3 py-2 text-xs text-[var(--cf-text-primary)]"
            >
              {TIME_CONTROL_PRESETS.map((tc) => (
                <option key={tc.id} value={tc.id}>
                  {tc.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <ToggleRow
            label="Allow Engine Hints during matches"
            checked={draft.allowHints}
            onChange={(v) => void commit({ ...draft, allowHints: v })}
          />
          <ToggleRow
            label="Allow Move Takebacks (Undo)"
            checked={draft.allowTakebacks}
            onChange={(v) => void commit({ ...draft, allowTakebacks: v })}
          />
        </div>
      </section>

      {/* Stockfish Engine & Sound */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="space-y-4 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
              Stockfish Resources
            </h2>
            {capabilities && (
              <button
                type="button"
                onClick={() =>
                  void commit({
                    ...draft,
                    engineThreads: recThreads,
                    engineHashMb: recHashMb,
                  })
                }
                className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                Auto ({recThreads}T / {recHashMb}MB)
              </button>
            )}
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <span className="text-[var(--cf-text-secondary)]">
                CPU Threads (Max {maxThreads})
              </span>
              <span className="font-mono font-semibold text-emerald-300">
                {draft.engineThreads}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={maxThreads}
              value={draft.engineThreads}
              onChange={(e) =>
                void commit({ ...draft, engineThreads: Number(e.target.value) })
              }
              className="mt-2 w-full accent-emerald-500"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <span className="text-[var(--cf-text-secondary)]">
                Hash Table Memory (Max {maxHashMb} MB)
              </span>
              <span className="font-mono font-semibold text-emerald-300">
                {draft.engineHashMb} MB
              </span>
            </div>
            <input
              type="range"
              min={16}
              max={maxHashMb}
              step={16}
              value={draft.engineHashMb}
              onChange={(e) =>
                void commit({ ...draft, engineHashMb: Number(e.target.value) })
              }
              className="mt-2 w-full accent-emerald-500"
            />
          </div>

          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            <ToggleRow
              label="Show Engine Info Panel"
              checked={draft.showEngineInfo}
              onChange={(v) => void commit({ ...draft, showEngineInfo: v })}
            />
            <ToggleRow
              label="Show Evaluation Bar"
              checked={draft.showEvalBar}
              onChange={(v) => void commit({ ...draft, showEvalBar: v })}
            />
          </div>
        </section>

        <section className="space-y-4 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
            Sound Effects
          </h2>

          <ToggleRow
            label="Enable Board & Game Sound Effects"
            checked={draft.soundEnabled}
            onChange={(v) => void commit({ ...draft, soundEnabled: v })}
          />

          <div>
            <div className="flex justify-between text-xs">
              <span className="text-[var(--cf-text-secondary)]">Volume</span>
              <span className="font-mono font-semibold text-emerald-300">
                {draft.soundVolume}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={draft.soundVolume}
              disabled={!draft.soundEnabled}
              onChange={(e) =>
                void commit({ ...draft, soundVolume: Number(e.target.value) })
              }
              className="mt-2 w-full accent-emerald-500 disabled:opacity-40"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {(["move", "capture", "check", "gameEnd"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  soundEngine.configure(true, draft.soundVolume);
                  soundEngine.play(s);
                  soundEngine.configure(draft.soundEnabled, draft.soundVolume);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
              >
                <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                Test {s}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] px-3 py-2">
    <span className="text-xs font-medium text-[var(--cf-text-primary)]">
      {label}
    </span>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="h-4 w-4 accent-emerald-500"
    />
  </label>
);
