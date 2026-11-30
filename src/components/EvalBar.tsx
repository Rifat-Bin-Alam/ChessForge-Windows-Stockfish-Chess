import React from "react";

interface EvalBarProps {
  scoreCp: number | null; // From White's perspective
  scoreMate: number | null; // Positive = White mates, Negative = Black mates
  orientation: "white" | "black";
  heightPx: number;
}

export function formatEvalScore(
  scoreCp: number | null,
  scoreMate: number | null
): string {
  if (scoreMate !== null) {
    return `M${Math.abs(scoreMate)}`;
  }
  if (scoreCp === null) return "0.0";
  const pawns = scoreCp / 100;
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

function computeWhiteFillPercent(
  scoreCp: number | null,
  scoreMate: number | null
): number {
  if (scoreMate !== null) {
    return scoreMate > 0 ? 98 : 2;
  }
  if (scoreCp === null) return 50;
  // Smooth sigmoid mapping centipawns -> visual percentage (5% .. 95%)
  const winProb = 1 / (1 + Math.exp(-0.004 * scoreCp));
  return Math.max(4, Math.min(96, winProb * 100));
}

export const EvalBar: React.FC<EvalBarProps> = ({
  scoreCp,
  scoreMate,
  orientation,
  heightPx,
}) => {
  const whitePct = computeWhiteFillPercent(scoreCp, scoreMate);
  const label = formatEvalScore(scoreCp, scoreMate);
  const whiteWinning =
    scoreMate !== null ? scoreMate > 0 : (scoreCp ?? 0) >= 0;

  return (
    <div
      className="relative flex w-6 flex-col overflow-hidden rounded-md border border-[var(--cf-border)] bg-[#1f242d] shadow-inner"
      style={{ height: heightPx }}
      title={`Evaluation: ${label}`}
    >
      {orientation === "white" ? (
        <>
          <div
            className="w-full bg-[#1b2029] transition-all duration-300"
            style={{ height: `${100 - whitePct}%` }}
          />
          <div
            className="w-full bg-[#e6ebf2] transition-all duration-300"
            style={{ height: `${whitePct}%` }}
          />
        </>
      ) : (
        <>
          <div
            className="w-full bg-[#e6ebf2] transition-all duration-300"
            style={{ height: `${whitePct}%` }}
          />
          <div
            className="w-full bg-[#1b2029] transition-all duration-300"
            style={{ height: `${100 - whitePct}%` }}
          />
        </>
      )}

      <span
        className={`pointer-events-none absolute inset-x-0 text-center text-[9px] font-bold tracking-tight tabular-nums ${
          whiteWinning
            ? orientation === "white"
              ? "bottom-1 text-slate-900"
              : "top-1 text-slate-900"
            : orientation === "white"
              ? "top-1 text-slate-200"
              : "bottom-1 text-slate-200"
        }`}
      >
        {label}
      </span>
    </div>
  );
};
