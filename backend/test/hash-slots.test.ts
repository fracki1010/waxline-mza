import { expect, it } from "vitest";
import { BUSY, withHashSlot } from "../src/services/hash-slots.js";

it("runs four at once, refuses the fifth, and frees the slot on success and on failure", async () => {
  const releases: (() => void)[] = [];
  const held = () => withHashSlot(() => new Promise<string>((r) => releases.push(() => r("ok"))));
  const running = [held(), held(), held()];
  let fail!: (e: Error) => void;
  const failing = withHashSlot(() => new Promise<string>((_, reject) => (fail = reject)));

  expect(await withHashSlot(() => Promise.resolve("late"))).toBe(BUSY);

  fail(new Error("boom"));
  await expect(failing).rejects.toThrow("boom");
  expect(await withHashSlot(() => Promise.resolve("next"))).toBe("next");

  releases.forEach((release) => release());
  expect(await Promise.all(running)).toEqual(["ok", "ok", "ok"]);
  expect(await withHashSlot(() => Promise.resolve("again"))).toBe("again");
});
