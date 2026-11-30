export type NavTab =
  | "play"
  | "analysis"
  | "history"
  | "statistics"
  | "settings"
  | "about";

export type PieceColor = "w" | "b";
export type PlayerColorChoice = "white" | "black" | "random";
export type PieceSymbol = "p" | "n" | "b" | "r" | "q" | "k";

export type GameMode =
  | "vs_computer"
  | "training"
  | "free_practice"
  | "timed_practice"
  | "custom_fen"
  | "analysis";

export type BoardThemeId =
  | "classic_wood"
  | "tournament"
  | "slate"
  | "emerald"
  | "midnight"
  | "minimal";

export type PieceStyleId = "classic" | "modern" | "minimal";

export type AppThemeMode = "dark" | "light";

export type EngineStrengthPreset =
  | 400
  | 600
  | 800
  | 1000
  | 1200
  | 1400
  | 1600
  | 1800
  | 2000
  | 2200
  | 2500
  | 2800
  | "max";

export interface EngineStrengthConfig {
  mode: "elo" | "max";
  elo: number; // 100 - 3190 when mode === "elo"
}

export interface TimeControlConfig {
  id: string;
  label: string;
  untimed: boolean;
  whiteInitialMs: number;
  blackInitialMs: number;
  incrementMs: number;
  delayMs: number;
}

export type GameResult = "1-0" | "0-1" | "1/2-1/2" | "*";

export type GameResultReason =
  | "checkmate"
  | "resignation"
  | "timeout"
  | "stalemate"
  | "insufficient_material"
  | "threefold_repetition"
  | "fifty_move_rule"
  | "draw_agreement"
  | "abandoned"
  | "in_progress";

export interface RecordedMove {
  ply: number;
  moveNumber: number;
  color: PieceColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  captured?: PieceSymbol;
  fenBefore: string;
  fenAfter: string;
  isCheck: boolean;
  isCheckmate: boolean;
  elapsedWhiteMs?: number;
  elapsedBlackMs?: number;
}

export interface EnginePvLine {
  multipv: number;
  depth: number;
  seldepth: number;
  scoreCp: number | null;
  scoreMate: number | null;
  nodes: number;
  nps: number;
  timeMs: number;
  pvUci: string[];
}

export interface EngineStatus {
  ready: boolean;
  thinking: boolean;
  engineName: string;
  threads: number;
  hashMb: number;
  strengthMode: "elo" | "max";
  elo: number;
  error: string | null;
}

export interface EngineMoveResponse {
  bestMove: string;
  ponder: string | null;
  scoreCp: number | null;
  scoreMate: number | null;
  depth: number;
  seldepth?: number;
  nodes: number;
  nps: number;
  timeMs: number;
  pv: string[];
  cancelled: boolean;
}

export type MoveQuality =
  | "best"
  | "excellent"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "blunder"
  | "book";

export interface ReviewedMove {
  ply: number;
  san: string;
  uci: string;
  color: PieceColor;
  evalBeforeCp: number;
  evalAfterCp: number;
  bestMoveUci: string;
  bestMoveSan: string;
  cpLoss: number;
  winProbBefore: number;
  winProbAfter: number;
  quality: MoveQuality;
}

export interface GameReviewSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  moves: ReviewedMove[];
  counts: {
    white: Record<MoveQuality, number>;
    black: Record<MoveQuality, number>;
  };
}

export interface SavedGameRecord {
  id: string;
  mode: GameMode;
  pgn: string;
  initialFen: string;
  finalFen: string;
  result: GameResult;
  resultReason: GameResultReason;
  isFinished: boolean;
  durationMs: number;
  timeControlLabel: string;
  timeControlJson: string;
  engineElo: number | null;
  engineMode: "elo" | "max" | "none";
  playerColor: "white" | "black" | "both";
  whiteName: string;
  blackName: string;
  moveCount: number;
  createdAt: string;
  updatedAt: string;
}

export type SaveGamePayload = Omit<SavedGameRecord, "createdAt" | "updatedAt">;

export interface EloStatsRow {
  bucket: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
}

export interface TimeControlStatsRow {
  label: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface StatisticsOverview {
  totalGames: number;
  finishedGames: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  bestWinStreak: number;
  currentWinStreak: number;
  longestGameMoves: number;
  longestGameDurationMs: number;
  averageDurationMs: number;
  checkmatesDelivered: number;
  checkmatesSuffered: number;
  byElo: EloStatsRow[];
  byTimeControl: TimeControlStatsRow[];
  recentGames: SavedGameRecord[];
}

export interface AppSettings {
  appTheme: AppThemeMode;
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  showCoordinates: boolean;
  animatePieces: boolean;
  boardScale: number; // 75..115 percent
  defaultOrientation: "auto" | "white" | "black";
  defaultColor: PlayerColorChoice;
  defaultEngineMode: "elo" | "max";
  defaultEngineElo: number;
  defaultTimeControlId: string;
  allowHints: boolean;
  allowTakebacks: boolean;
  soundEnabled: boolean;
  soundVolume: number; // 0..100
  engineThreads: number;
  engineHashMb: number;
  showEngineInfo: boolean;
  showEvalBar: boolean;
}

export interface SystemCapabilities {
  logicalCpus: number;
  totalMemoryMb: number;
  recommendedThreads?: number;
  recommendedHashMb?: number;
  stockfishAvailable: boolean;
  stockfishPath: string | null;
  databasePath: string;
  appVersion: string;
}
