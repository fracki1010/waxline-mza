import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { messages } from "./messages";
import { Bar, Skeleton } from "./Skeleton";

describe("Skeleton", () => {
  it("speaks the loading text and hides the shapes", () => {
    const { container } = render(
      <Skeleton>
        <Bar text="text-title-md" />
      </Skeleton>,
    );
    expect(screen.getByRole("status")).toHaveTextContent(messages.loading);
    const shapes = container.querySelector("[aria-hidden='true']");
    expect(shapes?.querySelector(".skeleton-bar")).not.toBeNull();
    expect(shapes).toHaveTextContent("");
  });

  it("takes its own spoken label", () => {
    render(
      <Skeleton label="Cargando empresas…">
        <Bar className="h-4 w-4" />
      </Skeleton>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Cargando empresas…");
  });
});
