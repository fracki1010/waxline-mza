import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Drawer } from "./Drawer";

describe("Drawer", () => {
  it("renders nothing while closed", () => {
    render(
      <Drawer open={false} title="Nuevo cliente" onClose={() => {}}>
        <p>contenido</p>
      </Drawer>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the title and content as a dialog while open", () => {
    render(
      <Drawer open title="Nuevo cliente" onClose={() => {}}>
        <p>contenido</p>
      </Drawer>,
    );
    expect(screen.getByRole("dialog", { name: "Nuevo cliente" })).toBeInTheDocument();
    expect(screen.getByText("contenido")).toBeInTheDocument();
  });

  it("closes on the close button, Escape and a tap on the backdrop", () => {
    const onClose = vi.fn();
    render(
      <Drawer open title="Nueva venta" onClose={onClose}>
        <p>contenido</p>
      </Drawer>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("does not close when the content itself is tapped", () => {
    const onClose = vi.fn();
    render(
      <Drawer open title="Nueva venta" onClose={onClose}>
        <p>contenido</p>
      </Drawer>,
    );
    fireEvent.click(screen.getByText("contenido"));
    expect(onClose).not.toHaveBeenCalled();
  });
});
