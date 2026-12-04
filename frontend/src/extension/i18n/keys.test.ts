import { describe, expect, it } from "vitest";

import en from "./en.json";
import id from "./id.json";

// EVERY EXTENSION LABEL IS TEXT, NEVER ITS KEY — src/i18n/keys.test.ts's rule for the extension's own catalogues.
//
// That test reads `t("a.b")` and checks the app's en/id.json; the extension's keys carry the `swx:` namespace, which
// its pattern does not match, so they are checked HERE: every literal `t("swx:a.b")` / `i18n.t("swx:a.b")` in
// src/extension (stories included — a play reads its copy through `i18n.t`) must be in BOTH ./en.json and ./id.json,
// and the two files must hold the same keys.

const sources = import.meta.glob(["../**/*.ts", "../**/*.tsx", "!../**/*.test.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

type Catalog = Record<string, unknown>;

function leaves(catalog: Catalog, prefix = ""): string[] {
  return Object.entries(catalog).flatMap(([k, v]) =>
    typeof v === "object" && v !== null ? leaves(v as Catalog, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

function literalKeys(): { file: string; key: string }[] {
  const call = /\bt\(\s*["']swx:([A-Za-z0-9_.-]+)["']/g;

  return Object.entries(sources).flatMap(([file, text]) =>
    [...text.matchAll(call)].map((m) => ({ file: file.replace(/^\.\.\//, ""), key: m[1] })),
  );
}

describe("every swx: key is in both extension catalogues", () => {
  const keys = literalKeys();

  it("finds the extension's keys (the scan itself works)", () => {
    expect(keys.length).toBeGreaterThan(20);
    expect(keys.some((k) => k.key === "panel.send.button")).toBe(true);
  });

  for (const [locale, catalog] of [
    ["en", en],
    ["id", id],
  ] as const) {
    it(`${locale}.json has every key the source asks for`, () => {
      const have = new Set(leaves(catalog as Catalog));
      const missing = keys.filter((k) => !have.has(k.key)).map((k) => `${k.file}: swx:${k.key}`);

      expect(missing).toEqual([]);
    });
  }

  it("en.json and id.json hold the same keys", () => {
    expect(leaves(id as Catalog).sort()).toEqual(leaves(en as Catalog).sort());
  });
});
