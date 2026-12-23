import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import {
  ACCEPT_META,
  COFFEE,
  RICE,
  arrivedWithACharge,
  askCharge,
  count,
  lineOf,
  loaded,
  openProblemNote,
  saveProblemNote,
} from "./kit";

// TERIMA — a key renders only the line card it is typed in (#421, as Order Create's cards — #135). The page's stories
// are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share
// is ./kit.tsx.
//
// The screen does not change, so nothing ON it shows this: it is read from React's own fibers, as React DevTools (and
// `san audit frontend`'s typing pass) read them. A component that renders gets a new props object or a new hook list on
// its fiber; one React skipped keeps both — so a part whose fiber still holds what it held before the keys did not
// render while they were typed. The line the key is typed in is checked to HAVE rendered, so a probe that stopped seeing
// renders fails instead of passing everything.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Accept/Renders",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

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

  // The names on the way up, for the error when the component is not there.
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

/** The page's parts, each found by a test id inside it and its component's name. */
const PARTS = {
  coffee: [`accept-line-${COFFEE.productId}`, "LineCard"],
  // Inside the line typed in: its expiry calendar, memoised of its own (memoFields.ts) — skipped unless its date changes.
  coffeeExpiry: [`accept-expiry-${COFFEE.productId}`, "ExpiryField"],
  // …and its missing units' note, which holds its own draft while its dialog is open (ProblemNoteInfo). There only while
  // something is short: a part not on the page at the first look is not watched.
  coffeeNote: [`accept-missing-block-${COFFEE.productId}`, "ProblemNoteInfo"],
  rice: [`accept-line-${RICE.productId}`, "LineCard"],
  stats: ["accept-stats", "BoxStatCards"],
  summary: ["accept-restock-id", "AcceptSummary"],
  charge: ["accept-courier", "ChargeSection"],
} as const;

type Part = keyof typeof PARTS;

// A look at the parts' fibers; `rendered()` names those that rendered since.
function look(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const before = new Map<Part, Set<unknown>>();

  for (const part of Object.keys(PARTS) as Part[]) {
    const [testId, name] = PARTS[part];
    const el = canvas.queryByTestId(testId);
    if (el) before.set(part, new Set(marks(componentOf(el, name))));
  }
  const parts = [...before.keys()];

  return {
    rendered(): Part[] {
      return parts.filter((part) => {
        const [testId, name] = PARTS[part];
        const seen = before.get(part)!;
        return marks(componentOf(canvas.getByTestId(testId), name)).some((m) => !seen.has(m));
      });
    },
  };
}

// The page as it settles — the restock, the pictures, where the products sit, the notes: each answer renders the parts
// it feeds. Looked at until nothing renders for 400ms, so what the keys render is the keys' own.
async function quietLook(canvasElement: HTMLElement) {
  for (let i = 0; i < 20; i++) {
    const probe = look(canvasElement);
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (probe.rendered().length === 0) return look(canvasElement);
  }

  throw new Error("the page never went quiet");
}

// A KEY IN A LINE'S COUNT RENDERS THAT LINE — and the box's stat cards, whose figures it moves; never the line's expiry
// calendar, the other line, the restock's summary or the courier's charge. 502 as Tandai Tiba left it, its charge with
// a kept slip: the slip the charge section is handed is made again only when it changes.
export const ACountKeyRendersItsLine: Story = {
  name: "Count renders its line",
  beforeEach: arrivedWithACharge,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const line = await lineOf(canvasElement, COFFEE.productId);
    const received = line.getByTestId(`accept-received-${COFFEE.productId}`);
    await waitFor(() => expect(canvas.getByTestId("accept-restock-id")).toBeVisible(), { timeout: 4000 });

    const probe = await quietLook(canvasElement);
    await userEvent.type(received, "9", { delay: 40 });
    await waitFor(() => expect(line.getByTestId(`accept-missing-${COFFEE.productId}`)).toHaveTextContent("3"));

    await expect(probe.rendered()).toEqual(["coffee", "stats"]);
  },
};

// A KEY IN A LINE'S NOTE RENDERS THE NOTE ALONE — the draft is its dialog's (the-problem-notes-are-info-that-opens-a-dialog),
// so not even its line; Simpan renders the line and its note, and no figure moves, so not the stat cards.
export const ANoteKeyRendersOnlyItsLine: Story = {
  name: "Note renders only its line",
  play: async ({ canvasElement }) => {
    await count(canvasElement, COFFEE.productId, "9");
    await lineOf(canvasElement, COFFEE.productId);
    const dialog = await openProblemNote(canvasElement, "missing", COFFEE.productId);
    const note = dialog.getByTestId(`accept-missing-note-${COFFEE.productId}`);

    const probe = await quietLook(canvasElement);
    await userEvent.type(note, "Kardus", { delay: 40 });
    await waitFor(() => expect(note).toHaveValue("Kardus"));
    await expect(probe.rendered()).toEqual(["coffeeNote"]);

    const saved = await quietLook(canvasElement);
    await saveProblemNote("missing", COFFEE.productId);
    await expect(saved.rendered()).toEqual(["coffee", "coffeeNote"]);
  },
};

// A KEY IN THE CHARGE'S NOTE RENDERS THE CHARGE ALONE — the note moves no landed price, so no line card renders.
export const AChargeNoteKeyRendersNoLine: Story = {
  name: "Charge note renders no line",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const charge = await askCharge(canvasElement);
    const note = charge.getByTestId("accept-courier-note");

    const probe = await quietLook(canvasElement);
    await userEvent.type(note, "COD", { delay: 40 });
    await waitFor(() => expect(note).toHaveValue("COD"));

    await expect(probe.rendered()).toEqual(["charge"]);
  },
};
