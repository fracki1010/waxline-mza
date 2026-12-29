import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useScreenFocus } from "./useScreenFocus";

afterEach(cleanup);

function Title() {
  return (
    <h1 ref={useScreenFocus()} tabIndex={-1}>
      Detail
    </h1>
  );
}

// The page is the same document from screen to screen, so the scroll of the last one would stay.
it("opens a screen at the top, with the focus on its heading", () => {
  document.documentElement.scrollTop = 400;
  render(<Title />);
  expect(document.documentElement.scrollTop).toBe(0);
  expect(document.activeElement).toBe(screen.getByRole("heading"));
});
