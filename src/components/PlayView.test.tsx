import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { PlayView } from "./PlayView";
import { DEFAULT_SETTINGS, TIME_CONTROL_PRESETS } from "../constants/themes";
import { tauriBridge } from "../services/tauriBridge";
import type { EngineStatus } from "../types/chess";
import { STANDARD_START_FEN } from "../utils/chessHelpers";

const READY_ENGINE: EngineStatus = {
  ready: true,
  thinking: false,
  engineName: "Stockfish 19",
  threads: 2,
  hashMb: 128,
  strengthMode: "elo",
  elo: 1200,
  error: null,
};

describe("PlayView controls, undo/redo, pause, flip, clocks, and game termination", () => {
  it("supports free practice moves, undo, redo, board flip, pause/resume, and resign", async () => {
    const freePracticeReq = {
      mode: "free_practice" as const,
      playerColor: "white" as const,
      engineMode: "none" as const,
      engineElo: 1200,
      timeControl: TIME_CONTROL_PRESETS[0],
      initialFen: STANDARD_START_FEN,
      playVsEngineInCustomFen: false,
    };
    const { container } = render(
      <PlayView
        settings={DEFAULT_SETTINGS}
        engineStatus={READY_ENGINE}
        boardSizePx={480}
        pendingResumeGame={null}
        onClearPendingResume={vi.fn()}
        onOpenNewGameModal={vi.fn()}
        newGameRequest={freePracticeReq}
        onConsumeNewGameRequest={vi.fn()}
        onGameSaved={vi.fn()}
        onOpenInAnalysis={vi.fn()}
        onRestartEngine={vi.fn()}
      />
    );

    // Play 1. e4
    const e2 = container.querySelector('[data-square="e2"]')!;
    const e4 = container.querySelector('[data-square="e4"]')!;
    fireEvent.pointerDown(e2, { button: 0 });
    fireEvent.pointerDown(e4, { button: 0 });
    expect(screen.getByText("e4")).toBeInTheDocument();

    // Flip board -> h1 becomes first square
    fireEvent.click(screen.getByRole("button", { name: /flip/i }));
    const squaresAfterFlip = container.querySelectorAll("[data-square]");
    expect(squaresAfterFlip[0].getAttribute("data-square")).toBe("h1");

    // Undo -> e4 disappears
    fireEvent.click(screen.getByRole("button", { name: /undo/i }));
    await Promise.resolve();
    expect(screen.queryByText("e4")).not.toBeInTheDocument();

    // Redo -> e4 returns
    fireEvent.click(screen.getByRole("button", { name: /redo/i }));
    expect(screen.getByText("e4")).toBeInTheDocument();

    // Pause and Resume
    fireEvent.click(screen.getByRole("button", { name: /pause/i }));
    expect(screen.getByText(/game paused/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /resume/i }));
    expect(screen.queryByText(/game paused/i)).not.toBeInTheDocument();

    // Resign
    fireEvent.click(screen.getByRole("button", { name: /resign match/i }));
    expect(screen.getByText(/resigned/i)).toBeInTheDocument();
  });

  it("handles timed clocks, increment, pause stopping clock, and timeout termination", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let now = 1000;
    const perfSpy = vi.spyOn(performance, "now").mockImplementation(() => now);

    try {
      const timedReq = {
        mode: "timed_practice" as const,
        playerColor: "white" as const,
        engineMode: "none" as const,
        engineElo: 1200,
        timeControl: {
          id: "custom",
          label: "2s + 2s",
          untimed: false,
          whiteInitialMs: 2000,
          blackInitialMs: 2000,
          incrementMs: 2000,
          delayMs: 0,
        },
        initialFen: STANDARD_START_FEN,
        playVsEngineInCustomFen: false,
      };
      const { container } = render(
        <PlayView
          settings={DEFAULT_SETTINGS}
          engineStatus={READY_ENGINE}
          boardSizePx={480}
          pendingResumeGame={null}
          onClearPendingResume={vi.fn()}
          onOpenNewGameModal={vi.fn()}
          newGameRequest={timedReq}
          onConsumeNewGameRequest={vi.fn()}
          onGameSaved={vi.fn()}
          onOpenInAnalysis={vi.fn()}
          onRestartEngine={vi.fn()}
        />
      );

      // White waits 500ms then plays e4 -> gets +2000ms increment (2000 - 500 + 2000 = 3500ms)
      now += 500;
      const e2 = container.querySelector('[data-square="e2"]')!;
      const e4 = container.querySelector('[data-square="e4"]')!;
      fireEvent.pointerDown(e2, { button: 0 });
      fireEvent.pointerDown(e4, { button: 0 });
      expect(screen.getByTestId("clock-w")).toHaveTextContent("00:03.5");

      // Pause Black's clock for 5000ms -> Black clock should stay 00:02.0
      fireEvent.click(screen.getByRole("button", { name: /pause/i }));
      now += 5000;
      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      expect(screen.getByTestId("clock-b")).toHaveTextContent("00:02.0");

      // Resume and let Black run out of time (2100ms)
      fireEvent.click(screen.getByRole("button", { name: /resume/i }));
      now += 2100;
      await act(async () => {
        vi.advanceTimersByTime(100);
      });

      expect(screen.getByText(/Time expired/i)).toBeInTheDocument();
    } finally {
      perfSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it("triggers Stockfish engine move automatically after player moves vs Computer", async () => {
    const spy = vi
      .spyOn(tauriBridge, "engineGetBestMove")
      .mockResolvedValue({
        bestMove: "e7e5",
        ponder: null,
        scoreCp: 20,
        scoreMate: null,
        depth: 6,
        nodes: 1000,
        nps: 50000,
        timeMs: 20,
        pv: ["e7e5"],
        cancelled: false,
      });

    try {
      const vsCpuReq = {
        mode: "vs_computer" as const,
        playerColor: "white" as const,
        engineMode: "elo" as const,
        engineElo: 1200,
        timeControl: TIME_CONTROL_PRESETS[0],
        initialFen: STANDARD_START_FEN,
        playVsEngineInCustomFen: false,
      };
      const { container } = render(
        <PlayView
          settings={DEFAULT_SETTINGS}
          engineStatus={READY_ENGINE}
          boardSizePx={480}
          pendingResumeGame={null}
          onClearPendingResume={vi.fn()}
          onOpenNewGameModal={vi.fn()}
          newGameRequest={vsCpuReq}
          onConsumeNewGameRequest={vi.fn()}
          onGameSaved={vi.fn()}
          onOpenInAnalysis={vi.fn()}
          onRestartEngine={vi.fn()}
        />
      );

      const e2 = container.querySelector('[data-square="e2"]')!;
      const e4 = container.querySelector('[data-square="e4"]')!;
      fireEvent.pointerDown(e2, { button: 0 });
      fireEvent.pointerDown(e4, { button: 0 });
      expect(screen.getByText("e4")).toBeInTheDocument();

      await act(async () => {
        await new Promise((r) => setTimeout(r, 250));
      });

      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).toMatchObject({
        strengthMode: "elo",
        elo: 1200,
        untimed: true,
      });
      expect(screen.getByText("e5")).toBeInTheDocument();

      // Switch difficulty mid-game via EngineInfoPanel selector to Maximum -> configures Stockfish
      const configureSpy = vi
        .spyOn(tauriBridge, "engineConfigure")
        .mockResolvedValue({ ...READY_ENGINE, strengthMode: "max" });
      const select = screen.getByLabelText("Match Engine Difficulty");
      fireEvent.change(select, { target: { value: "max" } });
      expect(configureSpy).toHaveBeenCalledWith(
        expect.objectContaining({ strengthMode: "max" })
      );
      configureSpy.mockRestore();
    } finally {
      spy.mockRestore();
    }
  });
});
