import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HomeSkeleton } from "../features/home/HomeSkeleton";
import { EmptyScreen } from "./Brand";

describe("the logo inside the app", () => {
  it("stands above the text of an empty screen, without being read aloud", () => {
    const { container } = render(<EmptyScreen text="Nada por ahora" />);
    expect(screen.getByText("Nada por ahora")).toBeVisible();
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
  });

  it("is already in the strip of Home while the app loads", () => {
    const { container } = render(<HomeSkeleton />);
    expect(container.querySelector(".brand-card img")).toHaveAttribute("src");
  });
});
