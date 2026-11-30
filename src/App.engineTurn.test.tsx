import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { App } from "./App";
import { DEFAULT_SETTINGS } from "./constants/themes";
import { tauriBridge } from "./services/tauriBridge";
import type { EngineStatus, SavedGameRecord } from "./types/chess";
import { TIME_CONTROL_PRESETS } from "./constants/themes";
import { STANDARD_START_FEN } from "./utils/chessHelpers";

describe("Full App + StrictMode + engine://status event synchronization", () => {
  it("does not cancel Stockfish moves when App re-renders from engine://status thinking events", async () => {
    const win = window as unknown as Record<string, unknown>;
    win.__TAURI_INTERNALS__ = {};

    let statusListener: ((st: EngineStatus) => void) | undefined;
    const readyStatus: EngineStatus = {
      ready: true,
      thinking: false,
      engineName: "Stockfish 19",
      threads: 2,
      hashMb: 128,
      strengthMode: "elo",
      elo: 1200,
      error: null,
    };

    const getSettingsSpy = vi
      .spyOn(tauriBridge, "getSettings")
      .mockResolvedValue(DEFAULT_SETTINGS);
    const capsSpy = vi
      .spyOn(tauriBridge, "getSystemCapabilities")
      .mockResolvedValue({
        logicalCpus: 8,
        totalMemoryMb: 16384,
        stockfishAvailable: true,
        stockfishPath: "stockfish.exe",
        databasePath: "chessforge.db",
        appVersion: "1.0.0",
      });
    const listSpy = vi.spyOn(tauriBridge, "listGames").mockResolvedValue([]);
    const statsSpy = vi.spyOn(tauriBridge, "getStatistics").mockResolvedValue({
      totalGames: 0,
      finishedGames: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      winRate: 0,
      bestWinStreak: 0,
      currentWinStreak: 0,
      longestGameMoves: 0,
      longestGameDurationMs: 0,
      averageDurationMs: 0,
      checkmatesDelivered: 0,
      checkmatesSuffered: 0,
      byElo: [],
      byTimeControl: [],
      recentGames: [],
    });
    const listenStatusSpy = vi
      .spyOn(tauriBridge, "listenEngineStatus")
      .mockImplementation(async (cb) => {
        statusListener = cb;
        return () => {
          statusListener = undefined;
        };
      });
    const listenPvSpy = vi
      .spyOn(tauriBridge, "listenEnginePv")
      .mockResolvedValue(() => {});
    const initSpy = vi
      .spyOn(tauriBridge, "engineInit")
      .mockResolvedValue(readyStatus);
    const stopSpy = vi.spyOn(tauriBridge, "engineStop").mockResolvedValue();
    const newGameSpy = vi.spyOn(tauriBridge, "engineNewGame").mockResolvedValue();

    const engineReplies = ["e7e5", "b8c6", "e2e4"];
    let callIdx = 0;
    const bestMoveSpy = vi
      .spyOn(tauriBridge, "engineGetBestMove")
      .mockImplementation(async () => {
        // Simulate real Rust backend emitting thinking=true then thinking=false!
        statusListener?.({ ...readyStatus, thinking: true });
        await new Promise((r) => setTimeout(r, 30));
        statusListener?.({ ...readyStatus, thinking: false });
        const bestMove = engineReplies[callIdx++] ?? "a7a6";
        return {
          bestMove,
          ponder: null,
          scoreCp: 15,
          scoreMate: null,
          depth: 8,
          nodes: 5000,
          nps: 100000,
          timeMs: 30,
          pv: [bestMove],
          cancelled: false,
        };
      });

    try {
      const { container } = render(
        <StrictMode>
          <App />
        </StrictMode>
      );

      // Flush bootstrap() promises -> WelcomeView must be active and engine must NOT auto-start a search yet
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(screen.getByTestId("welcome-view")).toBeInTheDocument();
      expect(bestMoveSpy).not.toHaveBeenCalled();

      // Explicitly start game from Welcome screen via existing New Game flow
      fireEvent.click(screen.getByRole("button", { name: /^new game$/i }));
      fireEvent.click(screen.getByRole("button", { name: /start match/i }));
      expect(screen.queryByTestId("welcome-view")).not.toBeInTheDocument();

      // Player White: e2 -> e4
      fireEvent.pointerDown(container.querySelector('[data-square="e2"]')!, { button: 0 });
      fireEvent.pointerDown(container.querySelector('[data-square="e4"]')!, { button: 0 });
      expect(screen.getByText("e4")).toBeInTheDocument();

      await act(async () => {
        await new Promise((r) => setTimeout(r, 250));
      });
      expect(screen.getByText("e5")).toBeInTheDocument();

      // Consecutive move 2: g1 -> f3 -> Stockfish replies Nc6
      fireEvent.pointerDown(container.querySelector('[data-square="g1"]')!, { button: 0 });
      fireEvent.pointerDown(container.querySelector('[data-square="f3"]')!, { button: 0 });
      expect(screen.getByText("Nf3")).toBeInTheDocument();

      await act(async () => {
        await new Promise((r) => setTimeout(r, 250));
      });
      expect(screen.getByText("Nc6")).toBeInTheDocument();

      // Start New Match as Black -> Stockfish must play White's first move automatically
      fireEvent.click(screen.getByRole("button", { name: /new match/i }));
      fireEvent.click(screen.getByRole("button", { name: /^black$/i }));
      fireEvent.click(screen.getByRole("button", { name: /start match/i }));

      await act(async () => {
        await new Promise((r) => setTimeout(r, 250));
      });
      expect(screen.getByText("e4")).toBeInTheDocument();
      expect(bestMoveSpy).toHaveBeenCalledTimes(3);
    } finally {
      delete win.__TAURI_INTERNALS__;
      getSettingsSpy.mockRestore();
      capsSpy.mockRestore();
      listSpy.mockRestore();
      statsSpy.mockRestore();
      listenStatusSpy.mockRestore();
      listenPvSpy.mockRestore();
      initSpy.mockRestore();
      stopSpy.mockRestore();
      newGameSpy.mockRestore();
      bestMoveSpy.mockRestore();
    }
  });

  it("applies saved Maximum difficulty, Black side, and 5 min clock from Settings when started via WelcomeView without polluting DB on launch", async () => {
    const win = window as unknown as Record<string, unknown>;
    win.__TAURI_INTERNALS__ = {};

    const readyStatus: EngineStatus = {
      ready: true,
      thinking: false,
      engineName: "Stockfish 19",
      threads: 6,
      hashMb: 1024,
      strengthMode: "max",
      elo: 2000,
      error: null,
    };

    const getSettingsSpy = vi
      .spyOn(tauriBridge, "getSettings")
      .mockResolvedValue({
        ...DEFAULT_SETTINGS,
        defaultColor: "black",
        defaultEngineMode: "max",
        defaultTimeControlId: "5+0",
        engineThreads: 6,
        engineHashMb: 1024,
      });
    const capsSpy = vi
      .spyOn(tauriBridge, "getSystemCapabilities")
      .mockResolvedValue({
        logicalCpus: 12,
        totalMemoryMb: 16384,
        stockfishAvailable: true,
        stockfishPath: "stockfish.exe",
        databasePath: "chessforge.db",
        appVersion: "1.0.0",
      });
    const listSpy = vi.spyOn(tauriBridge, "listGames").mockResolvedValue([]);
    const statsSpy = vi.spyOn(tauriBridge, "getStatistics").mockResolvedValue({
      totalGames: 0,
      finishedGames: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      winRate: 0,
      bestWinStreak: 0,
      currentWinStreak: 0,
      longestGameMoves: 0,
      longestGameDurationMs: 0,
      averageDurationMs: 0,
      checkmatesDelivered: 0,
      checkmatesSuffered: 0,
      byElo: [],
      byTimeControl: [],
      recentGames: [],
    });
    const listenStatusSpy = vi
      .spyOn(tauriBridge, "listenEngineStatus")
      .mockResolvedValue(() => {});
    const listenPvSpy = vi
      .spyOn(tauriBridge, "listenEnginePv")
      .mockResolvedValue(() => {});
    const initSpy = vi
      .spyOn(tauriBridge, "engineInit")
      .mockResolvedValue(readyStatus);
    const stopSpy = vi.spyOn(tauriBridge, "engineStop").mockResolvedValue();
    const newGameSpy = vi.spyOn(tauriBridge, "engineNewGame").mockResolvedValue();
    const saveGameSpy = vi.spyOn(tauriBridge, "saveGame").mockResolvedValue({
      id: "saved_unused",
    } as SavedGameRecord);
    const bestMoveSpy = vi
      .spyOn(tauriBridge, "engineGetBestMove")
      .mockResolvedValue({
        bestMove: "d2d4",
        ponder: null,
        scoreCp: 25,
        scoreMate: null,
        depth: 18,
        nodes: 150000,
        nps: 1500000,
        timeMs: 100,
        pv: ["d2d4"],
        cancelled: false,
      });

    try {
      render(
        <StrictMode>
          <App />
        </StrictMode>
      );

      // Wait for SQLite settings + Stockfish init bootstrap
      await act(async () => {
        await new Promise((r) => setTimeout(r, 60));
      });

      // Even though defaultColor === "black" & engine is ready, WelcomeView prevents auto-starting Stockfish or saving DB records
      expect(screen.getByTestId("welcome-view")).toBeInTheDocument();
      expect(bestMoveSpy).not.toHaveBeenCalled();
      expect(saveGameSpy).not.toHaveBeenCalled();

      // Click New Game on WelcomeView -> Start Match should keep saved Max / Black / 5+0 settings
      fireEvent.click(screen.getByRole("button", { name: /^new game$/i }));
      fireEvent.click(screen.getByRole("button", { name: /start match/i }));

      await act(async () => {
        await new Promise((r) => setTimeout(r, 250));
      });

      expect(newGameSpy).toHaveBeenCalled();
      expect(bestMoveSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          strengthMode: "max",
          untimed: false,
        })
      );
      expect(screen.getByText("d4")).toBeInTheDocument();
      expect(saveGameSpy).not.toHaveBeenCalled();
    } finally {
      delete win.__TAURI_INTERNALS__;
      getSettingsSpy.mockRestore();
      capsSpy.mockRestore();
      listSpy.mockRestore();
      statsSpy.mockRestore();
      listenStatusSpy.mockRestore();
      listenPvSpy.mockRestore();
      initSpy.mockRestore();
      stopSpy.mockRestore();
      newGameSpy.mockRestore();
      saveGameSpy.mockRestore();
      bestMoveSpy.mockRestore();
    }
  });

  it("opens on WelcomeView when saved unfinished games exist and preserves Resume Saved Match flow", async () => {
    const win = window as unknown as Record<string, unknown>;
    win.__TAURI_INTERNALS__ = {};

    const readyStatus: EngineStatus = {
      ready: true,
      thinking: false,
      engineName: "Stockfish 19",
      threads: 4,
      hashMb: 256,
      strengthMode: "elo",
      elo: 1600,
      error: null,
    };

    const unfinishedRecord: SavedGameRecord = {
      id: "cf_saved_unfinished_1",
      mode: "vs_computer",
      pgn: `[Event "ChessForge (vs computer)"]\n\n1. e4 e5 *`,
      initialFen: STANDARD_START_FEN,
      finalFen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2",
      result: "*",
      resultReason: "in_progress",
      isFinished: false,
      durationMs: 4200,
      timeControlLabel: TIME_CONTROL_PRESETS[0].label,
      timeControlJson: JSON.stringify(TIME_CONTROL_PRESETS[0]),
      engineElo: 1600,
      engineMode: "elo",
      playerColor: "white",
      whiteName: "Player",
      blackName: "Stockfish (1600)",
      moveCount: 2,
      createdAt: "2026-11-30T10:00:00Z",
      updatedAt: "2026-11-30T10:01:00Z",
    };

    const getSettingsSpy = vi
      .spyOn(tauriBridge, "getSettings")
      .mockResolvedValue(DEFAULT_SETTINGS);
    const capsSpy = vi
      .spyOn(tauriBridge, "getSystemCapabilities")
      .mockResolvedValue({
        logicalCpus: 8,
        totalMemoryMb: 16384,
        stockfishAvailable: true,
        stockfishPath: "stockfish.exe",
        databasePath: "chessforge.db",
        appVersion: "1.0.0",
      });
    const listSpy = vi
      .spyOn(tauriBridge, "listGames")
      .mockResolvedValue([unfinishedRecord]);
    const statsSpy = vi.spyOn(tauriBridge, "getStatistics").mockResolvedValue({
      totalGames: 1,
      finishedGames: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      winRate: 0,
      bestWinStreak: 0,
      currentWinStreak: 0,
      longestGameMoves: 0,
      longestGameDurationMs: 0,
      averageDurationMs: 0,
      checkmatesDelivered: 0,
      checkmatesSuffered: 0,
      byElo: [],
      byTimeControl: [],
      recentGames: [unfinishedRecord],
    });
    const listenStatusSpy = vi
      .spyOn(tauriBridge, "listenEngineStatus")
      .mockResolvedValue(() => {});
    const listenPvSpy = vi
      .spyOn(tauriBridge, "listenEnginePv")
      .mockResolvedValue(() => {});
    const initSpy = vi
      .spyOn(tauriBridge, "engineInit")
      .mockResolvedValue(readyStatus);
    const stopSpy = vi.spyOn(tauriBridge, "engineStop").mockResolvedValue();
    const newGameSpy = vi.spyOn(tauriBridge, "engineNewGame").mockResolvedValue();

    try {
      const { container } = render(
        <StrictMode>
          <App />
        </StrictMode>
      );

      await act(async () => {
        await new Promise((r) => setTimeout(r, 60));
      });

      expect(screen.getByTestId("welcome-view")).toBeInTheDocument();
      const resumeBtn = screen.getByRole("button", { name: /resume saved match/i });
      expect(resumeBtn).toBeInTheDocument();

      fireEvent.click(resumeBtn);

      expect(screen.queryByTestId("welcome-view")).not.toBeInTheDocument();
      expect(
        container.querySelector('[data-testid="chessboard-root"]')
      ).toBeInTheDocument();
      expect(screen.getByText("e4")).toBeInTheDocument();
      expect(screen.getByText("e5")).toBeInTheDocument();
    } finally {
      delete win.__TAURI_INTERNALS__;
      getSettingsSpy.mockRestore();
      capsSpy.mockRestore();
      listSpy.mockRestore();
      statsSpy.mockRestore();
      listenStatusSpy.mockRestore();
      listenPvSpy.mockRestore();
      initSpy.mockRestore();
      stopSpy.mockRestore();
      newGameSpy.mockRestore();
    }
  });

  it("handles timed games end-to-end across WelcomeView, NewGameModal, switching time controls/difficulties, and fractional clock ticks", async () => {
    const win = window as unknown as Record<string, unknown>;
    win.__TAURI_INTERNALS__ = {};

    let now = 5000.25;
    const perfSpy = vi.spyOn(performance, "now").mockImplementation(() => now);
    let statusListener: ((st: EngineStatus) => void) | undefined;
    const readyStatus: EngineStatus = {
      ready: true,
      thinking: false,
      engineName: "Stockfish 19",
      threads: 4,
      hashMb: 256,
      strengthMode: "elo",
      elo: 1600,
      error: null,
    };

    const getSettingsSpy = vi
      .spyOn(tauriBridge, "getSettings")
      .mockResolvedValue({
        ...DEFAULT_SETTINGS,
        defaultEngineElo: 1600,
        defaultTimeControlId: "3+2",
      });
    const capsSpy = vi
      .spyOn(tauriBridge, "getSystemCapabilities")
      .mockResolvedValue({
        logicalCpus: 8,
        totalMemoryMb: 16384,
        stockfishAvailable: true,
        stockfishPath: "stockfish.exe",
        databasePath: "chessforge.db",
        appVersion: "1.0.0",
      });
    const listSpy = vi.spyOn(tauriBridge, "listGames").mockResolvedValue([]);
    const statsSpy = vi.spyOn(tauriBridge, "getStatistics").mockResolvedValue({
      totalGames: 0,
      finishedGames: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      winRate: 0,
      bestWinStreak: 0,
      currentWinStreak: 0,
      longestGameMoves: 0,
      longestGameDurationMs: 0,
      averageDurationMs: 0,
      checkmatesDelivered: 0,
      checkmatesSuffered: 0,
      byElo: [],
      byTimeControl: [],
      recentGames: [],
    });
    const listenStatusSpy = vi
      .spyOn(tauriBridge, "listenEngineStatus")
      .mockImplementation(async (cb) => {
        statusListener = cb;
        return () => {
          statusListener = undefined;
        };
      });
    const listenPvSpy = vi
      .spyOn(tauriBridge, "listenEnginePv")
      .mockResolvedValue(() => {});
    const initSpy = vi
      .spyOn(tauriBridge, "engineInit")
      .mockResolvedValue(readyStatus);
    const stopSpy = vi.spyOn(tauriBridge, "engineStop").mockResolvedValue();
    const newGameSpy = vi.spyOn(tauriBridge, "engineNewGame").mockResolvedValue();

    const engineReplies = ["e7e5", "b8c6", "c2c4"];
    let callIdx = 0;
    const bestMoveSpy = vi
      .spyOn(tauriBridge, "engineGetBestMove")
      .mockImplementation(async (params) => {
        expect(params.untimed).toBe(false);
        expect(Number.isInteger(params.wtimeMs)).toBe(true);
        expect(Number.isInteger(params.btimeMs)).toBe(true);
        expect(Number.isInteger(params.wincMs)).toBe(true);
        expect(Number.isInteger(params.bincMs)).toBe(true);

        statusListener?.({ ...readyStatus, thinking: true });
        await new Promise((r) => setTimeout(r, 40));
        statusListener?.({ ...readyStatus, thinking: false });
        const bestMove = engineReplies[callIdx++] ?? "a7a6";
        now += 84.333;
        return {
          bestMove,
          ponder: null,
          scoreCp: 12,
          scoreMate: null,
          depth: 10,
          nodes: 9000,
          nps: 120000,
          timeMs: 84,
          pv: [bestMove],
          cancelled: false,
        };
      });

    try {
      const { container } = render(
        <StrictMode>
          <App />
        </StrictMode>
      );

      await act(async () => {
        await new Promise((r) => setTimeout(r, 60));
      });

      // Start timed 3+2 game from WelcomeView
      fireEvent.click(screen.getByRole("button", { name: /^new game$/i }));
      fireEvent.click(screen.getByRole("button", { name: /start match/i }));

      // Wait fractional time + clock ticks, then play 1. e4 and 2. Nf3
      now += 1327.849;
      fireEvent.pointerDown(container.querySelector('[data-square="e2"]')!, { button: 0 });
      fireEvent.pointerDown(container.querySelector('[data-square="e4"]')!, { button: 0 });
      expect(screen.getByText("e4")).toBeInTheDocument();

      await act(async () => {
        await new Promise((r) => setTimeout(r, 260));
      });
      expect(screen.getByText("e5")).toBeInTheDocument();

      now += 942.617;
      fireEvent.pointerDown(container.querySelector('[data-square="g1"]')!, { button: 0 });
      fireEvent.pointerDown(container.querySelector('[data-square="f3"]')!, { button: 0 });
      expect(screen.getByText("Nf3")).toBeInTheDocument();

      await act(async () => {
        await new Promise((r) => setTimeout(r, 260));
      });
      expect(screen.getByText("Nc6")).toBeInTheDocument();

      // Switch to Black + 10 + 5 + Max difficulty via New Match dialog
      fireEvent.click(screen.getByRole("button", { name: /new match/i }));
      fireEvent.click(screen.getByRole("button", { name: /^black$/i }));
      fireEvent.click(screen.getByRole("button", { name: /^max$/i }));
      fireEvent.click(screen.getByRole("button", { name: /10 \+ 5/i }));
      fireEvent.click(screen.getByRole("button", { name: /start match/i }));

      await act(async () => {
        await new Promise((r) => setTimeout(r, 260));
      });
      expect(screen.getByText("c4")).toBeInTheDocument();
      expect(bestMoveSpy).toHaveBeenCalledTimes(3);
      expect(bestMoveSpy.mock.calls[2][0]).toMatchObject({
        strengthMode: "max",
        untimed: false,
        wincMs: 5000,
        bincMs: 5000,
      });
    } finally {
      delete win.__TAURI_INTERNALS__;
      perfSpy.mockRestore();
      getSettingsSpy.mockRestore();
      capsSpy.mockRestore();
      listSpy.mockRestore();
      statsSpy.mockRestore();
      listenStatusSpy.mockRestore();
      listenPvSpy.mockRestore();
      initSpy.mockRestore();
      stopSpy.mockRestore();
      newGameSpy.mockRestore();
      bestMoveSpy.mockRestore();
    }
  });
});
