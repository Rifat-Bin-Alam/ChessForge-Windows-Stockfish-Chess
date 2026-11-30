import React from "react";
import type { PieceColor, PieceStyleId, PieceSymbol } from "../types/chess";
import { getPieceAssetUrl } from "../utils/chessHelpers";

interface CapturedPiecesStripProps {
  capturedPieces: PieceSymbol[];
  capturedPieceColor: PieceColor; // Color of the captured pieces being displayed
  pieceStyle: PieceStyleId;
  materialAdvantage: number;
}

export const CapturedPiecesStrip: React.FC<CapturedPiecesStripProps> = ({
  capturedPieces,
  capturedPieceColor,
  pieceStyle,
  materialAdvantage,
}) => {
  if (capturedPieces.length === 0 && materialAdvantage <= 0) {
    return <div className="h-5" />;
  }

  return (
    <div className="flex h-5 items-center gap-1">
      <div className="flex items-center -space-x-1.5">
        {capturedPieces.map((pieceType, idx) => (
          <img
            key={`${pieceType}-${idx}`}
            src={getPieceAssetUrl(pieceStyle, capturedPieceColor, pieceType)}
            alt={pieceType}
            className="h-4 w-4 object-contain opacity-90"
          />
        ))}
      </div>
      {materialAdvantage > 0 && (
        <span className="ml-1 rounded bg-[var(--cf-bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400 tabular-nums">
          +{materialAdvantage}
        </span>
      )}
    </div>
  );
};
