import { Chess } from "chess.js";
import type {
  EnginePvLine,
  GameReviewSummary,
  MoveQuality,
  PieceColor,
  RecordedMove,
  ReviewedMove,
} from "../types/chess";
import { tauriBridge } from "../services/tauriBridge";
import { parseUciMove } from "./chessHelpers";

export function scoreToEffectiveCp(
  scoreCp: number | null,
  scoreMate: number | null
): number {
  if (scoreMate !== null) {
    return scoreMate > 0
      ? 10_000 - Math.min(99, scoreMate) * 50
      : -10_000 + Math.min(99, Math.abs(scoreMate)) * 50;
  }
  return scoreCp ?? 0;
}

export function cpToWhiteWinProbability(cp: number): number {
  const clamped = Math.max(-2000, Math.min(2000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

export function classifyMoveByWinProbLoss(
  winProbLoss: number,
  playedBestMove: boolean
): MoveQuality {
  if (playedBestMove || winProbLoss <= 0.6) return "best";
  if (winProbLoss <= 2.2) return "excellent";
  if (winProbLoss <= 5.5) return "good";
  if (winProbLoss <= 11.0) return "inaccuracy";
  if (winProbLoss <= 22.0) return "mistake";
  return "blunder";
}

function emptyQualityCounts(): Record<MoveQuality, number> {
  return {
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
    book: 0,
  };
}

function moveAccuracyFromLoss(loss: number): number {
  const acc = 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

function uciToSanSafe(fen: string, uci: string): string {
  const parsed = parseUciMove(uci);
  if (!parsed) return uci;
  try {
    const c = new Chess(fen);
    const m = c.move(parsed);
    return m.san;
  } catch {
    return uci;
  }
}

export async function runRealGameReview(
  initialFen: string,
  moves: RecordedMove[],
  onProgress: (completed: number, total: number) => void,
  shouldCancel: () => boolean
): Promise<GameReviewSummary | null> {
  if (moves.length === 0) {
    return {
      whiteAccuracy: 100,
      blackAccuracy: 100,
      moves: [],
      counts: {
        white: emptyQualityCounts(),
        black: emptyQualityCounts(),
      },
    };
  }

  const totalPositions = moves.length + 1;
  const evals: Array<{
    cp: number;
    bestMoveUci: string;
    line: EnginePvLine | null;
  }> = [];

  const positions = [initialFen, ...moves.map((m) => m.fenAfter)];

  for (let i = 0; i < positions.length; i++) {
    if (shouldCancel()) {
      await tauriBridge.engineStop().catch(() => {});
      return null;
    }

    const posFen = positions[i];
    const chess = new Chess(posFen);
    if (chess.isCheckmate()) {
      const winnerSign = chess.turn() === "w" ? -10_000 : 10_000;
      evals.push({ cp: winnerSign, bestMoveUci: "", line: null });
      onProgress(i + 1, totalPositions);
      continue;
    }
    if (chess.isDraw()) {
      evals.push({ cp: 0, bestMoveUci: "", line: null });
      onProgress(i + 1, totalPositions);
      continue;
    }

    const res = await tauriBridge.engineAnalyzePosition({
      fen: posFen,
      movetimeMs: 180,
      depthLimit: 11,
      multipv: 1,
    });

    if (res.cancelled || shouldCancel()) {
      return null;
    }

    const topLine = res.lines[0] ?? null;
    const cp = scoreToEffectiveCp(
      topLine?.scoreCp ?? null,
      topLine?.scoreMate ?? null
    );
    evals.push({
      cp,
      bestMoveUci: res.bestMove || topLine?.pvUci[0] || "",
      line: topLine,
    });
    onProgress(i + 1, totalPositions);
  }

  const reviewed: ReviewedMove[] = [];
  const counts = {
    white: emptyQualityCounts(),
    black: emptyQualityCounts(),
  };
  const whiteAccs: number[] = [];
  const blackAccs: number[] = [];

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    const before = evals[i];
    const after = evals[i + 1];

    const whiteWinBefore = cpToWhiteWinProbability(before.cp);
    const whiteWinAfter = cpToWhiteWinProbability(after.cp);

    const moverColor: PieceColor = move.color;
    const winProbBefore =
      moverColor === "w" ? whiteWinBefore : 100 - whiteWinBefore;
    const winProbAfter =
      moverColor === "w" ? whiteWinAfter : 100 - whiteWinAfter;

    const winProbLoss = Math.max(0, winProbBefore - winProbAfter);
    const moverBeforeCp = moverColor === "w" ? before.cp : -before.cp;
    const moverAfterCp = moverColor === "w" ? after.cp : -after.cp;
    const cpLoss = Math.max(0, moverBeforeCp - moverAfterCp);

    const playedBest =
      before.bestMoveUci !== "" && move.uci === before.bestMoveUci;
    const quality = classifyMoveByWinProbLoss(winProbLoss, playedBest);
    const bestMoveSan = before.bestMoveUci
      ? uciToSanSafe(move.fenBefore, before.bestMoveUci)
      : move.san;

    reviewed.push({
      ply: move.ply,
      san: move.san,
      uci: move.uci,
      color: moverColor,
      evalBeforeCp: before.cp,
      evalAfterCp: after.cp,
      bestMoveUci: before.bestMoveUci,
      bestMoveSan,
      cpLoss,
      winProbBefore,
      winProbAfter,
      quality,
    });

    const acc = moveAccuracyFromLoss(winProbLoss);
    if (moverColor === "w") {
      counts.white[quality] += 1;
      whiteAccs.push(acc);
    } else {
      counts.black[quality] += 1;
      blackAccs.push(acc);
    }
  }

  const avg = (arr: number[]) =>
    arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 100;

  return {
    whiteAccuracy: Math.round(avg(whiteAccs) * 10) / 10,
    blackAccuracy: Math.round(avg(blackAccs) * 10) / 10,
    moves: reviewed,
    counts,
  };
}
