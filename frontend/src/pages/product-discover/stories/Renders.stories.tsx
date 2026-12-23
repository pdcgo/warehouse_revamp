import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { productDiscoverCalls } from "../../../../.storybook/productListScenario";
import { userEvent } from "../../../lib/userEventStory";
import { AtDiscover, DISCOVER_PRODUCTS_META, KOPI, cards, loaded } from "./kit";

// DISCOVER PRODUCTS — a key in the search draws the box alone (#483): the box holds what is typed and hands the page the
// word once typing pauses (components/DiscoverSearch.tsx), so no card, filter, chip or pager is drawn again while a word
// is typed — and the word is ONE read, with the address taking it whole. The page's stories are grouped by the part of
// the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.
//
// The screen does not change, so nothing ON it shows this: it is read from React's own fibers, as React DevTools (and
// `san audit frontend`'s typing pass) read them — as Terima's and the order form's Renders stories read theirs. A
// component that renders gets a new props object or a new hook list on its fiber; one React skipped keeps both — so a
// part whose fiber still holds what it held before the keys did not render while they were typed. The box itself is
// checked to HAVE rendered, so a probe that stopped seeing renders fails instead of passing everything.

const meta = {
  title: "Pages/Selling/Products/Discover Product/List/Renders",
  ...DISCOVER_PRODUCTS_META,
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

/**
 * The page's parts, each found by a test id inside it and its component's name. A part not on the screen at the first
 * look is not watched: the panel is a desktop's, the strip (search + Filter button) a phone's.
 */
const PARTS = {
  page: ["discover-page", "DiscoverProductsPage"],
  card: [`product-card-${KOPI.id}`, "DiscoverCard"],
  panel: ["discover-filter-panel", "FilterPanel"],
  groups: ["discover-filter-hide-mine", "DiscoverFilterGroups"],
  chips: ["discover-division", "FilterChips"],
  pager: ["discover-pager", "GrowingPager"],
  strip: ["discover-filter", "FilterBar"],
  box: ["discover-search", "FilterSearch"],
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
    parts,
    rendered(): Part[] {
      return parts.filter((part) => {
        const [testId, name] = PARTS[part];
        const seen = before.get(part)!;
        return marks(componentOf(canvas.getByTestId(testId), name)).some((m) => !seen.has(m));
      });
    },
  };
}

// The page as it settles — the grid, the cards' stock, the owners' names: each answer renders the parts it feeds.
// Looked at until nothing renders for 400ms, so what the keys render is the keys' own.
async function quietLook(canvasElement: HTMLElement) {
  for (let i = 0; i < 20; i++) {
    const probe = look(canvasElement);
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (probe.rendered().length === 0) return look(canvasElement);
  }

  throw new Error("the page never went quiet");
}

// "kopi" typed KEY BY KEY in one burst (`delay: null` — no pause between the keys, so the word cannot settle half-way),
// and the parts read AT ONCE after the last key, before the pause runs out: what the four keys drew. Then the word,
// settled: the address takes it whole, the grid answers it, and it was one read.
async function typeAWord(canvasElement: HTMLElement, drawnByTheKeys: Part[]) {
  const canvas = await loaded(canvasElement);
  const search = canvas.getByTestId("discover-search");
  const location = canvas.getByTestId("location-search");
  await userEvent.click(search);

  const probe = await quietLook(canvasElement);
  const asked = productDiscoverCalls.length;

  await userEvent.type(search, "kopi", { delay: null });
  const rendered = probe.rendered();

  await expect(search).toHaveValue("kopi");
  // Every part was there to watch — a part that went missing would pass for one that did not render.
  await expect(probe.parts).toEqual(expect.arrayContaining([...drawnByTheKeys, "page", "card", "chips", "pager"]));
  await expect(rendered).toEqual(drawnByTheKeys);

  await waitFor(() => expect(location).toHaveTextContent("q=kopi"), { timeout: 4000 });
  // The search's own answer — every card a kopi, Kopi Arabika among them.
  await waitFor(
    () => {
      const shown: string[] = cards(canvas).map((card: HTMLElement) => card.textContent ?? "");
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.filter((text) => !/kopi/i.test(text))).toEqual([]);
    },
    { timeout: 4000 },
  );
  await expect(canvas.getByTestId(`discover-card-${KOPI.productCode}`)).toBeInTheDocument();
  await expect(productDiscoverCalls.slice(asked).map((call) => call.q)).toEqual(["kopi"]);
}

// A DESKTOP: the box over the grid, the filters in the panel beside it. The keys draw the box alone — not the page, not a
// card, not the panel or its groups, not the division chips or the pager.
export const AKeyDrawsTheBoxAlone: Story = {
  name: "A key draws the box alone",
  parameters: { dataRouter: true },
  render: () => <AtDiscover />,
  play: async ({ canvasElement }) => {
    await typeAWord(canvasElement, ["box"]);
  },
};

// A PHONE: the box in the strip with the Filter button, the groups in its sheet. The keys draw the box alone — the strip
// finds its search by type, and the box holds its own word (SettledSearch, #500), so not even the strip is drawn again.
export const OnAPhoneAKeyDrawsTheBoxAlone: Story = {
  name: "On a phone, a key draws the box alone",
  globals: { viewport: { value: "mobile2" } },
  parameters: { dataRouter: true },
  render: () => <AtDiscover />,
  play: async ({ canvasElement }) => {
    await typeAWord(canvasElement, ["box"]);
  },
};
