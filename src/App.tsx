import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Cpu,
  History,
  Info,
  Microscope,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Swords,
} from "lucide-react";
import { AboutView } from "./components/AboutView";
import { AnalysisView } from "./components/AnalysisView";
import { HistoryView } from "./components/HistoryView";
import { NewGameModal, type StartGameOptions } from "./components/NewGameModal";
import { PlayView } from "./components/PlayView";
import { SettingsView } from "./components/SettingsView";
import { StatisticsView } from "./components/StatisticsView";
import { WelcomeView } from "./components/WelcomeView";
import { DEFAULT_SETTINGS } from "./constants/themes";
import { isTauriRuntime, tauriBridge } from "./services/tauriBridge";
import type {
  AppSettings,
  EngineStatus,
  NavTab,
  RecordedMove,
  SavedGameRecord,
  StatisticsOverview,
  SystemCapabilities,
} from "./types/chess";
import { STANDARD_START_FEN, parsePgnToMoves } from "./utils/chessHelpers";
import { soundEngine } from "./utils/sound";

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: typeof Swords;
}> = [
  { id: "play", label: "Play", icon: Swords },
  { id: "analysis", label: "Analysis", icon: Microscope },
  { id: "history", label: "Games History", icon: History },
  { id: "statistics", label: "Statistics", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "about", label: "About", icon: Info },
];

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("play");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(
    null
  );
  const [engineStatus, setEngineStatus] = useState<EngineStatus>({
    ready: false,
    thinking: false,
    engineName: "Stockfish 19",
    threads: 4,
    hashMb: 256,
    strengthMode: "elo",
    elo: 1200,
    error: null,
  });

  const [games, setGames] = useState<SavedGameRecord[]>([]);
  const [statistics, setStatistics] = useState<StatisticsOverview | null>(null);

  const [newGameModalOpen, setNewGameModalOpen] = useState(false);
  const [hasActiveGame, setHasActiveGame] = useState(false);
  const [newGameRequest, setNewGameRequest] =
    useState<StartGameOptions | null>(null);
  const [pendingResumeGame, setPendingResumeGame] =
    useState<SavedGameRecord | null>(null);

  const [analysisPayload, setAnalysisPayload] = useState<{
    initialFen: string;
    moves: RecordedMove[];
    whiteName: string;
    blackName: string;
    title: string;
  }>({
    initialFen: STANDARD_START_FEN,
    moves: [],
    whiteName: "White",
    blackName: "Black",
    title: "Analysis & Review Studio",
  });

  // Responsive board container measurement
  const mainRef = useRef<HTMLElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 1120, height: 820 });

  useEffect(() => {
    const el = mainRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setViewportSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const boardSizePx = useMemo(() => {
    // Leave room for right panel (~380px + gaps) and top/bottom player cards (~140px)
    const availW = viewportSize.width - 440;
    const availH = viewportSize.height - 172;
    const base = Math.max(340, Math.min(700, Math.min(availW, availH)));
    const scaled = Math.round((base * settings.boardScale) / 100);
    return Math.max(320, Math.min(availW, availH + 24, scaled));
  }, [viewportSize, settings.boardScale]);

  // Apply light/dark theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.appTheme === "light") {
      root.classList.remove("dark");
      root.classList.add("light");
    } else {
      root.classList.remove("light");
      root.classList.add("dark");
    }
    soundEngine.configure(settings.soundEnabled, settings.soundVolume);
  }, [settings]);

  const refreshPersistenceData = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const [gamesList, stats] = await Promise.all([
        tauriBridge.listGames(500),
        tauriBridge.getStatistics(),
      ]);
      setGames(gamesList);
      setStatistics(stats);
    } catch {
      // ignore if startup race
    }
  }, []);

  // Bootstrap desktop runtime: settings, capabilities, Stockfish, DB history & stats
  useEffect(() => {
    if (!isTauriRuntime()) return;

    let disposed = false;
    let unlistenStatus: (() => void) | undefined;

    const bootstrap = async () => {
      try {
        const [loadedSettings, caps] = await Promise.all([
          tauriBridge.getSettings(),
          tauriBridge.getSystemCapabilities(),
        ]);
        if (disposed) return;
        setSettings(loadedSettings);
        setCapabilities(caps);
        soundEngine.configure(
          loadedSettings.soundEnabled,
          loadedSettings.soundVolume
        );
      } catch {
        // use default settings
      }

      try {
        const unlisten = await tauriBridge.listenEngineStatus((st) => {
          if (!disposed) setEngineStatus(st);
        });
        if (disposed) {
          unlisten();
          return;
        }
        unlistenStatus = unlisten;
        const initStatus = await tauriBridge.engineInit();
        if (!disposed) setEngineStatus(initStatus);
      } catch (err) {
        if (!disposed) {
          setEngineStatus((prev) => ({
            ...prev,
            ready: false,
            error:
              err instanceof Error
                ? err.message
                : typeof err === "string"
                  ? err
                  : "Failed to initialize Stockfish engine",
          }));
        }
      }

      if (!disposed) await refreshPersistenceData();
    };

    void bootstrap();

    return () => {
      disposed = true;
      unlistenStatus?.();
    };
  }, [refreshPersistenceData]);

  const handleSaveSettings = async (next: AppSettings) => {
    setSettings(next);
    if (isTauriRuntime()) {
      const persisted = await tauriBridge.saveSettings(next);
      setSettings(persisted);
    }
  };

  const handleRestartEngine = useCallback(async () => {
    try {
      const st = await tauriBridge.engineRestart();
      setEngineStatus(st);
    } catch (err) {
      setEngineStatus((prev) => ({
        ...prev,
        ready: false,
        error: err instanceof Error ? err.message : "Failed to restart engine",
      }));
    }
  }, []);

  const handleOpenNewGameModal = useCallback(() => {
    setNewGameModalOpen(true);
  }, []);

  const handleClearPendingResume = useCallback(() => {
    setPendingResumeGame(null);
  }, []);

  const handleConsumeNewGameRequest = useCallback(() => {
    setNewGameRequest(null);
  }, []);

  const handleGameSaved = useCallback(() => {
    void refreshPersistenceData();
  }, [refreshPersistenceData]);

  const handleOpenInAnalysisFromPlay = useCallback(
    (payload: {
      initialFen: string;
      moves: RecordedMove[];
      whiteName: string;
      blackName: string;
      title: string;
    }) => {
      setAnalysisPayload(payload);
      setActiveTab("analysis");
    },
    []
  );

  const handleRestartEngineSync = useCallback(() => {
    void handleRestartEngine();
  }, [handleRestartEngine]);

  const handleOpenGameInAnalysis = (game: SavedGameRecord) => {
    const parsed = parsePgnToMoves(game.pgn);
    setAnalysisPayload({
      initialFen: parsed.ok ? parsed.initialFen : game.initialFen,
      moves: parsed.ok ? parsed.moves : [],
      whiteName: game.whiteName,
      blackName: game.blackName,
      title: `${game.whiteName} vs ${game.blackName} (${game.result})`,
    });
    setActiveTab("analysis");
  };

  const handleExportGamePgn = async (game: SavedGameRecord) => {
    await tauriBridge.savePgnWithDialog(
      `chessforge-${game.id}.pgn`,
      game.pgn
    );
  };

  const handleDeleteGame = async (id: string) => {
    await tauriBridge.deleteGame(id);
    await refreshPersistenceData();
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--cf-bg-app)] text-[var(--cf-text-primary)]">
      {/* Left Navigation Sidebar */}
      <aside
        className={`flex shrink-0 flex-col border-r border-[var(--cf-border)] bg-[var(--cf-bg-panel)] transition-all duration-200 ${
          sidebarCollapsed ? "w-[68px]" : "w-[224px]"
        }`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-3.5 py-3.5">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 overflow-hidden">
              <img
                src="/brand-icon.svg"
                alt="ChessForge"
                className="h-8 w-8 shrink-0 rounded-lg"
              />
              <div className="min-w-0">
                <div className="truncate text-sm font-bold tracking-tight text-[var(--cf-text-primary)]">
                  ChessForge
                </div>
                <div className="truncate text-[10px] text-[var(--cf-text-muted)]">
                  by Rifat Bin Alam
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-lg p-1.5 text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Quick New Match CTA */}
        <div className="p-2.5">
          <button
            type="button"
            onClick={() => setNewGameModalOpen(true)}
            className={`flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 ${
              sidebarCollapsed ? "px-0" : "px-3"
            }`}
            title="Start New Match"
          >
            <Plus className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>New Match</span>}
          </button>
        </div>

        {/* Primary Nav */}
        <nav className="flex-1 space-y-1 px-2.5 py-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === "history" || item.id === "statistics") {
                    void refreshPersistenceData();
                  }
                }}
                title={item.label}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                  active
                    ? "bg-emerald-500/14 text-emerald-300 ring-1 ring-emerald-500/30"
                    : "text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
                } ${sidebarCollapsed ? "justify-center px-0" : ""}`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Footer Engine Status */}
        <div className="border-t border-[var(--cf-border)] p-3">
          <div
            className={`flex items-center gap-2 rounded-lg bg-[var(--cf-bg-elevated)] px-2.5 py-2 ${
              sidebarCollapsed ? "justify-center px-0" : ""
            }`}
            title={
              engineStatus.error
                ? engineStatus.error
                : `${engineStatus.engineName} (${engineStatus.ready ? "Ready" : "Offline"})`
            }
          >
            <Cpu
              className={`h-3.5 w-3.5 shrink-0 ${
                engineStatus.error
                  ? "text-rose-400"
                  : engineStatus.thinking
                    ? "animate-pulse text-amber-400"
                    : engineStatus.ready
                      ? "text-emerald-400"
                      : "text-slate-500"
              }`}
            />
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-semibold text-[var(--cf-text-primary)]">
                  {engineStatus.engineName || "Stockfish 19"}
                </div>
                <div className="truncate text-[10px] text-[var(--cf-text-muted)]">
                  {engineStatus.error
                    ? "Engine error"
                    : engineStatus.thinking
                      ? "Calculating..."
                      : engineStatus.ready
                        ? "Offline Ready"
                        : "Initializing..."}
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Stage */}
      <main ref={mainRef} className="flex min-w-0 flex-1 overflow-hidden">
        {/* Show branded welcome screen until a game is explicitly started or resumed */}
        {activeTab === "play" && !hasActiveGame && (
          <WelcomeView
            settings={settings}
            engineStatus={engineStatus}
            games={games}
            onNewGame={handleOpenNewGameModal}
            onResumeGame={(game) => {
              setPendingResumeGame(game);
              setHasActiveGame(true);
              setActiveTab("play");
            }}
            onOpenHistory={() => {
              setActiveTab("history");
              void refreshPersistenceData();
            }}
            onOpenAnalysis={() => setActiveTab("analysis")}
            onOpenSettings={() => setActiveTab("settings")}
          />
        )}

        {/* Keep PlayView mounted once a game begins so clocks & game state persist seamlessly across tab switches */}
        {hasActiveGame && (
          <div
            className={`h-full w-full ${
              activeTab === "play" ? "flex" : "hidden"
            }`}
          >
            <PlayView
              settings={settings}
              engineStatus={engineStatus}
              boardSizePx={boardSizePx}
              pendingResumeGame={pendingResumeGame}
              onClearPendingResume={handleClearPendingResume}
              onOpenNewGameModal={handleOpenNewGameModal}
              newGameRequest={newGameRequest}
              onConsumeNewGameRequest={handleConsumeNewGameRequest}
              onGameSaved={handleGameSaved}
              onOpenInAnalysis={handleOpenInAnalysisFromPlay}
              onRestartEngine={handleRestartEngineSync}
            />
          </div>
        )}

        {activeTab === "analysis" && (
          <AnalysisView
            settings={settings}
            engineStatus={engineStatus}
            initialFen={analysisPayload.initialFen}
            initialMoves={analysisPayload.moves}
            title={analysisPayload.title}
            whiteName={analysisPayload.whiteName}
            blackName={analysisPayload.blackName}
            boardSizePx={boardSizePx}
          />
        )}

        {activeTab === "history" && (
          <HistoryView
            games={games}
            onReplayInAnalysis={handleOpenGameInAnalysis}
            onResumeGame={(game) => {
              setPendingResumeGame(game);
              setHasActiveGame(true);
              setActiveTab("play");
            }}
            onExportPgn={(game) => void handleExportGamePgn(game)}
            onDeleteGame={(id) => void handleDeleteGame(id)}
          />
        )}

        {activeTab === "statistics" && (
          <StatisticsView
            stats={statistics}
            onOpenGame={handleOpenGameInAnalysis}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            settings={settings}
            capabilities={capabilities}
            onSaveSettings={handleSaveSettings}
          />
        )}

        {activeTab === "about" && (
          <AboutView
            capabilities={capabilities}
            engineStatus={engineStatus}
          />
        )}
      </main>

      {/* New Match Dialog (mounted on open so saved settings defaults are applied) */}
      {newGameModalOpen && (
        <NewGameModal
          open
          onClose={() => setNewGameModalOpen(false)}
          settings={settings}
          onStartGame={(opts) => {
            setNewGameRequest(opts);
            setHasActiveGame(true);
            setActiveTab("play");
          }}
        />
      )}
    </div>
  );
}

export default App;
