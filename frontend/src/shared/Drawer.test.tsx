import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Drawer, DrawerFoot } from "./Drawer";

function Harness({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>abrir</button>
      <Drawer
        open={open}
        title="Nueva venta"
        onClose={() => {
          onClose();
          setOpen(false);
        }}
      >
        <input aria-label="Nombre" />
        <button>Sumar uno</button>
      </Drawer>
    </>
  );
}

function openDrawer(onClose?: () => void) {
  render(<Harness onClose={onClose} />);
  const opener = screen.getByRole("button", { name: "abrir" });
  opener.focus();
  fireEvent.click(opener);
  return screen.getByRole<HTMLDialogElement>("dialog", { name: "Nueva venta" });
}

type Step = "pointerDown" | "pointerMove" | "pointerUp" | "pointerCancel";

// jsdom has no PointerEvent: the coordinates, the finger and the time are set by hand.
function touch(sheet: HTMLElement, step: Step, y: number, at: number, id = 1, type = "touch") {
  const header = sheet.querySelector("header") as HTMLElement;
  header.setPointerCapture = () => {};
  Object.defineProperty(sheet, "offsetHeight", { value: 400, configurable: true });
  const event = createEvent[step](header);
  // React reads a timeStamp of 0 as missing, so the clock starts at 1.
  const values = { clientY: y, pointerType: type, pointerId: id, timeStamp: 1 + at };
  for (const [key, value] of Object.entries(values)) Object.defineProperty(event, key, { value });
  fireEvent(header, event);
}

function drag(
  sheet: HTMLElement,
  distance: number,
  ms: number,
  last: Step = "pointerUp",
  type = "touch",
) {
  touch(sheet, "pointerDown", 100, 0, 1, type);
  touch(sheet, "pointerMove", 100 + distance, ms, 1, type);
  const during = sheet.style.transform;
  touch(sheet, last, 100 + distance, ms, 1, type);
  return during;
}

const closed = () => expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

describe("Drawer", () => {
  it("shows nothing while closed", () => {
    render(<Harness />);
    closed();
    expect(screen.queryByLabelText("Nombre")).not.toBeInTheDocument();
  });

  it("moves the focus to its title and gives it back on closing", () => {
    openDrawer();
    expect(screen.getByRole("heading", { name: "Nueva venta" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    closed();
    expect(screen.getByRole("button", { name: "abrir" })).toHaveFocus();
    expect(screen.queryByLabelText("Nombre")).not.toBeInTheDocument();
  });

  it("closes on Escape and on a tap outside, not on a tap inside", () => {
    const sheet = openDrawer();
    fireEvent.click(screen.getByLabelText("Nombre"));
    expect(sheet).toHaveAttribute("open");
    fireEvent.click(sheet);
    closed();
    fireEvent.click(screen.getByRole("button", { name: "abrir" }));
    fireEvent(sheet, new Event("cancel", { cancelable: true }));
    closed();
  });

  it("tells its owner when the browser closed it without asking", () => {
    const onClose = vi.fn();
    const sheet = openDrawer(onClose);
    sheet.close();
    fireEvent(sheet, new Event("close"));
    expect(onClose).toHaveBeenCalledOnce();
    // Nothing of that form is left for the next time.
    expect(screen.queryByLabelText("Nombre")).not.toBeInTheDocument();
  });

  it("keeps what was typed after a tap outside or a drag, and still closes from the button", () => {
    const sheet = openDrawer();
    fireEvent.input(screen.getByLabelText("Nombre"), { target: { value: "Marta" } });
    fireEvent.click(sheet);
    drag(sheet, 300, 1000);
    expect(screen.getByLabelText("Nombre")).toHaveValue("Marta");
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    closed();
  });

  it("keeps a change made with a button of the form after a tap outside", () => {
    const sheet = openDrawer();
    fireEvent.click(screen.getByRole("button", { name: "Sumar uno" }));
    fireEvent.click(sheet);
    expect(sheet).toHaveAttribute("open");
  });

  it("ignores a second finger during a drag", () => {
    const sheet = openDrawer();
    touch(sheet, "pointerDown", 100, 0);
    touch(sheet, "pointerMove", 200, 1000);
    touch(sheet, "pointerDown", 110, 1100, 2);
    touch(sheet, "pointerMove", 390, 1200, 2);
    touch(sheet, "pointerUp", 390, 1200, 2);
    expect(sheet.style.transform).toBe("translateY(100px)");
    expect(sheet).toHaveAttribute("open");
  });

  it("stays when the finger was going back up or had stopped", () => {
    const sheet = openDrawer();
    touch(sheet, "pointerDown", 100, 0);
    touch(sheet, "pointerMove", 220, 60);
    touch(sheet, "pointerMove", 130, 120);
    touch(sheet, "pointerUp", 130, 125);
    expect(sheet).toHaveAttribute("open");
    touch(sheet, "pointerDown", 100, 1000);
    touch(sheet, "pointerMove", 160, 1050);
    touch(sheet, "pointerUp", 160, 1500);
    expect(sheet).toHaveAttribute("open");
  });

  it("follows the finger and closes on a long drag or a flick", () => {
    const sheet = openDrawer();
    expect(drag(sheet, 200, 5000)).toBe("translateY(200px)");
    closed();
    fireEvent.click(screen.getByRole("button", { name: "abrir" }));
    drag(sheet, 60, 200);
    closed();
  });

  it("returns home after a short, cancelled or upward drag, and ignores the mouse", () => {
    const sheet = openDrawer();
    drag(sheet, 60, 2000);
    drag(sheet, 300, 100, "pointerCancel");
    expect(drag(sheet, -80, 100)).toBe("translateY(0px)");
    expect(drag(sheet, 300, 100, "pointerUp", "mouse")).toBe("");
    expect(sheet).toHaveAttribute("open");
    expect(sheet.style.transform).toBe("");
  });

  it("keeps its content until it has slid away, and stays if reopened meanwhile", async () => {
    const sheet = openDrawer();
    let end = () => {};
    const finished = () => new Promise<void>((resolve) => (end = resolve));
    sheet.getAnimations = () => [{ finished: finished() } as unknown as Animation];
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(sheet).toHaveAttribute("data-closing");
    expect(screen.getByLabelText("Nombre")).toBeInTheDocument();

    fireEvent.click(screen.getByText("abrir"));
    end();
    await Promise.resolve();
    await Promise.resolve();
    expect(sheet).toHaveAttribute("open");
    expect(sheet).not.toHaveAttribute("data-closing");

    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    end();
    await vi.waitFor(closed);
  });
});

describe("DrawerFoot", () => {
  it("announces the error next to the action", () => {
    const { rerender } = render(<DrawerFoot error={null}>x</DrawerFoot>);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    rerender(<DrawerFoot error="Revise los datos.">x</DrawerFoot>);
    expect(screen.getByRole("alert")).toHaveTextContent("Revise los datos.");
  });
});
