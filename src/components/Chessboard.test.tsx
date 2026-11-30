import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Chessboard } from "./Chessboard";
import { STANDARD_START_FEN } from "../utils/chessHelpers";

describe("Chessboard UI interactions", () => {
  it("renders 64 squares with SVG piece assets and handles click-to-move", () => {
    const onMoveAttempt = vi.fn(() => true);
    const { container } = render(
      <Chessboard
        fen={STANDARD_START_FEN}
        orientation="white"
        boardTheme="slate"
        pieceStyle="classic"
        showCoordinates={true}
        interactive={true}
        allowedColor="w"
        boardSizePx={480}
        onMoveAttempt={onMoveAttempt}
      />
    );

    const squares = container.querySelectorAll("[data-square]");
    expect(squares.length).toBe(64);
    expect(squares[0].getAttribute("data-square")).toBe("a8");
    expect(squares[63].getAttribute("data-square")).toBe("h1");

    const e2 = container.querySelector('[data-square="e2"]')!;
    const e4 = container.querySelector('[data-square="e4"]')!;
    fireEvent.pointerDown(e2, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerDown(e4, { button: 0, clientX: 100, clientY: 50 });

    expect(onMoveAttempt).toHaveBeenCalledWith("e2", "e4");
  });

  it("flips board coordinates and opens promotion picker for promotion moves", () => {
    const onMoveAttempt = vi.fn(() => true);
    const promoFen = "4k3/P7/8/8/8/8/8/4K3 w - - 0 1";
    const { container } = render(
      <Chessboard
        fen={promoFen}
        orientation="black"
        boardTheme="classic_wood"
        pieceStyle="modern"
        showCoordinates={true}
        interactive={true}
        allowedColor="w"
        boardSizePx={480}
        onMoveAttempt={onMoveAttempt}
      />
    );

    const squares = container.querySelectorAll("[data-square]");
    expect(squares[0].getAttribute("data-square")).toBe("h1");

    const a7 = container.querySelector('[data-square="a7"]')!;
    const a8 = container.querySelector('[data-square="a8"]')!;
    fireEvent.pointerDown(a7, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.pointerDown(a8, { button: 0, clientX: 20, clientY: 10 });

    const picker = screen.getByTestId("promotion-picker");
    expect(picker).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("promote-r"));
    expect(onMoveAttempt).toHaveBeenCalledWith("a7", "a8", "r");
  });
});
