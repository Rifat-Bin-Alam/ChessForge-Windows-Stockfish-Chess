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

  it("does not initialize a phantom match, clock, or engine search if rendered without a start or resume request", () => {
    const spy = vi.spyOn(tauriBridge, "engineGetBestMove");
    const saveSpy = vi.spyOn(tauriBridge, "saveGame");
    const onOpenNewGameModal = vi.fn();

    try {
      const { container } = render(
        <PlayView
          settings={DEFAULT_SETTINGS}
          engineStatus={READY_ENGINE}
          boardSizePx={480}
          pendingResumeGame={null}
          onClearPendingResume={vi.fn()}
          onOpenNewGameModal={onOpenNewGameModal}
          newGameRequest={null}
          onConsumeNewGameRequest={vi.fn()}
          onGameSaved={vi.fn()}
          onOpenInAnalysis={vi.fn()}
          onRestartEngine={vi.fn()}
        />
      );

      expect(
        container.querySelector('[data-testid="chessboard-root"]')
      ).not.toBeInTheDocument();
      expect(screen.getByText(/no active game session/i)).toBeInTheDocument();
      expect(spy).not.toHaveBeenCalled();
      expect(saveSpy).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: /new game/i }));
      expect(onOpenNewGameModal).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
      saveSpy.mockRestore();
    }
  });

  it("sends strictly integer wtimeMs/btimeMs/wincMs/bincMs across timed presets when performance.now() returns fractional floats (White & Black, pause/resume, restart)", async () => {
    let now = 1000.375;
    const perfSpy = vi.spyOn(performance, "now").mockImplementation(() => now);
    const engineReplies = ["e7e5", "b8c6", "d2d4", "e2e4", "g1f3"];
    let idx = 0;

    const spy = vi
      .spyOn(tauriBridge, "engineGetBestMove")
      .mockImplementation(async (params) => {
        // Every timed numeric argument sent toward Rust Option<u64> MUST be an exact integer
        expect(params.untimed).toBe(false);
        expect(Number.isInteger(params.wtimeMs)).toBe(true);
        expect(Number.isInteger(params.btimeMs)).toBe(true);
        expect(Number.isInteger(params.wincMs)).toBe(true);
        expect(Number.isInteger(params.bincMs)).toBe(true);

        const move = engineReplies[idx++] ?? "a7a6";
        now += 123.625;
        return {
          bestMove: move,
          ponder: null,
          scoreCp: 10,
          scoreMate: null,
          depth: 8,
          nodes: 4000,
          nps: 80000,
          timeMs: 124,
          pv: [move],
          cancelled: false,
        };
      });

    try {
      const testedPresets = ["1+0", "3+0", "3+2", "5+0", "5+3", "10+5", "30+20"];
      for (const presetId of testedPresets) {
        idx = 0;
        const tc = TIME_CONTROL_PRESETS.find((t) => t.id === presetId)!;
        const req = {
          mode: "vs_computer" as const,
          playerColor: "white" as const,
          engineMode: "elo" as const,
          engineElo: 1600,
          timeControl: tc,
          initialFen: STANDARD_START_FEN,
          playVsEngineInCustomFen: false,
        };

        const { container, unmount } = render(
          <PlayView
            settings={DEFAULT_SETTINGS}
            engineStatus={READY_ENGINE}
            boardSizePx={480}
            pendingResumeGame={null}
            onClearPendingResume={vi.fn()}
            onOpenNewGameModal={vi.fn()}
            newGameRequest={req}
            onConsumeNewGameRequest={vi.fn()}
            onGameSaved={vi.fn()}
            onOpenInAnalysis={vi.fn()}
            onRestartEngine={vi.fn()}
          />
        );

        // Move 1 after fractional elapsed time (1437.419 ms)
        now += 1437.419;
        fireEvent.pointerDown(container.querySelector('[data-square="e2"]')!, { button: 0 });
        fireEvent.pointerDown(container.querySelector('[data-square="e4"]')!, { button: 0 });
        expect(screen.getByText("e4")).toBeInTheDocument();

        await act(async () => {
          await new Promise((r) => setTimeout(r, 150));
        });
        expect(screen.getByText("e5")).toBeInTheDocument();

        // Pause & Resume mid-game after fractional elapsed time, then play Move 2
        now += 612.833;
        fireEvent.click(screen.getByRole("button", { name: /pause/i }));
        now += 900.5;
        fireEvent.click(screen.getByRole("button", { name: /resume/i }));
        now += 841.219;

        fireEvent.pointerDown(container.querySelector('[data-square="g1"]')!, { button: 0 });
        fireEvent.pointerDown(container.querySelector('[data-square="f3"]')!, { button: 0 });
        expect(screen.getByText("Nf3")).toBeInTheDocument();

        await act(async () => {
          await new Promise((r) => setTimeout(r, 150));
        });
        expect(screen.getByText("Nc6")).toBeInTheDocument();
        unmount();
      }

      // Player as Black in timed 3+2 match: Stockfish opens 1.d4, Player plays 1...e5 (fractional clock), Stockfish replies 2.e4
      idx = 2;
      const tc32 = TIME_CONTROL_PRESETS.find((t) => t.id === "3+2")!;
      const blackReq = {
        mode: "vs_computer" as const,
        playerColor: "black" as const,
        engineMode: "max" as const,
        engineElo: 1200,
        timeControl: tc32,
        initialFen: STANDARD_START_FEN,
        playVsEngineInCustomFen: false,
      };

      const { container, unmount } = render(
        <PlayView
          settings={DEFAULT_SETTINGS}
          engineStatus={READY_ENGINE}
          boardSizePx={480}
          pendingResumeGame={null}
          onClearPendingResume={vi.fn()}
          onOpenNewGameModal={vi.fn()}
          newGameRequest={blackReq}
          onConsumeNewGameRequest={vi.fn()}
          onGameSaved={vi.fn()}
          onOpenInAnalysis={vi.fn()}
          onRestartEngine={vi.fn()}
        />
      );

      await act(async () => {
        await new Promise((r) => setTimeout(r, 150));
      });
      expect(screen.getByText("d4")).toBeInTheDocument();

      now += 1511.777;
      fireEvent.pointerDown(container.querySelector('[data-square="e7"]')!, { button: 0 });
      fireEvent.pointerDown(container.querySelector('[data-square="e5"]')!, { button: 0 });
      expect(screen.getByText("e5")).toBeInTheDocument();

      await act(async () => {
        await new Promise((r) => setTimeout(r, 150));
      });
      expect(screen.getByText("e4")).toBeInTheDocument();

      // Restart timed Black match -> Stockfish opens White move 1 again
      idx = 4;
      fireEvent.click(screen.getByRole("button", { name: /^restart$/i }));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 150));
      });
      expect(screen.getByText("Nf3")).toBeInTheDocument();
      unmount();
    } finally {
      spy.mockRestore();
      perfSpy.mockRestore();
    }
  }, 15_000);

  it("sanitizes floating-point clock parameters into exact integers at the tauriBridge IPC boundary", async () => {
    const win = window as unknown as Record<string, unknown>;
    const invokeCalls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
    win.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, args: Record<string, unknown>) => {
        invokeCalls.push({ cmd, args });
        return {
          bestMove: "e7e5",
          ponder: null,
          scoreCp: 10,
          scoreMate: null,
          depth: 6,
          nodes: 1000,
          nps: 50000,
          timeMs: 20,
          pv: ["e7e5"],
          cancelled: false,
        };
      },
    };

    try {
      await tauriBridge.engineGetBestMove({
        fen: STANDARD_START_FEN,
        strengthMode: "elo",
        elo: 1600.4,
        untimed: false,
        wtimeMs: 598765.7999999998,
        btimeMs: 599908.3333,
        wincMs: 2000.6,
        bincMs: 0.2,
      });

      expect(invokeCalls).toHaveLength(1);
      const { args } = invokeCalls[0];
      expect(args.wtimeMs).toBe(598766);
      expect(args.btimeMs).toBe(599908);
      expect(args.wincMs).toBe(2001);
      expect(args.bincMs).toBe(0);
      expect(args.elo).toBe(1600);
      expect(Number.isInteger(args.wtimeMs)).toBe(true);
      expect(Number.isInteger(args.btimeMs)).toBe(true);
    } finally {
      delete win.__TAURI_INTERNALS__;
    }
  });
});
