import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { INPUT } from "./formClasses";

// jsdom does not compute Tailwind sizes, so this guards the class names: any text-size class
// on a field other than the 16px body-lg token would make iOS zoom the page on focus.
const SMALL = /text-(body-md|body-sm|label-\w+|title-sm|xs|sm|\[)/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe("form field text size", () => {
  it("shared INPUT uses the 16px body token", () => {
    expect(INPUT).not.toMatch(SMALL);
    expect(INPUT).toContain("text-body-lg");
  });

  it("no input, select or textarea element in the app sets a smaller size", () => {
    const offenders: string[] = [];
    for (const file of sources(join(import.meta.dirname, ".."))) {
      const source = readFileSync(file, "utf8");
      for (const tag of source.matchAll(/<(input|select|textarea)\b(?:=>|[^>])*>/g)) {
        if (SMALL.test(tag[0])) offenders.push(`${file}: ${tag[0].slice(0, 60)}`);
      }
      // Class constants named INPUT in a feature file would repeat the shared one.
      if (
        /const INPUT\b[^;]*;/s.test(source) &&
        SMALL.test(source.match(/const INPUT\b[^;]*;/s)![0])
      ) {
        offenders.push(`${file}: INPUT constant`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
