import { Chess, validateFen, type Move, type Square } from "chess.js";
import type {
  GameResult,
  GameResultReason,
  PieceColor,
  PieceStyleId,
  PieceSymbol,
  RecordedMove,
} from "../types/chess";

export const STANDARD_START_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
export const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"] as const;

export const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function getPieceAssetUrl(
  style: PieceStyleId,
  color: PieceColor,
  type: PieceSymbol
): string {
  return `/pieces/${style}/${color}${type.toUpperCase()}.svg`;
}

export function getOrderedSquares(flipped: boolean): Square[] {
  const ranks = flipped ? [...RANKS].reverse() : RANKS;
  const files = flipped ? [...FILES].reverse() : FILES;
  const squares: Square[] = [];
  for (const r of ranks) {
    for (const f of files) {
      squares.push(`${f}${r}` as Square);
    }
  }
  return squares;
}

export function isLightSquare(square: Square): boolean {
  const fileIndex = square.charCodeAt(0) - "a".charCodeAt(0);
  const rankIndex = Number(square[1]) - 1;
  return (fileIndex + rankIndex) % 2 === 1;
}

export function validateChessFen(fen: string): { ok: boolean; error?: string } {
  const trimmed = fen.trim();
  if (!trimmed) {
    return { ok: false, error: "FEN string cannot be empty." };
  }
  const result = validateFen(trimmed);
  if (!result.ok) {
    return { ok: false, error: result.error ?? "Invalid FEN position." };
  }
  return { ok: true };
}

export function parseUciMove(uci: string): {
  from: string;
  to: string;
  promotion?: string;
} | null {
  const clean = uci.trim();
  if (clean.length < 4 || clean.length > 5) return null;
  const from = clean.slice(0, 2);
  const to = clean.slice(2, 4);
  const promotion = clean.length === 5 ? clean[4].toLowerCase() : undefined;
  return { from, to, promotion };
}

export function pvUciToSanList(fen: string, pvUci: string[]): string[] {
  const temp = new Chess(fen);
  const sans: string[] = [];
  for (const uci of pvUci) {
    const parsed = parseUciMove(uci);
    if (!parsed) break;
    try {
      const m = temp.move(parsed);
      if (!m) break;
      sans.push(m.san);
    } catch {
      break;
    }
  }
  return sans;
}

export interface CapturedMaterialInfo {
  capturedByWhite: PieceSymbol[];
  capturedByBlack: PieceSymbol[];
  whiteAdvantage: number;
  blackAdvantage: number;
}

const STARTING_COUNTS: Record<PieceColor, Record<Exclude<PieceSymbol, "k">, number>> = {
  w: { q: 1, r: 2, b: 2, n: 2, p: 8 },
  b: { q: 1, r: 2, b: 2, n: 2, p: 8 },
};

const CAPTURE_ORDER: Exclude<PieceSymbol, "k">[] = ["q", "r", "b", "n", "p"];

export function calculateCapturedMaterial(
  chess: Chess,
  initialFen = STANDARD_START_FEN
): CapturedMaterialInfo {
  const startBoard = new Chess(initialFen).board();
  const baseCounts: Record<PieceColor, Record<Exclude<PieceSymbol, "k">, number>> = {
    w: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    b: { q: 0, r: 0, b: 0, n: 0, p: 0 },
  };

  if (initialFen === STANDARD_START_FEN) {
    baseCounts.w = { ...STARTING_COUNTS.w };
    baseCounts.b = { ...STARTING_COUNTS.b };
  } else {
    for (const row of startBoard) {
      for (const cell of row) {
        if (cell && cell.type !== "k") {
          baseCounts[cell.color][cell.type] += 1;
        }
      }
    }
  }

  const currentCounts: Record<PieceColor, Record<Exclude<PieceSymbol, "k">, number>> = {
    w: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    b: { q: 0, r: 0, b: 0, n: 0, p: 0 },
  };

  let whiteMaterial = 0;
  let blackMaterial = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.type !== "k") {
        currentCounts[cell.color][cell.type] += 1;
        if (cell.color === "w") whiteMaterial += PIECE_VALUES[cell.type];
        else blackMaterial += PIECE_VALUES[cell.type];
      }
    }
  }

  const capturedByWhite: PieceSymbol[] = [];
  const capturedByBlack: PieceSymbol[] = [];

  for (const p of CAPTURE_ORDER) {
    const missingBlack = Math.max(0, baseCounts.b[p] - currentCounts.b[p]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(p);

    const missingWhite = Math.max(0, baseCounts.w[p] - currentCounts.w[p]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(p);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: Math.max(0, whiteMaterial - blackMaterial),
    blackAdvantage: Math.max(0, blackMaterial - whiteMaterial),
  };
}

export function detectTerminalState(chess: Chess): {
  isOver: boolean;
  result: GameResult;
  reason: GameResultReason;
  description: string;
} {
  if (chess.isCheckmate()) {
    const winner = chess.turn() === "w" ? "Black" : "White";
    const result: GameResult = chess.turn() === "w" ? "0-1" : "1-0";
    return {
      isOver: true,
      result,
      reason: "checkmate",
      description: `Checkmate — ${winner} wins`,
    };
  }
  if (chess.isStalemate()) {
    return {
      isOver: true,
      result: "1/2-1/2",
      reason: "stalemate",
      description: "Draw by stalemate",
    };
  }
  if (chess.isInsufficientMaterial()) {
    return {
      isOver: true,
      result: "1/2-1/2",
      reason: "insufficient_material",
      description: "Draw by insufficient material",
    };
  }
  if (chess.isThreefoldRepetition()) {
    return {
      isOver: true,
      result: "1/2-1/2",
      reason: "threefold_repetition",
      description: "Draw by threefold repetition",
    };
  }
  if (chess.isDrawByFiftyMoves()) {
    return {
      isOver: true,
      result: "1/2-1/2",
      reason: "fifty_move_rule",
      description: "Draw by 50-move rule",
    };
  }
  if (chess.isDraw()) {
    return {
      isOver: true,
      result: "1/2-1/2",
      reason: "draw_agreement",
      description: "Game drawn",
    };
  }
  return {
    isOver: false,
    result: "*",
    reason: "in_progress",
    description: chess.isCheck()
      ? `${chess.turn() === "w" ? "White" : "Black"} is in check`
      : `${chess.turn() === "w" ? "White" : "Black"} to move`,
  };
}

export function formatMoveRecord(
  move: Move,
  ply: number,
  afterChess: Chess,
  elapsedWhiteMs?: number,
  elapsedBlackMs?: number
): RecordedMove {
  const moveNumber = Math.ceil(ply / 2);
  return {
    ply,
    moveNumber,
    color: move.color,
    san: move.san,
    uci: `${move.from}${move.to}${move.promotion ?? ""}`,
    from: move.from,
    to: move.to,
    promotion: move.promotion,
    captured: move.captured,
    fenBefore: move.before,
    fenAfter: move.after,
    isCheck: afterChess.isCheck(),
    isCheckmate: afterChess.isCheckmate(),
    elapsedWhiteMs,
    elapsedBlackMs,
  };
}

export function buildPgnDocument(params: {
  initialFen: string;
  moves: RecordedMove[];
  result: GameResult;
  whiteName: string;
  blackName: string;
  eventName?: string;
  timeControlLabel?: string;
  dateStr?: string;
}): string {
  const chess = new Chess(params.initialFen);
  const dateTag =
    params.dateStr ?? new Date().toISOString().slice(0, 10).replace(/-/g, ".");
  chess.setHeader("Event", params.eventName ?? "ChessForge Match");
  chess.setHeader("Site", "ChessForge Desktop");
  chess.setHeader("Date", dateTag);
  chess.setHeader("White", params.whiteName);
  chess.setHeader("Black", params.blackName);
  if (params.timeControlLabel) {
    chess.setHeader("TimeControl", params.timeControlLabel);
  }
  chess.setHeader("Result", params.result);
  if (params.initialFen !== STANDARD_START_FEN) {
    chess.setHeader("SetUp", "1");
    chess.setHeader("FEN", params.initialFen);
  }

  for (const m of params.moves) {
    chess.move({
      from: m.from,
      to: m.to,
      promotion: m.promotion,
    });
  }

  return chess.pgn();
}

export function parsePgnToMoves(pgn: string): {
  ok: boolean;
  initialFen: string;
  moves: RecordedMove[];
  headers: Record<string, string>;
  error?: string;
} {
  try {
    const loaded = new Chess();
    loaded.loadPgn(pgn);
    const headers = loaded.getHeaders();
    const initialFen = headers.FEN ?? STANDARD_START_FEN;
    const verboseHistory = loaded.history({ verbose: true });

    const replay = new Chess(initialFen);
    const moves: RecordedMove[] = [];
    verboseHistory.forEach((m, index) => {
      const played = replay.move({
        from: m.from,
        to: m.to,
        promotion: m.promotion,
      });
      moves.push(formatMoveRecord(played, index + 1, replay));
    });

    return {
      ok: true,
      initialFen,
      moves,
      headers,
    };
  } catch (err) {
    return {
      ok: false,
      initialFen: STANDARD_START_FEN,
      moves: [],
      headers: {},
      error: err instanceof Error ? err.message : "Invalid PGN format.",
    };
  }
}

export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.floor(clamped / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (clamped < 20_000 && clamped > 0) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(
      2,
      "0"
    )}.${tenths}`;
  }
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(
      seconds
    ).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(
    2,
    "0"
  )}`;
}

export function formatDurationCompact(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min === 0) return `${sec}s`;
  if (min < 60) return `${min}m ${sec}s`;
  const hrs = Math.floor(min / 60);
  return `${hrs}h ${min % 60}m`;
}
