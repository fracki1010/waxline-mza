import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { messages } from "./messages";
import { LoadError, Loading } from "./StartScreens";

describe("start screens", () => {
  it("loading shows the logo, the app name and list shapes, with no spinner", () => {
    const { container } = render(<Loading focus={false} />);
    expect(container.querySelector("header img")).toHaveAttribute("src");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(messages.appName);
    expect(screen.getByRole("status")).toHaveTextContent(messages.loading);
    expect(container.querySelector(".skeleton-bar")).not.toBeNull();
    expect(container.querySelector(".animate-spin")).toBeNull();
  });

  it("the panel starts with the shape of its own list, not the staff home", () => {
    const { container, rerender } = render(<Loading focus={false} />);
    expect(container.querySelector("main")).toHaveClass("app-main");
    rerender(<Loading focus={false} panel />);
    expect(container.querySelector("main")).not.toHaveClass("app-main");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(container.querySelector(".skeleton-bar")).not.toBeNull();
  });

  it("the load error shows the logo above its heading", () => {
    const { container } = render(<LoadError text="x" onRetry={() => {}} />);
    const logo = container.querySelector("img");
    expect(logo).toHaveAttribute("alt", "");
    const heading = screen.getByRole("heading", { level: 1 });
    expect(logo!.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
