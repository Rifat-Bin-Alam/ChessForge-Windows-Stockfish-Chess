import type {
  AppSettings,
  BoardThemeId,
  EngineStrengthPreset,
  PieceStyleId,
  TimeControlConfig,
} from "../types/chess";

export interface BoardThemeDefinition {
  id: BoardThemeId;
  name: string;
  description: string;
  lightSquare: string;
  darkSquare: string;
  selectedSquare: string;
  lastMoveLight: string;
  lastMoveDark: string;
  coordLight: string;
  coordDark: string;
  border: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardThemeDefinition> = {
  classic_wood: {
    id: "classic_wood",
    name: "Classic Wood",
    description: "Warm walnut & maple tournament wood",
    lightSquare: "#ebd3b0",
    darkSquare: "#a87449",
    selectedSquare: "rgba(234, 179, 8, 0.55)",
    lastMoveLight: "rgba(234, 179, 8, 0.38)",
    lastMoveDark: "rgba(234, 179, 8, 0.42)",
    coordLight: "#7c4e2a",
    coordDark: "#f3e3c9",
    border: "#5c3b20",
  },
  tournament: {
    id: "tournament",
    name: "Tournament",
    description: "Traditional green & cream federation board",
    lightSquare: "#eeeed2",
    darkSquare: "#769656",
    selectedSquare: "rgba(246, 246, 105, 0.65)",
    lastMoveLight: "rgba(246, 246, 105, 0.52)",
    lastMoveDark: "rgba(186, 202, 68, 0.62)",
    coordLight: "#55723c",
    coordDark: "#f4f4dc",
    border: "#465b33",
  },
  slate: {
    id: "slate",
    name: "Slate",
    description: "Cool architectural graphite & mist",
    lightSquare: "#cbd5e1",
    darkSquare: "#64748b",
    selectedSquare: "rgba(16, 185, 129, 0.48)",
    lastMoveLight: "rgba(56, 189, 248, 0.35)",
    lastMoveDark: "rgba(56, 189, 248, 0.4)",
    coordLight: "#334155",
    coordDark: "#e2e8f0",
    border: "#334155",
  },
  emerald: {
    id: "emerald",
    name: "Emerald",
    description: "ChessForge signature brushed emerald",
    lightSquare: "#d7e4dc",
    darkSquare: "#3f7a62",
    selectedSquare: "rgba(16, 185, 129, 0.52)",
    lastMoveLight: "rgba(16, 185, 129, 0.36)",
    lastMoveDark: "rgba(52, 211, 153, 0.38)",
    coordLight: "#25503f",
    coordDark: "#ecfdf5",
    border: "#224637",
  },
  midnight: {
    id: "midnight",
    name: "Midnight",
    description: "Deep steel-blue low-glare night board",
    lightSquare: "#8fa2b9",
    darkSquare: "#36465d",
    selectedSquare: "rgba(59, 130, 246, 0.55)",
    lastMoveLight: "rgba(59, 130, 246, 0.38)",
    lastMoveDark: "rgba(96, 165, 250, 0.4)",
    coordLight: "#1e293b",
    coordDark: "#cbd5e1",
    border: "#1e293b",
  },
  minimal: {
    id: "minimal",
    name: "Minimal",
    description: "Crisp monochrome studio contrast",
    lightSquare: "#e6e7ea",
    darkSquare: "#8d939e",
    selectedSquare: "rgba(16, 185, 129, 0.5)",
    lastMoveLight: "rgba(16, 185, 129, 0.32)",
    lastMoveDark: "rgba(16, 185, 129, 0.38)",
    coordLight: "#4b5563",
    coordDark: "#f3f4f6",
    border: "#374151",
  },
};

export interface PieceStyleDefinition {
  id: PieceStyleId;
  name: string;
  description: string;
  licenseLabel: string;
  author: string;
}

export const PIECE_STYLES: Record<PieceStyleId, PieceStyleDefinition> = {
  classic: {
    id: "classic",
    name: "Classic",
    description: "Traditional Staunton proportions (Cburnett)",
    licenseLabel: "GPLv2+ / CC-BY-SA 3.0",
    author: "Colin M.L. Burnett",
  },
  modern: {
    id: "modern",
    name: "Modern",
    description: "Sharp contemporary tournament silhouettes (Chessnut)",
    licenseLabel: "Apache 2.0",
    author: "Alexis Luengas",
  },
  minimal: {
    id: "minimal",
    name: "Minimal",
    description: "Clean geometric silhouettes (Firi)",
    licenseLabel: "CC BY 4.0",
    author: "James Faure",
  },
};

export const ELO_PRESETS: EngineStrengthPreset[] = [
  400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500, 2800, "max",
];

export interface DifficultyTierInfo {
  id: string;
  label: string;
  description: string;
}

export function getDifficultyTier(
  mode: "elo" | "max" | "none",
  elo: number
): DifficultyTierInfo {
  if (mode === "none") {
    return {
      id: "none",
      label: "Local",
      description: "Engine disabled",
    };
  }
  if (mode === "max") {
    return {
      id: "max",
      label: "Maximum",
      description: "Full-strength Stockfish NNUE, unlimited search depth",
    };
  }
  if (elo <= 650) {
    return {
      id: "beginner",
      label: "Beginner",
      description: "Shallow search with beginner inaccuracies",
    };
  }
  if (elo <= 1050) {
    return {
      id: "easy",
      label: "Easy",
      description: "Casual play with simple tactical sight",
    };
  }
  if (elo < 1320) {
    return {
      id: "intermediate",
      label: "Intermediate",
      description: "Club beginner search with moderate depth",
    };
  }
  if (elo < 1800) {
    return {
      id: "advanced",
      label: "Advanced",
      description: "UCI Elo strength with solid tactical calculation",
    };
  }
  if (elo < 2200) {
    return {
      id: "expert",
      label: "Expert",
      description: "Strong tournament depth and adaptive calculation",
    };
  }
  if (elo < 2600) {
    return {
      id: "master",
      label: "Master",
      description: "Deep master-grade positional & tactical search",
    };
  }
  return {
    id: "grandmaster",
    label: "Grandmaster",
    description: "Elite GM-strength Stockfish UCI Elo search",
  };
}

export const TIME_CONTROL_PRESETS: TimeControlConfig[] = [
  {
    id: "untimed",
    label: "Untimed",
    untimed: true,
    whiteInitialMs: 0,
    blackInitialMs: 0,
    incrementMs: 0,
    delayMs: 0,
  },
  {
    id: "1+0",
    label: "1 min",
    untimed: false,
    whiteInitialMs: 60_000,
    blackInitialMs: 60_000,
    incrementMs: 0,
    delayMs: 0,
  },
  {
    id: "2+0",
    label: "2 min",
    untimed: false,
    whiteInitialMs: 120_000,
    blackInitialMs: 120_000,
    incrementMs: 0,
    delayMs: 0,
  },
  {
    id: "3+0",
    label: "3 min",
    untimed: false,
    whiteInitialMs: 180_000,
    blackInitialMs: 180_000,
    incrementMs: 0,
    delayMs: 0,
  },
  {
    id: "3+2",
    label: "3 + 2",
    untimed: false,
    whiteInitialMs: 180_000,
    blackInitialMs: 180_000,
    incrementMs: 2_000,
    delayMs: 0,
  },
  {
    id: "5+0",
    label: "5 min",
    untimed: false,
    whiteInitialMs: 300_000,
    blackInitialMs: 300_000,
    incrementMs: 0,
    delayMs: 0,
  },
  {
    id: "5+3",
    label: "5 + 3",
    untimed: false,
    whiteInitialMs: 300_000,
    blackInitialMs: 300_000,
    incrementMs: 3_000,
    delayMs: 0,
  },
  {
    id: "10+0",
    label: "10 min",
    untimed: false,
    whiteInitialMs: 600_000,
    blackInitialMs: 600_000,
    incrementMs: 0,
    delayMs: 0,
  },
  {
    id: "10+5",
    label: "10 + 5",
    untimed: false,
    whiteInitialMs: 600_000,
    blackInitialMs: 600_000,
    incrementMs: 5_000,
    delayMs: 0,
  },
  {
    id: "15+0",
    label: "15 min",
    untimed: false,
    whiteInitialMs: 900_000,
    blackInitialMs: 900_000,
    incrementMs: 0,
    delayMs: 0,
  },
  {
    id: "15+10",
    label: "15 + 10",
    untimed: false,
    whiteInitialMs: 900_000,
    blackInitialMs: 900_000,
    incrementMs: 10_000,
    delayMs: 0,
  },
  {
    id: "30+0",
    label: "30 min",
    untimed: false,
    whiteInitialMs: 1_800_000,
    blackInitialMs: 1_800_000,
    incrementMs: 0,
    delayMs: 0,
  },
  {
    id: "30+20",
    label: "30 + 20",
    untimed: false,
    whiteInitialMs: 1_800_000,
    blackInitialMs: 1_800_000,
    incrementMs: 20_000,
    delayMs: 0,
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  appTheme: "dark",
  boardTheme: "slate",
  pieceStyle: "classic",
  showCoordinates: true,
  animatePieces: true,
  boardScale: 100,
  defaultOrientation: "auto",
  defaultColor: "white",
  defaultEngineMode: "elo",
  defaultEngineElo: 1200,
  defaultTimeControlId: "10+0",
  allowHints: true,
  allowTakebacks: true,
  soundEnabled: true,
  soundVolume: 75,
  engineThreads: 4,
  engineHashMb: 256,
  showEngineInfo: true,
  showEvalBar: true,
};
