import { describe, expect, it } from "vitest";
import {
  classifyMoveByWinProbLoss,
  cpToWhiteWinProbability,
  scoreToEffectiveCp,
} from "./gameReview";

describe("gameReview engine classification math", () => {
  it("converts centipawns and mates to balanced win probabilities", () => {
    expect(cpToWhiteWinProbability(0)).toBeCloseTo(50, 2);
    expect(cpToWhiteWinProbability(300)).toBeGreaterThan(70);
    expect(cpToWhiteWinProbability(-300)).toBeLessThan(30);
    expect(scoreToEffectiveCp(null, 2)).toBeGreaterThan(9000);
    expect(scoreToEffectiveCp(null, -1)).toBeLessThan(-9000);
  });

  it("classifies moves accurately by win probability loss", () => {
    expect(classifyMoveByWinProbLoss(0, true)).toBe("best");
    expect(classifyMoveByWinProbLoss(1.2, false)).toBe("excellent");
    expect(classifyMoveByWinProbLoss(4.0, false)).toBe("good");
    expect(classifyMoveByWinProbLoss(8.5, false)).toBe("inaccuracy");
    expect(classifyMoveByWinProbLoss(16.0, false)).toBe("mistake");
    expect(classifyMoveByWinProbLoss(28.0, false)).toBe("blunder");
  });
});
