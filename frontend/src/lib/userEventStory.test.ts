import { describe, expect, it } from "vitest";

// EVERY STORY CLICKS THROUGH THE KIT (lib/userEventStory.ts, #540). `storybook/test`'s own userEvent waits a timer
// between a click's steps and one after it; on a full run each timer waits behind the other story files' work, and a
// story of a few clicks ran past vitest's 15 s (#537). The kit's userEvent clicks at once — a story file or story kit
// that imports the paced one straight from `storybook/test` (or user-event itself) brings the four timers back, and
// nothing else would say so until a full run on a busy PC.
//
// This reads every source file under src/ and .storybook/ as text and fails naming each such import. Only the kit and
// its own story, which measures the two side by side, import it.

// Vite reads the sources as text — no Node API, so `npm run typecheck` (browser types only) reads this file too.
const sources = import.meta.glob(
  ["../**/*.ts", "../**/*.tsx", "../../.storybook/**/*.ts", "../../.storybook/**/*.tsx", "!../gen/**"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

/** The kit, and its story that clicks with both. */
const ALLOWED = new Set(["./userEventStory.ts", "./userEventStory.stories.tsx"]);

/** `import { …, userEvent, … } from "storybook/test"` — or from user-event itself, its default import too. */
const PACED_IMPORT =
  /import\s+(?:type\s+)?(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*["'](storybook\/test|@testing-library\/user-event)["']/g;

/** A glob key as a path from frontend/. */
function shown(file: string): string {
  if (file.startsWith("../../")) return file.slice("../../".length);
  if (file.startsWith("../")) return `src/${file.slice("../".length)}`;

  return `src/lib/${file.slice("./".length)}`;
}

function pacedImports(): string[] {
  const found: string[] = [];

  for (const [file, text] of Object.entries(sources)) {
    if (ALLOWED.has(file)) continue;

    for (const match of text.matchAll(PACED_IMPORT)) {
      const [, defaultName, named = "", from] = match;
      const takesUserEvent = /\buserEvent\b/.test(named) || (from === "@testing-library/user-event" && defaultName !== undefined);
      if (!takesUserEvent) continue;

      found.push(`${shown(file)}:${text.slice(0, match.index).split("\n").length}`);
    }
  }

  return found.sort();
}

describe("story clicks", () => {
  it("reads the story files and kits", () => {
    const files = Object.keys(sources);
    expect(files).toContain("../../.storybook/pageStory.tsx");
    expect(files.filter((f) => f.endsWith(".stories.tsx")).length).toBeGreaterThan(500);
  });

  it("go through the kit's userEvent — none imports storybook/test's own", () => {
    expect(pacedImports(), "import { userEvent } from lib/userEventStory instead").toEqual([]);
  });
});
