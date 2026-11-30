import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { App } from "./App";

describe("ChessForge App shell & navigation", () => {
  it("navigates across all primary views and opens New Match dialog", () => {
    render(<App />);
    expect(screen.getByText("ChessForge")).toBeInTheDocument();
    expect(screen.getByText(/by Rifat Bin Alam/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /new match/i }));
    expect(screen.getByText("New Match Setup")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    fireEvent.click(screen.getByRole("button", { name: /analysis/i }));
    expect(screen.getByText("Stockfish Evaluation")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /games history/i }));
    expect(screen.getByText("Saved Games History")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /settings/i }));
    expect(screen.getByText("Preferences & Engine Settings")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /about/i }));
    expect(screen.getByText(/Developed by Rifat Bin Alam/i)).toBeInTheDocument();
  });
});
