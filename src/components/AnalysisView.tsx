import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  FileUp,
  Lightbulb,
  Play,
  RotateCcw,
  Sparkles,
  Square as StopIcon,
} from "lucide-react";
import type {
  AppSettings,
  EnginePvLine,
  EngineStatus,
  GameReviewSummary,
  MoveQuality,
  RecordedMove,
} from "../types/chess";
import { tauriBridge } from "../services/tauriBridge";
import {
  STANDARD_START_FEN,
  buildPgnDocument,
  calculateCapturedMaterial,
  detectTerminalState,
  formatMoveRecord,
  parsePgnToMoves,
  parseUciMove,
  pvUciToSanList,
  validateChessFen,
} from "../utils/chessHelpers";
import { runRealGameReview } from "../utils/gameReview";
import { soundEngine } from "../utils/sound";
import { Chessboard, type BoardArrow } from "./Chessboard";
import { EvalBar, formatEvalScore } from "./EvalBar";
import { MoveHistoryPanel } from "./MoveHistoryPanel";
import { CapturedPiecesStrip } from "./CapturedPiecesStrip";

interface AnalysisViewProps {
  settings: AppSettings;
  engineStatus: EngineStatus;
  initialFen?: string;
  initialMoves?: RecordedMove[];
  title?: string;
  whiteName?: string;
  blackName?: string;
  boardSizePx: number;
}

const QUALITY_LABELS: Array<{ key: MoveQuality; label: string; color: string }> = [
  { key: "best", label: "Best", color: "text-emerald-400" },
  { key: "excellent", label: "Excellent", color: "text-teal-400" },
  { key: "good", label: "Good", color: "text-sky-400" },
  { key: "inaccuracy", label: "Inaccuracy", color: "text-amber-400" },
  { key: "mistake", label: "Mistake", color: "text-orange-400" },
  { key: "blunder", label: "Blunder", color: "text-rose-400" },
];

export const AnalysisView: React.FC<AnalysisViewProps> = ({
  settings,
  engineStatus,
  initialFen = STANDARD_START_FEN,
  initialMoves = [],
  title = "Analysis & Review Studio",
  whiteName = "White",
  blackName = "Black",
  boardSizePx,
}) => {
  const [baseFen, setBaseFen] = useState(initialFen);
  const [moves, setMoves] = useState<RecordedMove[]>(initialMoves);
  const [viewPly, setViewPly] = useState<number>(initialMoves.length);
  const [orientation, setOrientation] = useState<"white" | "black">("white");

  // Saved snapshot so user can explore freely and return to original loaded position
  const [originalSnapshot, setOriginalSnapshot] = useState<{
    fen: string;
    moves: RecordedMove[];
    ply: number;
  }>({
    fen: initialFen,
    moves: initialMoves,
    ply: initialMoves.length,
  });

  // Sync if caller passes a new game from History or Play
  useEffect(() => {
    setBaseFen(initialFen);
    setMoves(initialMoves);
    setViewPly(initialMoves.length);
    setOriginalSnapshot({
      fen: initialFen,
      moves: initialMoves,
      ply: initialMoves.length,
    });
    setReview(null);
  }, [initialFen, initialMoves]);

  const [fenInput, setFenInput] = useState(initialFen);
  const [fenError, setFenError] = useState<string | null>(null);
  const [pgnPasteOpen, setPgnPasteOpen] = useState(false);
  const [pgnInput, setPgnInput] = useState("");
  const [pgnError, setPgnError] = useState<string | null>(null);
  const [copiedFen, setCopiedFen] = useState(false);

  // Engine analysis state
  const [autoAnalyze, setAutoAnalyze] = useState(true);
  const [analysisLines, setAnalysisLines] = useState<EnginePvLine[]>([]);
  const [bestMoveUci, setBestMoveUci] = useState<string>("");
  const [analyzingPos, setAnalyzingPos] = useState(false);

  // Full game review state
  const [reviewing, setReviewing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState({ done: 0, total: 0 });
  const [review, setReview] = useState<GameReviewSummary | null>(null);
  const cancelReviewRef = useRef(false);

  const displayedFen = useMemo(() => {
    if (viewPly <= 0) return baseFen;
    const target = moves[Math.min(viewPly - 1, moves.length - 1)];
    return target ? target.fenAfter : baseFen;
  }, [baseFen, moves, viewPly]);

  useEffect(() => {
    setFenInput(displayedFen);
    setFenError(null);
  }, [displayedFen]);

  const chessAtView = useMemo(() => {
    try {
      return new Chess(displayedFen);
    } catch {
      return new Chess();
    }
  }, [displayedFen]);

  const terminal = useMemo(() => detectTerminalState(chessAtView), [chessAtView]);
  const captured = useMemo(
    () => calculateCapturedMaterial(chessAtView, baseFen),
    [chessAtView, baseFen]
  );

  // Subscribe to streaming PV events while analysis runs
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void tauriBridge.listenEnginePv((lines) => {
      if (!reviewing) {
        setAnalysisLines(lines);
        if (lines[0]?.pvUci[0]) {
          setBestMoveUci(lines[0].pvUci[0]);
        }
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [reviewing]);

  // Run Stockfish analysis whenever viewed position changes (if autoAnalyze & not running full review)
  useEffect(() => {
    if (!autoAnalyze || reviewing || !engineStatus.ready) return;
    if (terminal.isOver) {
      setAnalysisLines([]);
      setBestMoveUci("");
      return;
    }

    let cancelled = false;
    setAnalyzingPos(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await tauriBridge.engineAnalyzePosition({
          fen: displayedFen,
          movetimeMs: 2200,
          depthLimit: 24,
          multipv: 3,
        });
        if (!cancelled && !res.cancelled) {
          setAnalysisLines(res.lines);
          setBestMoveUci(res.bestMove || res.lines[0]?.pvUci[0] || "");
        }
      } catch {
        // Handled cleanly via engine status
      } finally {
        if (!cancelled) setAnalyzingPos(false);
      }
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      void tauriBridge.engineStop().catch(() => {});
    };
  }, [autoAnalyze, reviewing, engineStatus.ready, displayedFen, terminal.isOver]);

  // Keyboard navigation
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        setViewPly((p) => Math.max(0, p - 1));
      } else if (e.key === "ArrowRight") {
        setViewPly((p) => Math.min(moves.length, p + 1));
      } else if (e.key === "Home") {
        setViewPly(0);
      } else if (e.key === "End") {
        setViewPly(moves.length);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [moves.length]);

  const handleBoardMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      const baseAtPly = new Chess(displayedFen);
      try {
        const played = baseAtPly.move({ from, to, promotion });
        // Branch or append from viewPly
        const prefix = moves.slice(0, viewPly);
        const nextRecord = formatMoveRecord(played, prefix.length + 1, baseAtPly);
        const updated = [...prefix, nextRecord];
        setMoves(updated);
        setViewPly(updated.length);

        if (baseAtPly.isCheckmate() || baseAtPly.isDraw()) {
          soundEngine.play("gameEnd");
        } else if (baseAtPly.isCheck()) {
          soundEngine.play("check");
        } else if (played.isPromotion()) {
          soundEngine.play("promote");
        } else if (played.isKingsideCastle() || played.isQueensideCastle()) {
          soundEngine.play("castle");
        } else if (played.isCapture()) {
          soundEngine.play("capture");
        } else {
          soundEngine.play("move");
        }
        return true;
      } catch {
        soundEngine.play("illegal");
        return false;
      }
    },
    [displayedFen, moves, viewPly]
  );

  const handleLoadFen = () => {
    const check = validateChessFen(fenInput);
    if (!check.ok) {
      setFenError(check.error ?? "Invalid FEN");
      return;
    }
    const clean = fenInput.trim();
    setBaseFen(clean);
    setMoves([]);
    setViewPly(0);
    setOriginalSnapshot({ fen: clean, moves: [], ply: 0 });
    setReview(null);
    setFenError(null);
  };

  const handleCopyFen = async () => {
    await navigator.clipboard.writeText(displayedFen).catch(() => {});
    setCopiedFen(true);
    setTimeout(() => setCopiedFen(false), 1500);
  };

  const handleImportPgnText = (rawPgn: string) => {
    const parsed = parsePgnToMoves(rawPgn);
    if (!parsed.ok) {
      setPgnError(parsed.error ?? "Could not parse PGN");
      return;
    }
    setBaseFen(parsed.initialFen);
    setMoves(parsed.moves);
    setViewPly(parsed.moves.length);
    setOriginalSnapshot({
      fen: parsed.initialFen,
      moves: parsed.moves,
      ply: parsed.moves.length,
    });
    setReview(null);
    setPgnError(null);
    setPgnPasteOpen(false);
    setPgnInput("");
  };

  const handleOpenPgnFile = async () => {
    const content = await tauriBridge.openPgnWithDialog();
    if (content) {
      handleImportPgnText(content);
    }
  };

  const handleExportPgn = async () => {
    const pgn = buildPgnDocument({
      initialFen: baseFen,
      moves,
      result: terminal.isOver ? terminal.result : "*",
      whiteName,
      blackName,
      eventName: "ChessForge Analysis",
    });
    await tauriBridge.savePgnWithDialog("chessforge-analysis.pgn", pgn);
  };

  const handleStartReview = async () => {
    if (moves.length === 0 || !engineStatus.ready) return;
    cancelReviewRef.current = false;
    setReviewing(true);
    setReviewProgress({ done: 0, total: moves.length + 1 });
    try {
      await tauriBridge.engineStop().catch(() => {});
      const summary = await runRealGameReview(
        baseFen,
        moves,
        (done, total) => setReviewProgress({ done, total }),
        () => cancelReviewRef.current
      );
      if (summary) {
        setReview(summary);
      }
    } finally {
      setReviewing(false);
    }
  };

  const handleCancelReview = () => {
    cancelReviewRef.current = true;
    void tauriBridge.engineStop().catch(() => {});
  };

  const handleReturnToOriginal = () => {
    setBaseFen(originalSnapshot.fen);
    setMoves(originalSnapshot.moves);
    setViewPly(originalSnapshot.ply);
  };

  const isExploringAway =
    baseFen !== originalSnapshot.fen ||
    moves.length !== originalSnapshot.moves.length ||
    moves.some((m, i) => m.uci !== originalSnapshot.moves[i]?.uci);

  const lastMove =
    viewPly > 0 && moves[viewPly - 1]
      ? { from: moves[viewPly - 1].from, to: moves[viewPly - 1].to }
      : null;

  const activeReviewMove = useMemo(() => {
    if (!review || viewPly <= 0) return null;
    return review.moves.find((r) => r.ply === viewPly) ?? null;
  }, [review, viewPly]);

  const arrows: BoardArrow[] = useMemo(() => {
    const list: BoardArrow[] = [];
    if (bestMoveUci && !terminal.isOver) {
      const parsed = parseUciMove(bestMoveUci);
      if (parsed) {
        list.push({
          from: parsed.from,
          to: parsed.to,
          color: "rgba(16, 185, 129, 0.78)",
        });
      }
    }
    return list;
  }, [bestMoveUci, terminal.isOver]);

  const topLine = analysisLines[0];

  return (
    <div className="flex h-full min-h-0 flex-1 gap-5 overflow-hidden p-5">
      {/* Left: Eval Bar + Board + Quick Toolbar */}
      <div className="flex flex-col items-center justify-center gap-3">
        <div className="flex w-full items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-[var(--cf-text-primary)]">
              {title}
            </span>
            <span className="rounded bg-[var(--cf-bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--cf-text-secondary)]">
              {terminal.description}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <CapturedPiecesStrip
              capturedPieces={captured.capturedByWhite}
              capturedPieceColor="b"
              pieceStyle={settings.pieceStyle}
              materialAdvantage={captured.whiteAdvantage}
            />
            <CapturedPiecesStrip
              capturedPieces={captured.capturedByBlack}
              capturedPieceColor="w"
              pieceStyle={settings.pieceStyle}
              materialAdvantage={captured.blackAdvantage}
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {settings.showEvalBar && (
            <EvalBar
              scoreCp={topLine?.scoreCp ?? null}
              scoreMate={topLine?.scoreMate ?? null}
              orientation={orientation}
              heightPx={boardSizePx}
            />
          )}

          <Chessboard
            fen={displayedFen}
            orientation={orientation}
            boardTheme={settings.boardTheme}
            pieceStyle={settings.pieceStyle}
            showCoordinates={settings.showCoordinates}
            animatePieces={settings.animatePieces}
            interactive={!reviewing}
            allowedColor="both"
            lastMove={lastMove}
            arrows={arrows}
            boardSizePx={boardSizePx}
            onMoveAttempt={handleBoardMove}
          />
        </div>

        {/* Bottom quick controls */}
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === "white" ? "black" : "white"))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Flip
            </button>
            <button
              type="button"
              onClick={() => setAutoAnalyze((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                autoAnalyze
                  ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                  : "border-[var(--cf-border)] bg-[var(--cf-bg-panel)] text-[var(--cf-text-secondary)]"
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              Engine {autoAnalyze ? "On" : "Paused"}
            </button>
            {isExploringAway && (
              <button
                type="button"
                onClick={handleReturnToOriginal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/12 px-2.5 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Return to Original
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPgnPasteOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)]"
            >
              <FileUp className="h-3.5 w-3.5" />
              Import PGN
            </button>
            <button
              type="button"
              onClick={handleExportPgn}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)]"
            >
              <Download className="h-3.5 w-3.5" />
              Export PGN
            </button>
          </div>
        </div>
      </div>

      {/* Right Column: Engine MultiPV + Move History + Review + FEN */}
      <div className="flex min-h-0 w-[380px] shrink-0 flex-col gap-3">
        {/* Multi-PV Stockfish Lines */}
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
              Stockfish Evaluation
            </span>
            <span className="text-[11px] text-[var(--cf-text-muted)] tabular-nums">
              {analyzingPos
                ? "Analyzing..."
                : topLine
                  ? `Depth ${topLine.depth} • ${Math.round(topLine.nps / 1000)}k n/s`
                  : engineStatus.ready
                    ? "Ready"
                    : "Engine offline"}
            </span>
          </div>

          {analysisLines.length === 0 ? (
            <div className="rounded-lg bg-[var(--cf-bg-elevated)] px-3 py-2 text-xs text-[var(--cf-text-muted)]">
              {terminal.isOver
                ? terminal.description
                : autoAnalyze
                  ? "Waiting for Stockfish evaluation..."
                  : "Engine analysis paused."}
            </div>
          ) : (
            <div className="space-y-1.5">
              {analysisLines.map((line) => {
                const sans = pvUciToSanList(displayedFen, line.pvUci.slice(0, 7));
                const firstMove = line.pvUci[0];
                return (
                  <button
                    key={line.multipv}
                    type="button"
                    onClick={() => {
                      const p = firstMove ? parseUciMove(firstMove) : null;
                      if (p) handleBoardMove(p.from, p.to, p.promotion);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg bg-[var(--cf-bg-elevated)] px-2.5 py-1.5 text-left transition hover:bg-[var(--cf-bg-hover)]"
                    title="Click to play this engine line's first move"
                  >
                    <span className="min-w-[46px] rounded bg-[var(--cf-bg-panel)] px-1.5 py-0.5 text-center font-mono text-xs font-bold text-emerald-300 tabular-nums">
                      {formatEvalScore(line.scoreCp, line.scoreMate)}
                    </span>
                    <span className="truncate font-mono text-xs text-[var(--cf-text-secondary)]">
                      {sans.join(" ")}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Full Game Review Trigger & Summary */}
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
                Game Review
              </span>
            </div>

            {reviewing ? (
              <button
                type="button"
                onClick={handleCancelReview}
                className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 px-2.5 py-1 text-xs font-semibold text-rose-300 hover:bg-rose-500/30"
              >
                <StopIcon className="h-3 w-3" />
                Stop ({reviewProgress.done}/{reviewProgress.total})
              </button>
            ) : (
              <button
                type="button"
                disabled={moves.length === 0 || !engineStatus.ready}
                onClick={handleStartReview}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                <Play className="h-3 w-3" />
                Analyze Game
              </button>
            )}
          </div>

          {review && (
            <div className="mt-2.5 space-y-2 border-t border-[var(--cf-border)] pt-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-[var(--cf-bg-elevated)] px-2.5 py-1.5">
                  <div className="text-[10px] text-[var(--cf-text-muted)]">
                    White Accuracy
                  </div>
                  <div className="font-mono text-sm font-bold text-[var(--cf-text-primary)] tabular-nums">
                    {review.whiteAccuracy}%
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--cf-bg-elevated)] px-2.5 py-1.5">
                  <div className="text-[10px] text-[var(--cf-text-muted)]">
                    Black Accuracy
                  </div>
                  <div className="font-mono text-sm font-bold text-[var(--cf-text-primary)] tabular-nums">
                    {review.blackAccuracy}%
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-x-2 gap-y-1 text-[11px]">
                {QUALITY_LABELS.map((q) => (
                  <div
                    key={q.key}
                    className="flex items-center justify-between rounded bg-[var(--cf-bg-elevated)]/60 px-2 py-0.5"
                  >
                    <span className={q.color}>{q.label}</span>
                    <span className="font-mono text-[var(--cf-text-secondary)] tabular-nums">
                      {review.counts.white[q.key]}/{review.counts.black[q.key]}
                    </span>
                  </div>
                ))}
              </div>

              {activeReviewMove && (
                <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-2.5 py-1.5 text-xs">
                  <span className="font-semibold text-[var(--cf-text-primary)]">
                    {activeReviewMove.san}
                  </span>{" "}
                  is classified{" "}
                  <span className="font-semibold capitalize text-emerald-300">
                    {activeReviewMove.quality}
                  </span>
                  {activeReviewMove.bestMoveSan &&
                    activeReviewMove.bestMoveSan !== activeReviewMove.san && (
                      <span className="text-[var(--cf-text-secondary)]">
                        {" "}
                        • Best was{" "}
                        <strong className="font-mono text-emerald-300">
                          {activeReviewMove.bestMoveSan}
                        </strong>
                      </span>
                    )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* PGN Paste Drawer */}
        {pgnPasteOpen && (
          <div className="space-y-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--cf-text-secondary)]">
                Import PGN
              </span>
              <button
                type="button"
                onClick={handleOpenPgnFile}
                className="text-xs font-medium text-emerald-400 hover:underline"
              >
                Browse .pgn file...
              </button>
            </div>
            <textarea
              rows={3}
              value={pgnInput}
              onChange={(e) => setPgnInput(e.target.value)}
              placeholder="Paste PGN moves or headers..."
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-app)] p-2 font-mono text-xs text-[var(--cf-text-primary)] focus:border-emerald-500 focus:outline-none"
            />
            {pgnError && <p className="text-xs text-rose-400">{pgnError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPgnPasteOpen(false)}
                className="rounded px-2.5 py-1 text-xs text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleImportPgnText(pgnInput)}
                className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Load PGN
              </button>
            </div>
          </div>
        )}

        {/* Move History */}
        <MoveHistoryPanel
          moves={moves}
          viewPly={viewPly}
          onSelectPly={setViewPly}
          reviewedMoves={review?.moves}
        />

        {/* FEN Loader & Copy */}
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cf-text-secondary)]">
              Position FEN
            </span>
            <button
              type="button"
              onClick={handleCopyFen}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
            >
              {copiedFen ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copiedFen ? "Copied" : "Copy FEN"}
            </button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={fenInput}
              onChange={(e) => setFenInput(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--cf-text-primary)] focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleLoadFen}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--cf-text-primary)] hover:bg-[var(--cf-bg-hover)]"
            >
              Load
            </button>
          </div>
          {fenError && <p className="mt-1 text-xs text-rose-400">{fenError}</p>}
        </div>
      </div>
    </div>
  );
};
