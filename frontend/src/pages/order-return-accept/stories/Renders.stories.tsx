import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { layerHears } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";
import { ACCEPT_META, askCharge, broken, KAOS, lineOf, loaded, PUTIH } from "./kit";

// TERIMA RETUR — a key renders only the line card it is typed in (#431, as Terima's — #421 — and Order Create's cards —
// #135). The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.
//
// The screen does not change, so nothing ON it shows this: it is read from React's own fibers, as React DevTools (and
// `san audit frontend`'s typing pass) read them. A component that renders gets a new props object or a new hook list on
// its fiber; one React skipped keeps both — so a part whose fiber still holds what it held before the keys did not
// render while they were typed. The part the key is typed in is checked to HAVE rendered, so a probe that stopped
// seeing renders fails instead of passing everything.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Accept/Renders",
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

/** The page's parts, each found by a test id inside it and its component's name. The confirm's figures are not one: the
 * closed dialog draws no content, so no key renders them. */
const PARTS = {
  kaos: [`accept-line-${KAOS}`, "LineCard"],
  // The line's one note, which holds its own draft while its dialog is open (ProblemNoteInfo). There only while something
  // is broken or missing: a part not on the page at the first look is not watched.
  kaosNote: [`accept-problem-block-${KAOS}`, "ProblemNoteInfo"],
  putih: [`accept-line-${PUTIH}`, "LineCard"],
  summary: ["return-accept-stat-received-value", "ReturnSummary"],
  info: ["return-accept-info", "ReturnAcceptInfo"],
  courier: ["accept-courier", "ChargeSection"],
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

// The page as it settles — the order, the pictures, the team names, the racks: each answer renders the parts it feeds.
// Looked at until nothing renders for 400ms, so what the keys render is the keys' own.
async function quietLook(canvasElement: HTMLElement) {
  for (let i = 0; i < 20; i++) {
    const probe = look(canvasElement);
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (probe.rendered().length === 0) return look(canvasElement);
  }

  throw new Error("the page never went quiet");
}

// A KEY IN A LINE'S COUNT RENDERS THAT LINE — and the summary on top, whose figures it moves; never the other lines, the
// return's info or the courier's charge.
export const ABrokenKeyRendersItsLine: Story = {
  name: "Broken renders its line",
  play: async ({ canvasElement }) => {
    const line = await lineOf(canvasElement, KAOS);
    const field = line.getByTestId(`accept-broken-${KAOS}`);

    const probe = await quietLook(canvasElement);
    await userEvent.type(field, "1", { delay: 40 });
    await waitFor(() => expect(line.getByTestId(`accept-broken-count-${KAOS}`)).toHaveTextContent("1"));

    await expect(probe.rendered()).toEqual(["kaos", "summary"]);
  },
};

// A KEY IN A LINE'S NOTE RENDERS THE NOTE ALONE — the draft is its dialog's; Simpan renders the line, and no figure moves,
// so not even the summary.
export const ANoteKeyRendersOnlyItsLine: Story = {
  name: "Note renders only its line",
  play: async ({ canvasElement }) => {
    const line = await lineOf(canvasElement, KAOS);
    await broken(canvasElement, KAOS, "1");
    await userEvent.click(await line.findByTestId(`accept-problem-block-${KAOS}-edit`));
    await layerHears(await screen.findByTestId(`accept-problem-block-${KAOS}-dialog`));
    const note = screen.getByTestId(`accept-problem-note-${KAOS}`);

    const probe = await quietLook(canvasElement);
    await userEvent.type(note, "Sobek", { delay: 40 });
    await waitFor(() => expect(note).toHaveValue("Sobek"));
    await expect(probe.rendered()).toEqual(["kaosNote"]);

    const saved = await quietLook(canvasElement);
    await userEvent.click(screen.getByTestId(`accept-problem-block-${KAOS}-save`));
    await waitFor(() => expect(line.getByTestId(`accept-problem-block-${KAOS}`)).toHaveTextContent("Sobek"));
    await expect(saved.rendered()).toEqual(["kaos", "kaosNote"]);
  },
};

// A KEY IN THE COURIER'S CHARGE RENDERS THE CHARGE ALONE — neither its amount nor its note moves a line's figure.
export const ACourierKeyRendersNoLine: Story = {
  name: "Courier charge renders no line",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const charge = await askCharge(canvasElement);
    const note = charge.getByTestId("accept-courier-note");

    const probe = await quietLook(canvasElement);
    await userEvent.type(charge.getByTestId("accept-courier-charge"), "5", { delay: 40 });
    await userEvent.type(note, "COD", { delay: 40 });
    await waitFor(() => expect(note).toHaveValue("COD"));

    await expect(probe.rendered()).toEqual(["courier"]);
  },
};
