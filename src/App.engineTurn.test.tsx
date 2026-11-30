import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { App } from "./App";
import { DEFAULT_SETTINGS } from "./constants/themes";
import { tauriBridge } from "./services/tauriBridge";
import type { EngineStatus } from "./types/chess";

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

      // Flush bootstrap() promises
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });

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
});
