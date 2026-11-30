import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, type Move, type Square } from "chess.js";
import { BOARD_THEMES } from "../constants/themes";
import type {
  BoardThemeId,
  PieceColor,
  PieceStyleId,
  PieceSymbol,
} from "../types/chess";
import {
  FILES,
  RANKS,
  getOrderedSquares,
  getPieceAssetUrl,
  isLightSquare,
} from "../utils/chessHelpers";

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
}

interface ChessboardProps {
  fen: string;
  orientation: "white" | "black";
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  showCoordinates: boolean;
  animatePieces?: boolean;
  interactive: boolean;
  allowedColor?: PieceColor | "both";
  lastMove?: { from: string; to: string } | null;
  arrows?: BoardArrow[];
  boardSizePx: number;
  onMoveAttempt: (from: string, to: string, promotion?: string) => boolean;
}

interface PendingPromotion {
  from: Square;
  to: Square;
  color: PieceColor;
}

interface DragState {
  from: Square;
  color: PieceColor;
  type: PieceSymbol;
  startX: number;
  startY: number;
  clientX: number;
  clientY: number;
  active: boolean;
}

function squareToBoardXY(
  square: string,
  flipped: boolean
): { x: number; y: number } {
  const fileIdx = square.charCodeAt(0) - "a".charCodeAt(0);
  const rankIdx = Number(square[1]) - 1; // 0 for rank 1, 7 for rank 8
  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? rankIdx : 7 - rankIdx;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

export const Chessboard: React.FC<ChessboardProps> = ({
  fen,
  orientation,
  boardTheme,
  pieceStyle,
  showCoordinates,
  animatePieces = true,
  interactive,
  allowedColor = "both",
  lastMove = null,
  arrows = [],
  boardSizePx,
  onMoveAttempt,
}) => {
  const flipped = orientation === "black";
  const theme = BOARD_THEMES[boardTheme];
  const boardRef = useRef<HTMLDivElement | null>(null);

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [hoverSquare, setHoverSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] =
    useState<PendingPromotion | null>(null);

  // Clear transient selection/promotion whenever FEN changes
  useEffect(() => {
    setSelectedSquare(null);
    setDragState(null);
    setHoverSquare(null);
    setPendingPromotion(null);
  }, [fen]);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const turn = chess.turn();
  const isCheck = chess.isCheck();

  const checkedKingSquare = useMemo(() => {
    if (!isCheck) return null;
    const found = chess.findPiece({ type: "k", color: turn });
    return found[0] ?? null;
  }, [chess, isCheck, turn]);

  const activeSourceSquare = dragState?.active ? dragState.from : selectedSquare;

  const legalMovesFromSource = useMemo<Move[]>(() => {
    if (!interactive || !activeSourceSquare) return [];
    const piece = chess.get(activeSourceSquare);
    if (!piece) return [];
    if (allowedColor !== "both" && piece.color !== allowedColor) return [];
    if (piece.color !== turn) return [];
    return chess.moves({ square: activeSourceSquare, verbose: true });
  }, [chess, interactive, activeSourceSquare, allowedColor, turn]);

  const legalTargetsMap = useMemo(() => {
    const map = new Map<Square, Move[]>();
    for (const m of legalMovesFromSource) {
      const list = map.get(m.to) ?? [];
      list.push(m);
      map.set(m.to, list);
    }
    return map;
  }, [legalMovesFromSource]);

  const canInteractWithPiece = useCallback(
    (pieceColor: PieceColor) => {
      if (!interactive) return false;
      if (pieceColor !== turn) return false;
      if (allowedColor !== "both" && pieceColor !== allowedColor) return false;
      return true;
    },
    [interactive, turn, allowedColor]
  );

  const clientPointToSquare = useCallback(
    (clientX: number, clientY: number): Square | null => {
      const el = boardRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }
      const col = Math.min(
        7,
        Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8))
      );
      const row = Math.min(
        7,
        Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8))
      );
      const file = flipped ? FILES[7 - col] : FILES[col];
      const rank = flipped ? RANKS[7 - row] : RANKS[row];
      return `${file}${rank}` as Square;
    },
    [flipped]
  );

  const tryCommitMove = useCallback(
    (from: Square, to: Square) => {
      const moves = chess
        .moves({ square: from, verbose: true })
        .filter((m) => m.to === to);
      if (moves.length === 0) return false;

      if (moves.some((m) => m.isPromotion())) {
        const piece = chess.get(from);
        setPendingPromotion({
          from,
          to,
          color: piece?.color ?? turn,
        });
        setSelectedSquare(null);
        return true;
      }

      const ok = onMoveAttempt(from, to);
      if (ok) {
        setSelectedSquare(null);
      }
      return ok;
    },
    [chess, onMoveAttempt, turn]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedSquare(null);
        setDragState(null);
        setHoverSquare(null);
        setPendingPromotion(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      const dist = Math.hypot(dx, dy);
      const active = dragState.active || dist > 5;
      setDragState((prev) =>
        prev
          ? {
              ...prev,
              clientX: e.clientX,
              clientY: e.clientY,
              active,
            }
          : null
      );
      if (active) {
        setHoverSquare(clientPointToSquare(e.clientX, e.clientY));
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (dragState.active) {
        const targetSq = clientPointToSquare(e.clientX, e.clientY);
        if (targetSq && targetSq !== dragState.from) {
          tryCommitMove(dragState.from, targetSq);
        }
      }
      setDragState(null);
      setHoverSquare(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [dragState, clientPointToSquare, tryCommitMove]);

  const handleSquarePointerDown = (
    e: React.PointerEvent,
    sq: Square
  ) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (pendingPromotion) return;

    const piece = chess.get(sq);

    // If a piece is already selected and user clicks a legal destination square
    if (selectedSquare && legalTargetsMap.has(sq)) {
      tryCommitMove(selectedSquare, sq);
      return;
    }

    if (piece && canInteractWithPiece(piece.color)) {
      setSelectedSquare(selectedSquare === sq ? null : sq);
      setDragState({
        from: sq,
        color: piece.color,
        type: piece.type,
        startX: e.clientX,
        startY: e.clientY,
        clientX: e.clientX,
        clientY: e.clientY,
        active: false,
      });
    } else {
      setSelectedSquare(null);
    }
  };

  const orderedSquares = useMemo(() => getOrderedSquares(flipped), [flipped]);
  const squareSize = boardSizePx / 8;

  const promotionColIndex = useMemo(() => {
    if (!pendingPromotion) return 0;
    const fileIdx = pendingPromotion.to.charCodeAt(0) - "a".charCodeAt(0);
    return flipped ? 7 - fileIdx : fileIdx;
  }, [pendingPromotion, flipped]);

  const promotionAtTop = useMemo(() => {
    if (!pendingPromotion) return true;
    const rankNum = Number(pendingPromotion.to[1]);
    return flipped ? rankNum === 1 : rankNum === 8;
  }, [pendingPromotion, flipped]);

  return (
    <div
      className="relative select-none rounded-lg shadow-2xl"
      style={{
        width: boardSizePx,
        height: boardSizePx,
        border: `3px solid ${theme.border}`,
      }}
      data-testid="chessboard-root"
    >
      <div
        ref={boardRef}
        className="grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-[5px]"
      >
        {orderedSquares.map((sq, idx) => {
          const row = Math.floor(idx / 8);
          const col = idx % 8;
          const light = isLightSquare(sq);
          const piece = chess.get(sq);
          const isSelected = selectedSquare === sq;
          const isLastFrom = lastMove?.from === sq;
          const isLastTo = lastMove?.to === sq;
          const isCheckedKing = checkedKingSquare === sq;
          const isLegalTarget = legalTargetsMap.has(sq);
          const isHoverTarget =
            dragState?.active && hoverSquare === sq && isLegalTarget;
          const isDraggedOrigin =
            dragState?.active && dragState.from === sq;

          let overlayColor: string | null = null;
          if (isSelected) {
            overlayColor = theme.selectedSquare;
          } else if (isLastFrom || isLastTo) {
            overlayColor = light ? theme.lastMoveLight : theme.lastMoveDark;
          }

          const showRankCoord = showCoordinates && col === 0;
          const showFileCoord = showCoordinates && row === 7;
          const coordColor = light ? theme.coordLight : theme.coordDark;

          return (
            <div
              key={sq}
              data-square={sq}
              onPointerDown={(e) => handleSquarePointerDown(e, sq)}
              className="relative flex items-center justify-center"
              style={{
                backgroundColor: light ? theme.lightSquare : theme.darkSquare,
                cursor:
                  piece && canInteractWithPiece(piece.color)
                    ? dragState?.active
                      ? "grabbing"
                      : "grab"
                    : isLegalTarget
                      ? "pointer"
                      : "default",
              }}
            >
              {/* Selected / Last Move Highlight */}
              {overlayColor && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ backgroundColor: overlayColor }}
                />
              )}

              {/* King in Check Radial Glow */}
              {isCheckedKing && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(239,68,68,0.9) 0%, rgba(220,38,38,0.5) 48%, rgba(185,28,28,0) 76%)",
                  }}
                />
              )}

              {/* Hover Drag Target Highlight */}
              {isHoverTarget && (
                <div
                  className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-emerald-400/90"
                  style={{ backgroundColor: "rgba(16, 185, 129, 0.22)" }}
                />
              )}

              {/* Rank / File Coordinates */}
              {showRankCoord && (
                <span
                  className="pointer-events-none absolute top-0.5 left-1 text-[10px] font-bold leading-none"
                  style={{ color: coordColor }}
                >
                  {sq[1]}
                </span>
              )}
              {showFileCoord && (
                <span
                  className="pointer-events-none absolute right-1 bottom-0.5 text-[10px] font-bold leading-none"
                  style={{ color: coordColor }}
                >
                  {sq[0]}
                </span>
              )}

              {/* Piece Image */}
              {piece && (
                <img
                  src={getPieceAssetUrl(pieceStyle, piece.color, piece.type)}
                  alt={`${piece.color}${piece.type}`}
                  draggable={false}
                  className={`pointer-events-none relative z-10 h-[86%] w-[86%] object-contain ${
                    animatePieces ? "transition-transform duration-150" : ""
                  }`}
                  style={{
                    opacity: isDraggedOrigin ? 0.25 : 1,
                    filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.38))",
                  }}
                />
              )}

              {/* Legal Move Indicator */}
              {isLegalTarget && !piece && (
                <div
                  className="pointer-events-none relative z-20 rounded-full"
                  style={{
                    width: "28%",
                    height: "28%",
                    backgroundColor: "rgba(15, 23, 42, 0.26)",
                    boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.12)",
                  }}
                />
              )}
              {isLegalTarget && piece && (
                <div
                  className="pointer-events-none absolute inset-[6%] z-20 rounded-full border-[4px]"
                  style={{
                    borderColor: "rgba(15, 23, 42, 0.34)",
                  }}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* SVG Arrow Overlay (Hint & Analysis Best Move) */}
      {arrows.length > 0 && (
        <svg
          viewBox="0 0 800 800"
          className="pointer-events-none absolute inset-0 z-30 h-full w-full"
        >
          <defs>
            {arrows.map((arrow, i) => (
              <marker
                key={`marker-${i}`}
                id={`cf-arrowhead-${i}`}
                markerWidth="4"
                markerHeight="4"
                refX="2.4"
                refY="2"
                orient="auto"
              >
                <path d="M 0 0.3 L 3.4 2 L 0 3.7 Z" fill={arrow.color} />
              </marker>
            ))}
          </defs>
          {arrows.map((arrow, i) => {
            const start = squareToBoardXY(arrow.from, flipped);
            const end = squareToBoardXY(arrow.to, flipped);
            const dx = end.x - start.x;
            const dy = end.y - start.y;
            const len = Math.hypot(dx, dy) || 1;
            const shorten = 18;
            const x2 = end.x - (dx / len) * shorten;
            const y2 = end.y - (dy / len) * shorten;
            return (
              <line
                key={`${arrow.from}-${arrow.to}-${i}`}
                x1={start.x}
                y1={start.y}
                x2={x2}
                y2={y2}
                stroke={arrow.color}
                strokeWidth="15"
                strokeLinecap="round"
                opacity="0.86"
                markerEnd={`url(#cf-arrowhead-${i})`}
              />
            );
          })}
        </svg>
      )}

      {/* Floating Dragged Piece */}
      {dragState?.active && (
        <img
          src={getPieceAssetUrl(pieceStyle, dragState.color, dragState.type)}
          alt="dragging piece"
          draggable={false}
          className="pointer-events-none fixed z-50"
          style={{
            width: squareSize * 0.96,
            height: squareSize * 0.96,
            left: dragState.clientX - (squareSize * 0.96) / 2,
            top: dragState.clientY - (squareSize * 0.96) / 2,
            filter: "drop-shadow(0 10px 14px rgba(0,0,0,0.5))",
          }}
        />
      )}

      {/* Pawn Promotion Overlay */}
      {pendingPromotion && (
        <div
          className="absolute inset-0 z-40 bg-black/45 backdrop-blur-[1px]"
          onClick={() => setPendingPromotion(null)}
        >
          <div
            className="absolute flex flex-col overflow-hidden rounded-lg border border-slate-600 bg-[#151a23] shadow-2xl"
            style={{
              width: squareSize,
              left: promotionColIndex * squareSize,
              top: promotionAtTop ? 0 : undefined,
              bottom: promotionAtTop ? undefined : 0,
            }}
            onClick={(e) => e.stopPropagation()}
            data-testid="promotion-picker"
          >
            {(["q", "r", "b", "n"] as const).map((promoPiece) => (
              <button
                key={promoPiece}
                type="button"
                data-testid={`promote-${promoPiece}`}
                onClick={() => {
                  const ok = onMoveAttempt(
                    pendingPromotion.from,
                    pendingPromotion.to,
                    promoPiece
                  );
                  if (ok) setPendingPromotion(null);
                }}
                className="flex items-center justify-center transition-colors hover:bg-emerald-500/25"
                style={{ width: squareSize, height: squareSize }}
              >
                <img
                  src={getPieceAssetUrl(
                    pieceStyle,
                    pendingPromotion.color,
                    promoPiece
                  )}
                  alt={`Promote to ${promoPiece}`}
                  className="h-[82%] w-[82%] object-contain"
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
