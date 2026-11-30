import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Chess } from "chess.js";
import {
  ArrowLeftRight,
  BookmarkCheck,
  Check,
  Copy,
  Flag,
  Handshake,
  Lightbulb,
  Microscope,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Undo2,
} from "lucide-react";
import { getDifficultyTier, TIME_CONTROL_PRESETS } from "../constants/themes";
import { tauriBridge } from "../services/tauriBridge";
import type {
  AppSettings,
  EnginePvLine,
  EngineStatus,
  GameMode,
  GameResult,
  GameResultReason,
  PieceColor,
  RecordedMove,
  SaveGamePayload,
  SavedGameRecord,
  TimeControlConfig,
} from "../types/chess";
import {
  STANDARD_START_FEN,
  buildPgnDocument,
  calculateCapturedMaterial,
  detectTerminalState,
  formatMoveRecord,
  parsePgnToMoves,
  parseUciMove,
  validateChessFen,
} from "../utils/chessHelpers";
import { soundEngine } from "../utils/sound";
import { Chessboard, type BoardArrow } from "./Chessboard";
import { EngineInfoPanel } from "./EngineInfoPanel";
import { EvalBar } from "./EvalBar";
import { MoveHistoryPanel } from "./MoveHistoryPanel";
import type { StartGameOptions } from "./NewGameModal";
import { PlayerCard } from "./PlayerCard";

export interface ActiveMatchState {
  id: string;
  mode: GameMode;
  playerColor: PieceColor | "both";
  engineMode: "elo" | "max" | "none";
  engineElo: number;
  timeControl: TimeControlConfig;
  initialFen: string;
  whiteName: string;
  blackName: string;
}

interface PlayViewProps {
  settings: AppSettings;
  engineStatus: EngineStatus;
  boardSizePx: number;
  pendingResumeGame: SavedGameRecord | null;
  onClearPendingResume: () => void;
  onOpenNewGameModal: () => void;
  newGameRequest: StartGameOptions | null;
  onConsumeNewGameRequest: () => void;
  onGameSaved: () => void;
  onOpenInAnalysis: (params: {
    initialFen: string;
    moves: RecordedMove[];
    whiteName: string;
    blackName: string;
    title: string;
  }) => void;
  onRestartEngine: () => void;
}

function createMatchId(): string {
  return `cf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildMatchFromOptions(opts: StartGameOptions): ActiveMatchState {
  const usesEngine = opts.engineMode !== "none";
  let resolvedPlayerColor: PieceColor | "both" = "both";
  if (usesEngine) {
    if (opts.playerColor === "random") {
      resolvedPlayerColor = Math.random() < 0.5 ? "w" : "b";
    } else {
      resolvedPlayerColor = opts.playerColor === "white" ? "w" : "b";
    }
  }

  const engineLabel =
    opts.engineMode === "max"
      ? "Stockfish (Max)"
      : `Stockfish (${opts.engineElo})`;

  const whiteName =
    resolvedPlayerColor === "b"
      ? engineLabel
      : resolvedPlayerColor === "w"
        ? "Player"
        : "White";
  const blackName =
    resolvedPlayerColor === "w"
      ? engineLabel
      : resolvedPlayerColor === "b"
        ? "Player"
        : "Black";

  return {
    id: createMatchId(),
    mode: opts.mode,
    playerColor: resolvedPlayerColor,
    engineMode: opts.engineMode,
    engineElo: opts.engineElo,
    timeControl: opts.timeControl,
    initialFen: opts.initialFen,
    whiteName,
    blackName,
  };
}

export const PlayView: React.FC<PlayViewProps> = ({
  settings,
  engineStatus,
  boardSizePx,
  pendingResumeGame,
  onClearPendingResume,
  onOpenNewGameModal,
  newGameRequest,
  onConsumeNewGameRequest,
  onGameSaved,
  onOpenInAnalysis,
  onRestartEngine,
}) => {
  // Match remains null until explicitly started (NewGameModal) or resumed (History)
  const [match, setMatch] = useState<ActiveMatchState | null>(null);

  const [moves, setMoves] = useState<RecordedMove[]>([]);
  const [redoStack, setRedoStack] = useState<RecordedMove[]>([]);
  const [viewPly, setViewPly] = useState<number>(0);

  const [orientation, setOrientation] = useState<"white" | "black">("white");
  const [gameStatus, setGameStatus] = useState<"active" | "paused" | "ended">(
    "active"
  );
  const [result, setResult] = useState<GameResult>("*");
  const [resultReason, setResultReason] =
    useState<GameResultReason>("in_progress");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Monotonic high-precision clock state (idle until startFreshMatch initializes a game)
  const clockRef = useRef<{
    whiteBaseMs: number;
    blackBaseMs: number;
    turnStartedPerfMs: number | null;
    snapshots: Array<{ whiteMs: number; blackMs: number }>;
  }>({
    whiteBaseMs: 0,
    blackBaseMs: 0,
    turnStartedPerfMs: null,
    snapshots: [],
  });

  const [displayClocks, setDisplayClocks] = useState<{
    whiteMs: number;
    blackMs: number;
  }>({
    whiteMs: 0,
    blackMs: 0,
  });

  const matchStartPerfRef = useRef<number>(performance.now());
  const totalPausedDurationRef = useRef<number>(0);
  const pauseStartedPerfRef = useRef<number | null>(null);

  // Engine synchronization generation counter + serialized reset promise
  const sessionGenRef = useRef<number>(1);
  const engineResetPromiseRef = useRef<Promise<void>>(Promise.resolve());
  const [engineThinking, setEngineThinking] = useState(false);
  const [liveEvalLine, setLiveEvalLine] = useState<EnginePvLine | null>(null);
  const [hintMove, setHintMove] = useState<{
    from: string;
    to: string;
    san: string;
    evalText: string;
  } | null>(null);
  const [hintLoading, setHintLoading] = useState(false);

  // Quick FEN & save feedback
  const [fenEditOpen, setFenEditOpen] = useState(false);
  const [fenDraft, setFenDraft] = useState(STANDARD_START_FEN);
  const [fenError, setFenError] = useState<string | null>(null);
  const [copiedFen, setCopiedFen] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const initialFenForBoard = match?.initialFen ?? STANDARD_START_FEN;

  const liveChess = useMemo(() => {
    try {
      const c = new Chess(initialFenForBoard);
      for (const m of moves) {
        c.move({ from: m.from, to: m.to, promotion: m.promotion });
      }
      return c;
    } catch {
      return new Chess();
    }
  }, [initialFenForBoard, moves]);

  const liveFen = useMemo(() => liveChess.fen(), [liveChess]);
  const liveTurn = liveChess.turn();
  const usesEngine = Boolean(match && match.engineMode !== "none");
  const engineColor: PieceColor | null =
    usesEngine && match
      ? match.playerColor === "w"
        ? "b"
        : "w"
      : null;

  const displayedFen = useMemo(() => {
    if (!match) return STANDARD_START_FEN;
    if (viewPly <= 0) return match.initialFen;
    return moves[Math.min(viewPly - 1, moves.length - 1)]?.fenAfter ?? liveFen;
  }, [match, moves, viewPly, liveFen]);

  const displayedChess = useMemo(() => {
    try {
      return new Chess(displayedFen);
    } catch {
      return new Chess();
    }
  }, [displayedFen]);

  const captured = useMemo(
    () => calculateCapturedMaterial(displayedChess, initialFenForBoard),
    [displayedChess, initialFenForBoard]
  );

  const getActiveDurationMs = useCallback(() => {
    const now = performance.now();
    const currentPause = pauseStartedPerfRef.current
      ? now - pauseStartedPerfRef.current
      : 0;
    return Math.max(
      0,
      Math.round(
        now -
          matchStartPerfRef.current -
          totalPausedDurationRef.current -
          currentPause
      )
    );
  }, []);

  const persistGameRecord = useCallback(
    async (params: {
      matchObj: ActiveMatchState;
      movesList: RecordedMove[];
      finalFen: string;
      gameResult: GameResult;
      reason: GameResultReason;
      finished: boolean;
    }) => {
      const pgn = buildPgnDocument({
        initialFen: params.matchObj.initialFen,
        moves: params.movesList,
        result: params.gameResult,
        whiteName: params.matchObj.whiteName,
        blackName: params.matchObj.blackName,
        eventName: `ChessForge (${params.matchObj.mode.replace(/_/g, " ")})`,
        timeControlLabel: params.matchObj.timeControl.label,
      });

      const payload: SaveGamePayload = {
        id: params.matchObj.id,
        mode: params.matchObj.mode,
        pgn,
        initialFen: params.matchObj.initialFen,
        finalFen: params.finalFen,
        result: params.gameResult,
        resultReason: params.reason,
        isFinished: params.finished,
        durationMs: getActiveDurationMs(),
        timeControlLabel: params.matchObj.timeControl.label,
        timeControlJson: JSON.stringify(params.matchObj.timeControl),
        engineElo:
          params.matchObj.engineMode === "elo"
            ? params.matchObj.engineElo
            : null,
        engineMode: params.matchObj.engineMode,
        playerColor:
          params.matchObj.playerColor === "w"
            ? "white"
            : params.matchObj.playerColor === "b"
              ? "black"
              : "both",
        whiteName: params.matchObj.whiteName,
        blackName: params.matchObj.blackName,
        moveCount: params.movesList.length,
      };

      try {
        await tauriBridge.saveGame(payload);
        onGameSaved();
      } catch {
        // Non-Tauri unit test fallback
      }
    },
    [getActiveDurationMs, onGameSaved]
  );

  const startFreshMatch = useCallback(
    (
      nextMatch: ActiveMatchState,
      preloadedMoves: RecordedMove[] = [],
      preloadedClocks?: { whiteMs: number; blackMs: number }
    ) => {
      sessionGenRef.current += 1;
      engineResetPromiseRef.current = tauriBridge
        .engineStop()
        .then(() => tauriBridge.engineNewGame())
        .catch(() => {});

      const wInit = Math.max(
        0,
        Math.round(preloadedClocks?.whiteMs ?? nextMatch.timeControl.whiteInitialMs)
      );
      const bInit = Math.max(
        0,
        Math.round(preloadedClocks?.blackMs ?? nextMatch.timeControl.blackInitialMs)
      );

      clockRef.current = {
        whiteBaseMs: wInit,
        blackBaseMs: bInit,
        turnStartedPerfMs: nextMatch.timeControl.untimed
          ? null
          : performance.now(),
        snapshots: [{ whiteMs: wInit, blackMs: bInit }],
      };

      matchStartPerfRef.current = performance.now();
      totalPausedDurationRef.current = 0;
      pauseStartedPerfRef.current = null;

      const initialBoard = new Chess(nextMatch.initialFen);
      const initialTerminal = detectTerminalState(initialBoard);

      setDisplayClocks({ whiteMs: wInit, blackMs: bInit });
      setMatch(nextMatch);
      setMoves(preloadedMoves);
      setRedoStack([]);
      setViewPly(preloadedMoves.length);
      setGameStatus(initialTerminal.isOver ? "ended" : "active");
      setResult(initialTerminal.isOver ? initialTerminal.result : "*");
      setResultReason(
        initialTerminal.isOver ? initialTerminal.reason : "in_progress"
      );
      setStatusNotice(
        initialTerminal.isOver ? initialTerminal.description : null
      );
      if (initialTerminal.isOver) {
        clockRef.current.turnStartedPerfMs = null;
      }
      setHintMove(null);
      setLiveEvalLine(null);
      setEngineThinking(false);

      // Determine board orientation
      if (settings.defaultOrientation === "white") {
        setOrientation("white");
      } else if (settings.defaultOrientation === "black") {
        setOrientation("black");
      } else if (nextMatch.playerColor === "b") {
        setOrientation("black");
      } else {
        setOrientation("white");
      }
    },
    [settings.defaultOrientation]
  );

  // Consume NewGameModal request (at most once per request object)
  const consumedReqRef = useRef<StartGameOptions | null>(null);
  const consumedResumeRef = useRef<SavedGameRecord | null>(null);
  const latestStateRef = useRef({ match, moves, liveFen, gameStatus });
  latestStateRef.current = { match, moves, liveFen, gameStatus };

  useLayoutEffect(() => {
    if (!newGameRequest || consumedReqRef.current === newGameRequest) return;
    consumedReqRef.current = newGameRequest;
    const snap = latestStateRef.current;
    if (snap.match && snap.gameStatus !== "ended" && snap.moves.length >= 2) {
      void persistGameRecord({
        matchObj: snap.match,
        movesList: snap.moves,
        finalFen: snap.liveFen,
        gameResult: "*",
        reason: "in_progress",
        finished: false,
      });
    }
    const nextMatch = buildMatchFromOptions(newGameRequest);
    startFreshMatch(nextMatch);
    onConsumeNewGameRequest();
  }, [newGameRequest, onConsumeNewGameRequest, startFreshMatch, persistGameRecord]);

  // Resume unfinished game from History
  useLayoutEffect(() => {
    if (!pendingResumeGame || consumedResumeRef.current === pendingResumeGame) return;
    consumedResumeRef.current = pendingResumeGame;
    const parsed = parsePgnToMoves(pendingResumeGame.pgn);
    const validInitial = validateChessFen(pendingResumeGame.initialFen).ok;
    let tc: TimeControlConfig = TIME_CONTROL_PRESETS[0];
    try {
      tc = JSON.parse(pendingResumeGame.timeControlJson) as TimeControlConfig;
    } catch {
      // keep default untimed
    }
    const resumedMatch: ActiveMatchState = {
      id: pendingResumeGame.id,
      mode: pendingResumeGame.mode as GameMode,
      playerColor:
        pendingResumeGame.playerColor === "white"
          ? "w"
          : pendingResumeGame.playerColor === "black"
            ? "b"
            : "both",
      engineMode: pendingResumeGame.engineMode,
      engineElo: pendingResumeGame.engineElo ?? 1200,
      timeControl: tc,
      initialFen: validInitial ? pendingResumeGame.initialFen : STANDARD_START_FEN,
      whiteName: pendingResumeGame.whiteName,
      blackName: pendingResumeGame.blackName,
    };
    void startFreshMatch(resumedMatch, parsed.ok ? parsed.moves : []);
    onClearPendingResume();
  }, [pendingResumeGame, onClearPendingResume, startFreshMatch]);

  // Listen to real-time engine info while thinking
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void tauriBridge.listenEnginePv((lines) => {
      if (lines[0]) setLiveEvalLine(lines[0]);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, []);

  const endGame = useCallback(
    (
      finalResult: GameResult,
      reason: GameResultReason,
      finalChess: Chess,
      finalMoves: RecordedMove[],
      customMessage?: string
    ) => {
      if (!match) return;
      sessionGenRef.current += 1;
      void tauriBridge.engineStop().catch(() => {});
      clockRef.current.turnStartedPerfMs = null;
      setEngineThinking(false);
      setGameStatus("ended");
      setResult(finalResult);
      setResultReason(reason);
      if (customMessage) setStatusNotice(customMessage);
      soundEngine.play("gameEnd");

      void persistGameRecord({
        matchObj: match,
        movesList: finalMoves,
        finalFen: finalChess.fen(),
        gameResult: finalResult,
        reason,
        finished: true,
      });
    },
    [match, persistGameRecord]
  );

  // Monotonic clock ticker & timeout detector
  useEffect(() => {
    if (!match || match.timeControl.untimed || gameStatus !== "active") return;

    const timer = window.setInterval(() => {
      const c = clockRef.current;
      if (c.turnStartedPerfMs === null) return;
      const elapsed = Math.max(0, performance.now() - c.turnStartedPerfMs);
      const effectiveElapsed = Math.max(0, elapsed - match.timeControl.delayMs);

      const w =
        liveTurn === "w"
          ? Math.max(0, c.whiteBaseMs - effectiveElapsed)
          : c.whiteBaseMs;
      const b =
        liveTurn === "b"
          ? Math.max(0, c.blackBaseMs - effectiveElapsed)
          : c.blackBaseMs;

      setDisplayClocks({ whiteMs: w, blackMs: b });

      if ((liveTurn === "w" && w <= 0) || (liveTurn === "b" && b <= 0)) {
        c.whiteBaseMs = w;
        c.blackBaseMs = b;
        c.turnStartedPerfMs = null;
        const winnerResult: GameResult = liveTurn === "w" ? "0-1" : "1-0";
        const winnerName = liveTurn === "w" ? "Black" : "White";
        endGame(
          winnerResult,
          "timeout",
          liveChess,
          moves,
          `Time expired — ${winnerName} wins on time`
        );
      }
    }, 50);

    return () => window.clearInterval(timer);
  }, [match, gameStatus, liveTurn, liveChess, moves, endGame]);

  const commitMoveToMatch = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      if (!match || gameStatus !== "active") return false;
      const nextChess = new Chess(liveFen);
      let played;
      try {
        played = nextChess.move({ from, to, promotion });
      } catch {
        soundEngine.play("illegal");
        return false;
      }

      // Compute updated clock on move
      const c = clockRef.current;
      const now = performance.now();
      let newWhite = c.whiteBaseMs;
      let newBlack = c.blackBaseMs;

      if (!match.timeControl.untimed && c.turnStartedPerfMs !== null) {
        const elapsed = Math.max(0, now - c.turnStartedPerfMs);
        const charged = Math.max(0, Math.round(elapsed - match.timeControl.delayMs));
        if (played.color === "w") {
          newWhite = Math.max(0, Math.round(c.whiteBaseMs) - charged);
          if (newWhite > 0) newWhite += Math.round(match.timeControl.incrementMs);
        } else {
          newBlack = Math.max(0, Math.round(c.blackBaseMs) - charged);
          if (newBlack > 0) newBlack += Math.round(match.timeControl.incrementMs);
        }
        c.whiteBaseMs = newWhite;
        c.blackBaseMs = newBlack;
        c.turnStartedPerfMs = now;
        c.snapshots.push({ whiteMs: newWhite, blackMs: newBlack });
        setDisplayClocks({ whiteMs: newWhite, blackMs: newBlack });
      } else {
        c.snapshots.push({ whiteMs: newWhite, blackMs: newBlack });
      }

      const record = formatMoveRecord(
        played,
        moves.length + 1,
        nextChess,
        newWhite,
        newBlack
      );
      const updatedMoves = [...moves, record];
      setMoves(updatedMoves);
      setRedoStack([]);
      setViewPly(updatedMoves.length);
      setHintMove(null);

      const terminal = detectTerminalState(nextChess);
      if (terminal.isOver) {
        endGame(
          terminal.result,
          terminal.reason,
          nextChess,
          updatedMoves,
          terminal.description
        );
      } else if (nextChess.isCheck()) {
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
    },
    [match, gameStatus, liveFen, moves, endGame]
  );

  // Keep latest commitMoveToMatch and moves in refs so engine turn effect never re-triggers or cancels on callback identity churn
  const commitMoveRef = useRef(commitMoveToMatch);
  commitMoveRef.current = commitMoveToMatch;
  const movesUciRef = useRef<string[]>([]);
  movesUciRef.current = moves.map((m) => m.uci);
  const initialFenRef = useRef<string>(initialFenForBoard);
  initialFenRef.current = initialFenForBoard;
  const timeControlRef = useRef<TimeControlConfig>(
    match?.timeControl ?? TIME_CONTROL_PRESETS[0]
  );
  timeControlRef.current = match?.timeControl ?? TIME_CONTROL_PRESETS[0];

  // Stockfish turn orchestration
  useEffect(() => {
    if (
      !match ||
      gameStatus !== "active" ||
      !usesEngine ||
      !engineColor ||
      liveTurn !== engineColor ||
      !engineStatus.ready
    ) {
      setEngineThinking(false);
      return;
    }

    const strengthMode = match.engineMode === "max" ? "max" : "elo";
    const elo = match.engineElo;
    const mySession = sessionGenRef.current;
    let cancelled = false;
    setEngineThinking(true);

    const timer = window.setTimeout(async () => {
      try {
        await engineResetPromiseRef.current;
        if (cancelled || mySession !== sessionGenRef.current) return;

        const tc = timeControlRef.current;
        const c = clockRef.current;
        const now = performance.now();
        let wtimeMs = Math.max(1, Math.round(c.whiteBaseMs));
        let btimeMs = Math.max(1, Math.round(c.blackBaseMs));
        if (!tc.untimed && c.turnStartedPerfMs !== null) {
          const charged = Math.max(0, now - c.turnStartedPerfMs - tc.delayMs);
          if (liveTurn === "w") {
            wtimeMs = Math.max(50, Math.round(c.whiteBaseMs - charged));
          } else {
            btimeMs = Math.max(50, Math.round(c.blackBaseMs - charged));
          }
        }
        const wincMs = Math.max(0, Math.round(tc.incrementMs + tc.delayMs));
        const bincMs = Math.max(0, Math.round(tc.incrementMs + tc.delayMs));

        const resp = await tauriBridge.engineGetBestMove({
          fen: liveFen,
          initialFen: initialFenRef.current,
          movesUci: movesUciRef.current,
          strengthMode,
          elo,
          untimed: tc.untimed,
          wtimeMs: tc.untimed ? undefined : wtimeMs,
          btimeMs: tc.untimed ? undefined : btimeMs,
          wincMs: tc.untimed ? undefined : wincMs,
          bincMs: tc.untimed ? undefined : bincMs,
        });

        if (cancelled || mySession !== sessionGenRef.current || resp.cancelled) {
          return;
        }

        if (resp.scoreCp !== null || resp.scoreMate !== null) {
          setLiveEvalLine({
            multipv: 1,
            depth: resp.depth,
            seldepth: resp.seldepth ?? resp.depth,
            scoreCp: resp.scoreCp,
            scoreMate: resp.scoreMate,
            nodes: resp.nodes,
            nps: resp.nps,
            timeMs: resp.timeMs,
            pvUci: resp.pv,
          });
        }

        const parsed = parseUciMove(resp.bestMove);
        if (!parsed) {
          setStatusNotice(`Stockfish returned an unparseable move: "${resp.bestMove}"`);
          return;
        }

        const applied = commitMoveRef.current(parsed.from, parsed.to, parsed.promotion);
        if (!applied) {
          setStatusNotice(`Stockfish returned an illegal move for this position: ${resp.bestMove}`);
        }
      } catch (err) {
        if (!cancelled && mySession === sessionGenRef.current) {
          setStatusNotice(
            err instanceof Error
              ? `Engine notice: ${err.message}`
              : typeof err === "string"
                ? `Engine notice: ${err}`
                : "Engine calculation error"
          );
        }
      } finally {
        if (!cancelled && mySession === sessionGenRef.current) {
          setEngineThinking(false);
        }
      }
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    gameStatus,
    usesEngine,
    engineColor,
    liveTurn,
    engineStatus.ready,
    liveFen,
    match?.id,
    match?.timeControl.untimed,
    match?.engineMode,
    match?.engineElo,
  ]);

  const handlePauseToggle = () => {
    if (!match || gameStatus === "ended") return;
    const c = clockRef.current;
    const now = performance.now();

    if (gameStatus === "active") {
      // Freeze active player's elapsed time
      if (!match.timeControl.untimed && c.turnStartedPerfMs !== null) {
        const elapsed = Math.max(0, now - c.turnStartedPerfMs);
        const charged = Math.max(0, Math.round(elapsed - match.timeControl.delayMs));
        if (liveTurn === "w") {
          c.whiteBaseMs = Math.max(0, Math.round(c.whiteBaseMs) - charged);
        } else {
          c.blackBaseMs = Math.max(0, Math.round(c.blackBaseMs) - charged);
        }
        c.turnStartedPerfMs = null;
        setDisplayClocks({ whiteMs: c.whiteBaseMs, blackMs: c.blackBaseMs });
      }
      sessionGenRef.current += 1;
      void tauriBridge.engineStop().catch(() => {});
      setEngineThinking(false);
      pauseStartedPerfRef.current = now;
      setGameStatus("paused");
      setStatusNotice("Game paused — clock stopped");
    } else {
      if (pauseStartedPerfRef.current !== null) {
        totalPausedDurationRef.current += now - pauseStartedPerfRef.current;
        pauseStartedPerfRef.current = null;
      }
      if (!match.timeControl.untimed) {
        c.turnStartedPerfMs = now;
      }
      setGameStatus("active");
      setStatusNotice(null);
    }
  };

  const canUndo =
    Boolean(match) &&
    moves.length > 0 &&
    gameStatus !== "ended" &&
    (settings.allowTakebacks || match?.mode !== "vs_computer") &&
    !(usesEngine && engineColor !== null && moves.length === 1 && liveTurn !== engineColor);

  const handleUndo = () => {
    if (!match || !canUndo) return;

    sessionGenRef.current += 1;
    void tauriBridge.engineStop().catch(() => {});
    setEngineThinking(false);

    // Against engine: undo back to player's turn (usually 2 plies unless engine hadn't replied yet)
    let pliesToUndo = 1;
    if (usesEngine && engineColor) {
      if (liveTurn !== engineColor && moves.length >= 2) {
        pliesToUndo = 2;
      } else if (liveTurn === engineColor && moves.length >= 1) {
        pliesToUndo = 1;
      }
    }

    const removed = moves.slice(moves.length - pliesToUndo);
    const remaining = moves.slice(0, moves.length - pliesToUndo);

    const c = clockRef.current;
    while (c.snapshots.length > remaining.length + 1) {
      c.snapshots.pop();
    }
    const snap = c.snapshots[c.snapshots.length - 1];
    if (snap) {
      c.whiteBaseMs = snap.whiteMs;
      c.blackBaseMs = snap.blackMs;
      if (!match.timeControl.untimed && gameStatus === "active") {
        c.turnStartedPerfMs = performance.now();
      }
      setDisplayClocks({ whiteMs: snap.whiteMs, blackMs: snap.blackMs });
    }

    setMoves(remaining);
    setRedoStack((prev) => [...removed, ...prev]);
    setViewPly(remaining.length);
    setHintMove(null);
  };

  const handleRedo = () => {
    if (usesEngine || redoStack.length === 0 || gameStatus === "ended") return;
    const nextMove = redoStack[0];
    const remainingRedo = redoStack.slice(1);
    const nextChess = new Chess(liveFen);
    try {
      const played = nextChess.move({
        from: nextMove.from,
        to: nextMove.to,
        promotion: nextMove.promotion,
      });
      const rec = formatMoveRecord(played, moves.length + 1, nextChess);
      const updatedMoves = [...moves, rec];
      setMoves(updatedMoves);
      setRedoStack(remainingRedo);
      setViewPly(updatedMoves.length);
      soundEngine.play("move");
    } catch {
      setRedoStack([]);
    }
  };

  const handleRequestHint = async () => {
    if (!match) return;
    if (!settings.allowHints && match.mode === "vs_computer") return;
    if (!engineStatus.ready || gameStatus !== "active") return;
    if (usesEngine && liveTurn === engineColor) return;

    setHintLoading(true);
    try {
      const resp = await tauriBridge.engineAnalyzePosition({
        fen: liveFen,
        movetimeMs: 1400,
        depthLimit: 20,
        multipv: 1,
      });
      const best = resp.bestMove || resp.lines[0]?.pvUci[0];
      const parsed = best ? parseUciMove(best) : null;
      if (parsed) {
        const tmp = new Chess(liveFen);
        const m = tmp.move(parsed);
        const top = resp.lines[0];
        const evalTxt =
          top?.scoreMate !== null && top?.scoreMate !== undefined
            ? `M${Math.abs(top.scoreMate)}`
            : top?.scoreCp !== null && top?.scoreCp !== undefined
              ? `${top.scoreCp >= 0 ? "+" : ""}${(top.scoreCp / 100).toFixed(2)}`
              : "";
        setHintMove({
          from: parsed.from,
          to: parsed.to,
          san: m.san,
          evalText: evalTxt,
        });
      }
    } finally {
      setHintLoading(false);
    }
  };

  const handleResign = () => {
    if (!match || gameStatus === "ended") return;
    const resigningColor: PieceColor =
      match.playerColor === "w" || match.playerColor === "b"
        ? match.playerColor
        : liveTurn;
    const finalRes: GameResult = resigningColor === "w" ? "0-1" : "1-0";
    const winner = resigningColor === "w" ? "Black" : "White";
    endGame(
      finalRes,
      "resignation",
      liveChess,
      moves,
      `${resigningColor === "w" ? "White" : "Black"} resigned — ${winner} wins`
    );
  };

  const handleOfferOrClaimDraw = async () => {
    if (!match || gameStatus === "ended") return;
    if (liveChess.isThreefoldRepetition()) {
      endGame(
        "1/2-1/2",
        "threefold_repetition",
        liveChess,
        moves,
        "Draw claimed by threefold repetition"
      );
      return;
    }
    if (liveChess.isDrawByFiftyMoves()) {
      endGame(
        "1/2-1/2",
        "fifty_move_rule",
        liveChess,
        moves,
        "Draw claimed by 50-move rule"
      );
      return;
    }

    if (!usesEngine) {
      endGame(
        "1/2-1/2",
        "draw_agreement",
        liveChess,
        moves,
        "Draw agreed by players"
      );
      return;
    }

    // Against Stockfish: accept only after >= 20 plies and near-equal evaluation
    if (moves.length < 20 || !engineStatus.ready) {
      setStatusNotice("Stockfish declined the draw offer.");
      return;
    }
    try {
      const evalRes = await tauriBridge.engineAnalyzePosition({
        fen: liveFen,
        movetimeMs: 250,
        depthLimit: 10,
        multipv: 1,
      });
      const cp = evalRes.lines[0]?.scoreCp;
      if (cp !== null && cp !== undefined && Math.abs(cp) <= 30) {
        endGame(
          "1/2-1/2",
          "draw_agreement",
          liveChess,
          moves,
          "Stockfish accepted your draw offer"
        );
      } else {
        setStatusNotice("Stockfish declined the draw offer.");
      }
    } catch {
      setStatusNotice("Stockfish declined the draw offer.");
    }
  };

  const handleSaveUnfinished = async () => {
    if (!match) return;
    await persistGameRecord({
      matchObj: match,
      movesList: moves,
      finalFen: liveFen,
      gameResult: result,
      reason: resultReason,
      finished: gameStatus === "ended",
    });
    setSavedNotice("Saved");
    setTimeout(() => setSavedNotice(null), 1500);
  };

  const handleApplyQuickFen = () => {
    if (!match) return;
    const check = validateChessFen(fenDraft);
    if (!check.ok) {
      setFenError(check.error ?? "Invalid FEN");
      return;
    }
    const nextMatch: ActiveMatchState = {
      ...match,
      id: createMatchId(),
      mode: "custom_fen",
      initialFen: fenDraft.trim(),
    };
    void startFreshMatch(nextMatch);
    setFenEditOpen(false);
    setFenError(null);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      if (e.key === "ArrowLeft") setViewPly((p) => Math.max(0, p - 1));
      else if (e.key === "ArrowRight")
        setViewPly((p) => Math.min(moves.length, p + 1));
      else if (e.key === "Home") setViewPly(0);
      else if (e.key === "End") setViewPly(moves.length);
      else if (e.key.toLowerCase() === "f") {
        setOrientation((o) => (o === "white" ? "black" : "white"));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [moves.length]);

  const isViewingLive = viewPly === moves.length;
  const boardInteractive =
    gameStatus === "active" &&
    isViewingLive &&
    (!usesEngine || liveTurn !== engineColor);

  const lastMove =
    viewPly > 0 && moves[viewPly - 1]
      ? { from: moves[viewPly - 1].from, to: moves[viewPly - 1].to }
      : null;

  const arrows: BoardArrow[] = useMemo(() => {
    if (!hintMove || !isViewingLive) return [];
    return [
      {
        from: hintMove.from,
        to: hintMove.to,
        color: "rgba(245, 158, 11, 0.85)",
      },
    ];
  }, [hintMove, isViewingLive]);

  const topColor: PieceColor = orientation === "white" ? "b" : "w";
  const bottomColor: PieceColor = orientation === "white" ? "w" : "b";

  const handleChangeEngineStrength = useCallback(
    (nextMode: "elo" | "max", nextElo: number) => {
      if (!match || !usesEngine) return;
      sessionGenRef.current += 1;
      void tauriBridge.engineStop().catch(() => {});
      setEngineThinking(false);
      setHintMove(null);

      const clampedElo = Math.max(100, Math.min(3190, nextElo));
      const engineLabel =
        nextMode === "max" ? "Stockfish (Max)" : `Stockfish (${clampedElo})`;

      setMatch((prev) =>
        prev
          ? {
              ...prev,
              engineMode: nextMode,
              engineElo: clampedElo,
              whiteName: prev.playerColor === "b" ? engineLabel : prev.whiteName,
              blackName: prev.playerColor === "w" ? engineLabel : prev.blackName,
            }
          : prev
      );

      void tauriBridge
        .engineConfigure({
          threads: settings.engineThreads,
          hashMb: settings.engineHashMb,
          strengthMode: nextMode,
          elo: clampedElo,
        })
        .catch(() => {});
    },
    [match, usesEngine, settings.engineThreads, settings.engineHashMb]
  );

  if (!match) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-sm text-[var(--cf-text-secondary)]">
          No active game session. Start a new match to begin playing.
        </p>
        <button
          type="button"
          onClick={onOpenNewGameModal}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500"
        >
          <Plus className="h-4 w-4" />
          New Game
        </button>
      </div>
    );
  }

  const renderPlayerCardFor = (cardColor: PieceColor) => {
    const isCardEngine = usesEngine && engineColor === cardColor;
    const tierInfo = getDifficultyTier(match.engineMode, match.engineElo);
    const subtitle = isCardEngine
      ? match.engineMode === "max"
        ? "Maximum"
        : `${tierInfo.label} • ${match.engineElo}`
      : match.mode.replace(/_/g, " ");
    const isWinner =
      (result === "1-0" && cardColor === "w") ||
      (result === "0-1" && cardColor === "b");

    return (
      <PlayerCard
        name={cardColor === "w" ? match.whiteName : match.blackName}
        subtitle={subtitle}
        color={cardColor}
        isEngine={isCardEngine}
        isActiveTurn={gameStatus !== "ended" && liveTurn === cardColor}
        isThinking={isCardEngine && engineThinking}
        isPaused={gameStatus === "paused"}
        untimed={match.timeControl.untimed}
        remainingMs={
          cardColor === "w" ? displayClocks.whiteMs : displayClocks.blackMs
        }
        incrementMs={match.timeControl.incrementMs}
        delayMs={match.timeControl.delayMs}
        capturedPieces={
          cardColor === "w" ? captured.capturedByWhite : captured.capturedByBlack
        }
        capturedPieceColor={cardColor === "w" ? "b" : "w"}
        pieceStyle={settings.pieceStyle}
        materialAdvantage={
          cardColor === "w" ? captured.whiteAdvantage : captured.blackAdvantage
        }
        isWinner={isWinner}
      />
    );
  };

  const terminalInfo = detectTerminalState(liveChess);
  const bannerText =
    gameStatus === "ended"
      ? statusNotice ?? terminalInfo.description
      : statusNotice ??
        (hintMove
          ? `Hint: ${hintMove.san}${hintMove.evalText ? ` (${hintMove.evalText})` : ""}`
          : liveChess.isCheck()
            ? `${liveTurn === "w" ? "White" : "Black"} is in check`
            : null);

  return (
    <div className="flex h-full min-h-0 flex-1 gap-5 overflow-hidden p-5">
      {/* Left/Center Stage: Opponent Card + Eval Bar & Board + Player Card */}
      <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-2.5">
        <div
          className="w-full"
          style={{
            maxWidth: boardSizePx + (settings.showEvalBar ? 34 : 0),
          }}
        >
          {renderPlayerCardFor(topColor)}
        </div>

        <div className="flex items-center gap-2.5">
          {settings.showEvalBar && (
            <EvalBar
              scoreCp={liveEvalLine?.scoreCp ?? null}
              scoreMate={liveEvalLine?.scoreMate ?? null}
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
            interactive={boardInteractive}
            allowedColor={match.playerColor}
            lastMove={lastMove}
            arrows={arrows}
            boardSizePx={boardSizePx}
            onMoveAttempt={commitMoveToMatch}
          />
        </div>

        <div
          className="w-full"
          style={{
            maxWidth: boardSizePx + (settings.showEvalBar ? 34 : 0),
          }}
        >
          {renderPlayerCardFor(bottomColor)}
        </div>
      </div>

      {/* Right Control Panel */}
      <div className="flex min-h-0 w-[360px] shrink-0 flex-col gap-3">
        {/* Top Action Bar */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-2.5">
          <button
            type="button"
            onClick={onOpenNewGameModal}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" />
            New Game
          </button>

          <button
            type="button"
            onClick={() => void startFreshMatch({ ...match, id: createMatchId() })}
            title="Restart current setup"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restart
          </button>

          <button
            type="button"
            onClick={handleSaveUnfinished}
            title="Save match to SQLite"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-bg-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
          >
            {savedNotice ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <BookmarkCheck className="h-3.5 w-3.5" />
            )}
            {savedNotice ?? "Save"}
          </button>
        </div>

        {/* Status / Game End / Hint Banner */}
        {bannerText && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              gameStatus === "ended"
                ? "border-emerald-500/50 bg-emerald-500/12 text-emerald-200"
                : hintMove
                  ? "border-amber-500/50 bg-amber-500/12 text-amber-200"
                  : liveChess.isCheck()
                    ? "border-rose-500/50 bg-rose-500/12 text-rose-200"
                    : "border-[var(--cf-border)] bg-[var(--cf-bg-panel)] text-[var(--cf-text-secondary)]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span>{bannerText}</span>
              {gameStatus === "ended" && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenInAnalysis({
                      initialFen: match.initialFen,
                      moves,
                      whiteName: match.whiteName,
                      blackName: match.blackName,
                      title: `${match.whiteName} vs ${match.blackName}`,
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                >
                  <Microscope className="h-3 w-3" />
                  Analyze
                </button>
              )}
            </div>
          </div>
        )}

        {/* Match Controls Grid */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] p-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--cf-bg-elevated)] py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)] disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo
          </button>

          <button
            type="button"
            onClick={handleRedo}
            disabled={usesEngine || redoStack.length === 0 || gameStatus === "ended"}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--cf-bg-elevated)] py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)] disabled:opacity-35"
          >
            <Redo2 className="h-3.5 w-3.5" />
            Redo
          </button>

          <button
            type="button"
            onClick={() => setOrientation((o) => (o === "white" ? "black" : "white"))}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--cf-bg-elevated)] py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)]"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Flip
          </button>

          <button
            type="button"
            onClick={handlePauseToggle}
            disabled={gameStatus === "ended"}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--cf-bg-elevated)] py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)] disabled:opacity-35"
          >
            {gameStatus === "paused" ? (
              <>
                <Play className="h-3.5 w-3.5 text-emerald-400" />
                Resume
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" />
                Pause
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleRequestHint}
            disabled={
              hintLoading ||
              gameStatus !== "active" ||
              !engineStatus.ready ||
              (usesEngine && liveTurn === engineColor) ||
              (!settings.allowHints && match.mode === "vs_computer")
            }
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--cf-bg-elevated)] py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)] disabled:opacity-35"
          >
            <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
            {hintLoading ? "..." : "Hint"}
          </button>

          <button
            type="button"
            onClick={handleOfferOrClaimDraw}
            disabled={gameStatus === "ended"}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--cf-bg-elevated)] py-1.5 text-xs font-medium text-[var(--cf-text-secondary)] hover:bg-[var(--cf-bg-hover)] hover:text-[var(--cf-text-primary)] disabled:opacity-35"
          >
            <Handshake className="h-3.5 w-3.5" />
            Draw
          </button>

          <button
            type="button"
            onClick={handleResign}
            disabled={gameStatus === "ended"}
            className="col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--cf-bg-elevated)] py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/15 disabled:opacity-35"
          >
            <Flag className="h-3.5 w-3.5" />
            Resign Match
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenInAnalysis({
                initialFen: match.initialFen,
                moves,
                whiteName: match.whiteName,
                blackName: match.blackName,
                title: `${match.whiteName} vs ${match.blackName}`,
              })
            }
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--cf-bg-elevated)] py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/15"
          >
            <Microscope className="h-3.5 w-3.5" />
            Analyze
          </button>
        </div>

        {/* Move History */}
        <MoveHistoryPanel
          moves={moves}
          viewPly={viewPly}
          onSelectPly={setViewPly}
          onReturnToLive={() => setViewPly(moves.length)}
        />

        {/* Engine Info Panel */}
        {settings.showEngineInfo && usesEngine && (
          <EngineInfoPanel
            status={engineStatus}
            fen={displayedFen}
            lines={liveEvalLine ? [liveEvalLine] : []}
            matchStrengthMode={match.engineMode === "max" ? "max" : "elo"}
            matchElo={match.engineElo}
            onChangeStrength={handleChangeEngineStrength}
            onRestartEngine={onRestartEngine}
          />
        )}

        {/* Quick FEN Copy / Edit */}
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-bg-panel)] px-3 py-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold uppercase tracking-wider text-[var(--cf-text-muted)]">
              FEN
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(displayedFen).catch(() => {});
                  setCopiedFen(true);
                  setTimeout(() => setCopiedFen(false), 1200);
                }}
                className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
              >
                {copiedFen ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedFen ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFenDraft(displayedFen);
                  setFenEditOpen((v) => !v);
                  setFenError(null);
                }}
                className="text-[var(--cf-text-secondary)] hover:text-[var(--cf-text-primary)]"
              >
                {fenEditOpen ? "Close" : "Load FEN"}
              </button>
            </div>
          </div>
          {fenEditOpen ? (
            <div className="mt-2 space-y-1.5">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={fenDraft}
                  onChange={(e) => setFenDraft(e.target.value)}
                  className="min-w-0 flex-1 rounded border border-[var(--cf-border)] bg-[var(--cf-bg-app)] px-2 py-1 font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={handleApplyQuickFen}
                  className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  Play
                </button>
              </div>
              {fenError && <p className="text-[11px] text-rose-400">{fenError}</p>}
            </div>
          ) : (
            <div className="mt-1 truncate font-mono text-[10px] text-[var(--cf-text-muted)]">
              {displayedFen}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
