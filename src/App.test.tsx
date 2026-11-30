import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "./App";
import { DEFAULT_SETTINGS } from "./constants/themes";
import { tauriBridge } from "./services/tauriBridge";

describe("ChessForge App shell & welcome startup flow", () => {
  it("opens on WelcomeView instead of auto-starting a default game and preserves navigation", () => {
    const bestMoveSpy = vi.spyOn(tauriBridge, "engineGetBestMove");
    const saveGameSpy = vi.spyOn(tauriBridge, "saveGame");

    try {
      const { container } = render(<App />);

      expect(screen.getAllByText("ChessForge").length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/by Rifat Bin Alam/i).length).toBeGreaterThanOrEqual(1);

      // Welcome screen is displayed instead of a broken auto-started chessboard
      expect(screen.getByTestId("welcome-view")).toBeInTheDocument();
      expect(screen.getByText("Ready to play?")).toBeInTheDocument();
      expect(
        container.querySelector('[data-testid="chessboard-root"]')
      ).not.toBeInTheDocument();
      expect(bestMoveSpy).not.toHaveBeenCalled();
      expect(saveGameSpy).not.toHaveBeenCalled();

      // Primary Welcome CTA opens existing New Match Setup modal; Cancel returns to Welcome
      fireEvent.click(screen.getByRole("button", { name: /^new game$/i }));
      expect(screen.getByText("New Match Setup")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
      expect(screen.getByTestId("welcome-view")).toBeInTheDocument();

      // Sidebar New Match CTA also opens New Match Setup
      fireEvent.click(screen.getByRole("button", { name: /new match/i }));
      expect(screen.getByText("New Match Setup")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

      // Navigate across all primary views via sidebar nav
      const nav = screen.getByRole("navigation");
      fireEvent.click(within(nav).getByRole("button", { name: /analysis/i }));
      expect(screen.getByText("Stockfish Evaluation")).toBeInTheDocument();

      fireEvent.click(within(nav).getByRole("button", { name: /games history/i }));
      expect(screen.getByText("Saved Games History")).toBeInTheDocument();

      fireEvent.click(within(nav).getByRole("button", { name: /settings/i }));
      expect(screen.getByText("Preferences & Engine Settings")).toBeInTheDocument();

      fireEvent.click(within(nav).getByRole("button", { name: /about/i }));
      expect(screen.getByText(/Developed by Rifat Bin Alam/i)).toBeInTheDocument();

      // Returning to Play tab while no game has been started shows WelcomeView again
      fireEvent.click(within(nav).getByRole("button", { name: /^play$/i }));
      expect(screen.getByTestId("welcome-view")).toBeInTheDocument();

      // Starting a game from WelcomeView -> New Match Setup mounts the live board
      fireEvent.click(screen.getByRole("button", { name: /^new game$/i }));
      fireEvent.click(screen.getByRole("button", { name: /start match/i }));
      expect(screen.queryByTestId("welcome-view")).not.toBeInTheDocument();
      expect(
        container.querySelector('[data-testid="chessboard-root"]')
      ).toBeInTheDocument();
    } finally {
      bestMoveSpy.mockRestore();
      saveGameSpy.mockRestore();
    }
  });

  it("shows secondary WelcomeView shortcuts to History, Analysis, and Settings", () => {
    render(<App />);
    const welcome = screen.getByTestId("welcome-view");

    fireEvent.click(within(welcome).getByRole("button", { name: /games history/i }));
    expect(screen.getByText("Saved Games History")).toBeInTheDocument();

    const nav = screen.getByRole("navigation");
    fireEvent.click(within(nav).getByRole("button", { name: /^play$/i }));
    fireEvent.click(
      within(screen.getByTestId("welcome-view")).getByRole("button", {
        name: /analysis/i,
      })
    );
    expect(screen.getByText("Stockfish Evaluation")).toBeInTheDocument();

    fireEvent.click(within(nav).getByRole("button", { name: /^play$/i }));
    fireEvent.click(
      within(screen.getByTestId("welcome-view")).getByRole("button", {
        name: /settings/i,
      })
    );
    expect(screen.getByText("Preferences & Engine Settings")).toBeInTheDocument();
    expect(DEFAULT_SETTINGS.defaultEngineElo).toBe(1200);
  });
});
