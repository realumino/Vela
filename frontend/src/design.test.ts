/**
 * WHAT: the mechanical half of the frontend design contract
 * (docs/dev/frontend.md).
 *
 * WHY: a written rule drifts. This test fails when a component hardcodes a
 * color or uses an undefined token without a fallback.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL(".", import.meta.url));
const TOKENS = join(SRC, "index.css");
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(/;

/** WHAT: every source file under the SPA's src tree. */
function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|css)$/.test(entry.name) ? [path] : [];
  });
}

describe("design tokens", () => {
  it("keeps color literals in index.css", () => {
    const offenders = sourceFiles(SRC)
      .filter((path) => path !== TOKENS && !path.endsWith(".test.ts"))
      .filter((path) => COLOR_LITERAL.test(readFileSync(path, "utf8")))
      .map((path) => relative(SRC, path));
    expect(offenders).toEqual([]);
  });

  it("defines every token used without a fallback", () => {
    const css = readFileSync(TOKENS, "utf8");
    const defined = new Set(
      [...css.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((match) => match[1]),
    );
    const missing = [...css.matchAll(/var\((--[a-z0-9-]+)(\s*,)?/gi)]
      .filter((match) => !match[2] && !defined.has(match[1]))
      .map((match) => match[1]);
    expect([...new Set(missing)]).toEqual([]);
  });
});
