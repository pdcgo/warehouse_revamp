import { expect, spyOn, waitFor, within } from "storybook/test";

import { drawn } from "../../lib/drawnStory";
import { userEvent } from "../../lib/userEventStory";

// STORY-ONLY — a list's settled search (SettledSearch, #500), checked the same way on every list. Imported by
// `*.stories.tsx` only.
//
// What a list's search must do since #500 (the-list-searches-settle-in-their-box-warehouse-first): a KEY draws the box
// alone — not the strip, so not the page or a row — and the word, once typing pauses, is ONE read. The screen does not
// change while a word is typed, so nothing ON it shows the first half: it is read from React's own fibers, as React
// DevTools (and `san audit frontend`'s typing pass) read them, as Discover's *Renders* stories do. A component that
// renders gets a new props object or a new hook list on its fiber; one React skipped keeps both. The box is checked to
// HAVE rendered, so a probe that stopped seeing renders fails instead of passing everything.
//
// The reads are the page's own list reads, spied on their clients (as `holdRpc` does): each request whose text is a
// prefix of the word (k, ko, kop) would be a read the pause should have held back.

interface Fiber {
  type: unknown;
  return: Fiber | null;
  alternate: Fiber | null;
  memoizedState: unknown;
  memoizedProps: unknown;
}

// The name React DevTools shows for a fiber's type — a function's, or a forwardRef / memo object's.
function nameOf(type: unknown): string | undefined {
  if (typeof type === "function") return (type as { displayName?: string }).displayName || type.name;
  if (!type || typeof type !== "object") return undefined;

  const t = type as { displayName?: string; render?: { displayName?: string; name: string }; type?: unknown };
  return t.displayName || t.render?.displayName || t.render?.name || nameOf(t.type);
}

// The component a DOM element sits in, by its name — the nearest one above the element's own fiber.
function componentOf(el: Element, name: string): Fiber {
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
  if (!key) throw new Error(`no React fiber on ${el.tagName}`);

  const path: string[] = [];
  for (let f: Fiber | null = (el as unknown as Record<string, Fiber>)[key]!; f; f = f.return) {
    const own = nameOf(f.type);
    if (own === name) return f;
    if (own) path.push(own);
  }

  throw new Error(`no ${name} above the element: ${path.join(" < ")}`);
}

// What both copies of a component's fiber hold now — a render replaces the props or the hook list of one of them.
function marks(f: Fiber): unknown[] {
  return [f.memoizedProps, f.memoizedState, f.alternate?.memoizedProps, f.alternate?.memoizedState];
}

type Part = "strip" | "box";

// A look at the strip's and the box's fibers; `rendered()` names those that rendered since.
function look(canvasElement: HTMLElement, parts: Record<Part, [testId: string, name: string]>) {
  const canvas = within(canvasElement);
  const before = new Map<Part, Set<unknown>>();
  for (const part of Object.keys(parts) as Part[]) {
    const [testId, name] = parts[part];
    before.set(part, new Set(marks(componentOf(canvas.getByTestId(testId), name))));
  }

  return {
    rendered(): Part[] {
      return [...before.keys()].filter((part) => {
        const [testId, name] = parts[part];
        return marks(componentOf(canvas.getByTestId(testId), name)).some((m) => !before.get(part)!.has(m));
      });
    },
  };
}

// The page as it settles — its reads answering, names landing: each answer renders what it feeds. Looked at until
// nothing renders for 400 ms, so what the keys render is the keys' own.
async function quietLook(canvasElement: HTMLElement, parts: Record<Part, [string, string]>) {
  for (let i = 0; i < 20; i++) {
    const probe = look(canvasElement, parts);
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (probe.rendered().length === 0) return look(canvasElement, parts);
  }

  throw new Error("the page never went quiet");
}

// Every string a request carries (its search, an id's text, …), as the speed audit's probe reads them.
function strings(v: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 6 || v === null || v === undefined) return out;
  if (typeof v === "string") {
    out.push(v);
  } else if (Array.isArray(v)) {
    for (const x of v) strings(x, out, depth + 1);
  } else if (typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (k !== "$typeName") strings(x, out, depth + 1);
  }
  return out;
}

type AnyMethod = (...args: never[]) => unknown;

/**
 * A read the list asks with its search — a client and its method: `[orderClient, "orderList"]`; with a count when the
 * list asks that method more than once a word (`[orderDraftClient, "orderDraftList", 2]`: the drafts and the oldest
 * draft's card, each narrowed by the word).
 */
export type SearchRead = readonly [client: object, method: string, times?: number];

/**
 * The searches the list asked through its spied reads: `<method>(<text>)` for each request carrying a prefix of `word` —
 * the longest, so `kopi` reads as kopi, never as its k.
 */
function asked(spies: { method: string; calls: () => unknown[][] }[], word: string): string[] {
  const whole = word.toLowerCase();

  return spies.flatMap(({ method, calls }) =>
    calls().flatMap((call) => {
      const hit = strings(call[0])
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s !== "" && whole.startsWith(s))
        .sort((a, b) => b.length - a.length)[0];

      return hit === undefined ? [] : [`${method}(${hit})`];
    }),
  );
}

export interface SettledSearchCheck {
  /** The box's test id — the list's search. */
  search: string;
  /** The strip's test id (its FilterBar): drawn again whenever the page is. */
  strip: string;
  /**
   * The component the strip's test id sits in — `FilterBar` unless named: a page that draws its search with no strip
   * (Liability's desktop row) names a part of its own that every page draw draws again.
   */
  stripName?: string;
  /** A word the list's rows answer — typed key by key, in one burst. */
  word: string;
  /** The reads the list asks with its search — each asks the whole word once (or its count), never a prefix of it. */
  reads: SearchRead[];
}

/**
 * A WORD TYPED IN A LIST'S SEARCH IS ONE READ, AND ITS KEYS DRAW THE BOX ALONE (#500). The word typed KEY BY KEY in one
 * burst (`delay: null` — no pause between the keys, so it cannot settle half-way), the box and the strip read AT ONCE
 * after the last key, before the pause runs out; then the word, settled: each of the list's reads asked the whole word,
 * once — never a prefix.
 */
export async function aWordIsOneRead(
  canvasElement: HTMLElement,
  { search, strip, stripName = "FilterBar", word, reads }: SettledSearchCheck,
) {
  const box = await drawn(canvasElement, search);
  await drawn(canvasElement, strip);
  await userEvent.click(box);

  const probe = await quietLook(canvasElement, { strip: [strip, stripName], box: [search, "FilterSearch"] });
  // One spy a method, however many times a word asks it.
  const methods = new Map<string, object>(reads.map(([client, method]) => [method, client]));
  const spies = [...methods].map(([method, client]) => {
    const spy = spyOn(client as Record<string, AnyMethod>, method);
    return { method, spy, calls: () => spy.mock.calls as unknown[][] };
  });
  try {
    await userEvent.type(box, word, { delay: null });
    const rendered = probe.rendered();

    await expect(box).toHaveValue(word);
    // The box, and nothing around it: a page drawn again draws its strip with it.
    await expect(rendered).toEqual(["box"]);

    // The settled word, read by every read; then past one more pause, where a late prefix or a second ask would land.
    const whole = reads
      .flatMap(([, method, times = 1]) => Array.from({ length: times }, () => `${method}(${word.toLowerCase()})`))
      .sort();
    await waitFor(() => expect(asked(spies, word)).toEqual(expect.arrayContaining(whole)), { timeout: 4000 });
    await new Promise((resolve) => setTimeout(resolve, 500));
    // Each read asked the whole word, once (or its count) — no k, ko or kop before it, and no second ask after.
    await expect(asked(spies, word).sort()).toEqual(whole);
  } finally {
    for (const { spy } of spies) spy.mockRestore();
  }
}
