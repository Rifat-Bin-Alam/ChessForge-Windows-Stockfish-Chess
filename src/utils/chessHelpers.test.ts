import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import {
  STANDARD_START_FEN,
  buildPgnDocument,
  calculateCapturedMaterial,
  detectTerminalState,
  formatClockMs,
  formatMoveRecord,
  getOrderedSquares,
  parsePgnToMoves,
  pvUciToSanList,
  validateChessFen,
} from "./chessHelpers";
import type { RecordedMove } from "../types/chess";

describe("chessHelpers & chess rules", () => {
  it("handles legal moves, castling, en passant, and promotion", () => {
    const chess = new Chess();
    // Play moves leading to kingside castling
    const seq = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "O-O"];
    for (const san of seq) {
      const m = chess.move(san);
      expect(m).toBeTruthy();
    }
    expect(chess.get("g1")?.type).toBe("k");
    expect(chess.get("f1")?.type).toBe("r");

    // En passant test
    const ep = new Chess("rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3");
    const epMove = ep.move({ from: "e5", to: "d6" });
    expect(epMove.isEnPassant()).toBe(true);
    expect(ep.get("d5")).toBeUndefined();

    // Promotion test
    const promo = new Chess("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
    const pm = promo.move({ from: "a7", to: "a8", promotion: "n" });
    expect(pm.isPromotion()).toBe(true);
    expect(promo.get("a8")?.type).toBe("n");

    // Illegal move rejected
    expect(() => chess.move({ from: "a1", to: "h8" })).toThrow();
  });

  it("detects checkmate, stalemate, insufficient material, threefold repetition, and 50-move rule", () => {
    // Checkmate (Fool's mate)
    const mate = new Chess();
    mate.move("f3");
    mate.move("e5");
    mate.move("g4");
    mate.move("Qh4#");
    expect(detectTerminalState(mate)).toMatchObject({
      isOver: true,
      result: "0-1",
      reason: "checkmate",
    });

    // Stalemate
    const stale = new Chess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
    expect(detectTerminalState(stale)).toMatchObject({
      isOver: true,
      result: "1/2-1/2",
      reason: "stalemate",
    });

    // Insufficient material (K+B vs K)
    const insuff = new Chess("8/8/8/4k3/8/8/3B4/4K3 w - - 0 1");
    expect(detectTerminalState(insuff)).toMatchObject({
      isOver: true,
      result: "1/2-1/2",
      reason: "insufficient_material",
    });

    // Threefold repetition
    const rep = new Chess();
    for (let i = 0; i < 2; i++) {
      rep.move("Nf3");
      rep.move("Nf6");
      rep.move("Ng1");
      rep.move("Ng8");
    }
    expect(detectTerminalState(rep)).toMatchObject({
      isOver: true,
      result: "1/2-1/2",
      reason: "threefold_repetition",
    });

    // 50-move rule (halfmove clock = 100)
    const fifty = new Chess("4k3/8/8/8/8/8/8/4K2R w - - 100 60");
    expect(detectTerminalState(fifty)).toMatchObject({
      isOver: true,
      result: "1/2-1/2",
      reason: "fifty_move_rule",
    });
  });

  it("validates FENs and converts PV UCI moves to SAN", () => {
    expect(validateChessFen(STANDARD_START_FEN).ok).toBe(true);
    expect(validateChessFen("invalid fen string").ok).toBe(false);
    expect(validateChessFen("").ok).toBe(false);

    const sans = pvUciToSanList(STANDARD_START_FEN, ["e2e4", "e7e5", "g1f3"]);
    expect(sans).toEqual(["e4", "e5", "Nf3"]);
  });

  it("round-trips PGN export and import cleanly", () => {
    const chess = new Chess();
    const recorded: RecordedMove[] = [];
    for (const san of ["d4", "d5", "c4", "e6"]) {
      const m = chess.move(san);
      recorded.push(formatMoveRecord(m, recorded.length + 1, chess));
    }

    const pgn = buildPgnDocument({
      initialFen: STANDARD_START_FEN,
      moves: recorded,
      result: "*",
      whiteName: "Player",
      blackName: "Stockfish (1200)",
      timeControlLabel: "10 min",
    });

    const parsed = parsePgnToMoves(pgn);
    expect(parsed.ok).toBe(true);
    expect(parsed.moves.map((m) => m.san)).toEqual(["d4", "d5", "c4", "e6"]);
    expect(parsed.headers.White).toBe("Player");
  });

  it("computes captured material and flipped square ordering", () => {
    const c = new Chess("rnbqkbnr/pppp1ppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2");
    const cap = calculateCapturedMaterial(c);
    expect(cap.capturedByWhite).toEqual(["p"]);
    expect(cap.whiteAdvantage).toBe(1);

    const whiteOrder = getOrderedSquares(false);
    const blackOrder = getOrderedSquares(true);
    expect(whiteOrder[0]).toBe("a8");
    expect(whiteOrder[63]).toBe("h1");
    expect(blackOrder[0]).toBe("h1");
    expect(blackOrder[63]).toBe("a8");

    expect(formatClockMs(125_000)).toBe("02:05");
    expect(formatClockMs(9_400)).toBe("00:09.4");
  });
});
