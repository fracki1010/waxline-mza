import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

// Some suites run in Node, without a DOM.
afterEach(() => {
  if (typeof localStorage !== "undefined") localStorage.clear();
});
