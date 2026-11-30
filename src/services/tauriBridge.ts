import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  AppSettings,
  EngineMoveResponse,
  EnginePvLine,
  EngineStatus,
  SaveGamePayload,
  SavedGameRecord,
  StatisticsOverview,
  SystemCapabilities,
} from "../types/chess";
import { DEFAULT_SETTINGS } from "../constants/themes";

export interface EngineAnalysisResponse {
  fen: string;
  bestMove: string;
  lines: EnginePvLine[];
  cancelled: boolean;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function toOptionalU64(
  value: number | undefined,
  min = 0
): number | null {
  if (value === undefined || !Number.isFinite(value)) return null;
  return Math.max(min, Math.round(value));
}

export const tauriBridge = {
  async engineInit(): Promise<EngineStatus> {
    return invoke<EngineStatus>("engine_init");
  },

  async engineStatus(): Promise<EngineStatus> {
    return invoke<EngineStatus>("engine_status");
  },

  async engineConfigure(params: {
    threads: number;
    hashMb: number;
    strengthMode: "elo" | "max";
    elo: number;
  }): Promise<EngineStatus> {
    return invoke<EngineStatus>("engine_configure", {
      threads: params.threads,
      hashMb: params.hashMb,
      strengthMode: params.strengthMode,
      elo: params.elo,
    });
  },

  async engineNewGame(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>("engine_new_game");
  },

  async engineGetBestMove(params: {
    fen: string;
    initialFen?: string;
    movesUci?: string[];
    strengthMode?: "elo" | "max";
    elo?: number;
    movetimeMs?: number;
    untimed?: boolean;
    wtimeMs?: number;
    btimeMs?: number;
    wincMs?: number;
    bincMs?: number;
    depthLimit?: number;
  }): Promise<EngineMoveResponse> {
    return invoke<EngineMoveResponse>("engine_get_best_move", {
      fen: params.fen,
      initialFen: params.initialFen ?? null,
      movesUci: params.movesUci ?? null,
      strengthMode: params.strengthMode ?? null,
      elo: toOptionalU64(params.elo, 1),
      movetimeMs: toOptionalU64(params.movetimeMs, 1),
      untimed: params.untimed ?? null,
      wtimeMs: toOptionalU64(params.wtimeMs, 1),
      btimeMs: toOptionalU64(params.btimeMs, 1),
      wincMs: toOptionalU64(params.wincMs, 0),
      bincMs: toOptionalU64(params.bincMs, 0),
      depthLimit: toOptionalU64(params.depthLimit, 1),
    });
  },

  async engineGetLogs(): Promise<string[]> {
    if (!isTauriRuntime()) return [];
    return invoke<string[]>("engine_get_logs");
  },

  async engineAnalyzePosition(params: {
    fen: string;
    movetimeMs?: number;
    depthLimit?: number;
    multipv?: number;
  }): Promise<EngineAnalysisResponse> {
    return invoke<EngineAnalysisResponse>("engine_analyze_position", {
      fen: params.fen,
      movetimeMs: params.movetimeMs ?? null,
      depthLimit: params.depthLimit ?? null,
      multipv: params.multipv ?? null,
    });
  },

  async engineStop(): Promise<void> {
    if (!isTauriRuntime()) return;
    return invoke<void>("engine_stop");
  },

  async engineRestart(): Promise<EngineStatus> {
    return invoke<EngineStatus>("engine_restart");
  },

  async saveGame(payload: SaveGamePayload): Promise<SavedGameRecord> {
    if (!isTauriRuntime()) {
      const now = new Date().toISOString();
      return { ...payload, createdAt: now, updatedAt: now };
    }
    return invoke<SavedGameRecord>("db_save_game", { payload });
  },

  async listGames(limit = 500): Promise<SavedGameRecord[]> {
    return invoke<SavedGameRecord[]>("db_list_games", { limit });
  },

  async getGame(id: string): Promise<SavedGameRecord | null> {
    return invoke<SavedGameRecord | null>("db_get_game", { id });
  },

  async deleteGame(id: string): Promise<boolean> {
    return invoke<boolean>("db_delete_game", { id });
  },

  async getStatistics(): Promise<StatisticsOverview> {
    return invoke<StatisticsOverview>("db_get_statistics");
  },

  async getSettings(): Promise<AppSettings> {
    if (!isTauriRuntime()) return DEFAULT_SETTINGS;
    return invoke<AppSettings>("settings_get");
  },

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    if (!isTauriRuntime()) return settings;
    return invoke<AppSettings>("settings_save", { settings });
  },

  async getSystemCapabilities(): Promise<SystemCapabilities> {
    return invoke<SystemCapabilities>("system_capabilities");
  },

  async savePgnWithDialog(
    defaultFilename: string,
    pgnContent: string
  ): Promise<string | null> {
    if (isTauriRuntime()) {
      const targetPath = await save({
        defaultPath: defaultFilename,
        filters: [{ name: "PGN Chess Game", extensions: ["pgn"] }],
      });
      if (!targetPath) return null;
      await invoke("export_text_file", {
        path: targetPath,
        content: pgnContent,
      });
      return targetPath;
    }

    // Fallback for non-Tauri browser testing
    const blob = new Blob([pgnContent], { type: "application/x-chess-pgn" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultFilename;
    a.click();
    URL.revokeObjectURL(url);
    return defaultFilename;
  },

  async openPgnWithDialog(): Promise<string | null> {
    if (!isTauriRuntime()) return null;
    const selected = await open({
      multiple: false,
      filters: [{ name: "PGN Files", extensions: ["pgn", "txt"] }],
    });
    if (!selected || Array.isArray(selected)) return null;
    return invoke<string>("read_text_file", { path: selected });
  },

  async listenEngineStatus(
    cb: (status: EngineStatus) => void
  ): Promise<UnlistenFn> {
    if (!isTauriRuntime()) return () => {};
    return listen<EngineStatus>("engine://status", (event) => cb(event.payload));
  },

  async listenEnginePv(
    cb: (lines: EnginePvLine[]) => void
  ): Promise<UnlistenFn> {
    if (!isTauriRuntime()) return () => {};
    return listen<EnginePvLine[]>("engine://pv", (event) => cb(event.payload));
  },
};
