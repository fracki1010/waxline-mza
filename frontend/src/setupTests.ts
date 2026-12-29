import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach } from "vitest";

// Some suites run in Node, without a DOM.
afterEach(() => {
  if (typeof localStorage !== "undefined") localStorage.clear();
});

// jsdom has no modal dialogs. Like a browser, closing gives the focus back.
beforeEach(() => {
  if (typeof HTMLDialogElement === "undefined") return;
  let opener: Element | null = null;
  HTMLDialogElement.prototype.showModal = function () {
    opener = document.activeElement;
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    (opener as HTMLElement | null)?.focus();
  };
});
