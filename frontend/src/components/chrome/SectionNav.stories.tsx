import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { FileText, History, Package, Tag } from "lucide-react";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { SectionNav, description } from "./SectionNav";
import type { NavSection } from "./SectionNav";

type Key = "info" | "price" | "batch" | "history";

const SECTIONS: NavSection<Key>[] = [
  { key: "info", label: "Info", icon: FileText },
  { key: "price", label: "Price", icon: Tag },
  { key: "batch", label: "Batch", icon: Package },
  { key: "history", label: "Stock history", icon: History },
];

// The nav with real state — a click lights the item, as the page's scroll spy would.
function Harness({ compact = false }: { compact?: boolean }) {
  const [active, setActive] = useState<Key>("info");

  return (
    <SectionNav compact={compact} sections={SECTIONS} ariaLabel="Product sections" active={active} onSelect={setActive} />
  );
}

const meta = {
  title: "Components/Chrome/SectionNav",
  component: Harness,
  parameters: { docs: { description: { component: description } } },
} satisfies Meta<typeof Harness>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Column: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("navigation", { name: "Product sections" })).toBeInTheDocument();
    await expect(canvas.getByTestId("section-nav-info")).toHaveAttribute("aria-current", "location");

    await userEvent.click(canvas.getByTestId("section-nav-batch"));
    await expect(canvas.getByTestId("section-nav-batch")).toHaveAttribute("aria-current", "location");
    await expect(canvas.getByTestId("section-nav-info")).not.toHaveAttribute("aria-current");
  },
};

// The lit item is marked by a line on its LEFT edge only — never a box round it
// (a-lit-section-nav-item-is-a-left-line-only). An unlit item keeps the edge, clear.
const CLEAR = "rgba(0, 0, 0, 0)";

export const TheLitItemIsALeftLineOnly: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const lit = getComputedStyle(canvas.getByTestId("section-nav-info"));

    await expect(lit.borderLeftWidth).toBe("2px");
    await expect(lit.borderLeftColor).not.toBe(CLEAR);
    await expect([lit.borderTopColor, lit.borderRightColor, lit.borderBottomColor]).toEqual([CLEAR, CLEAR, CLEAR]);
    await expect(getComputedStyle(canvas.getByTestId("section-nav-price")).borderLeftColor).toBe(CLEAR);
  },
};

// A phone: a strip of chips, the lit one solid.
export const Chips: Story = {
  args: { compact: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("section-nav-strip")).toBeInTheDocument();
    await userEvent.click(canvas.getByTestId("section-nav-history"));
    await expect(canvas.getByTestId("section-nav-history")).toHaveAttribute("aria-current", "location");
  },
};

// ── `select` — the items SWITCH the page's one view (the team page: the-team-page-tabs-are-a-left-nav) ──────────────

type View = "all" | "mine" | "team";

const VIEWS: NavSection<View>[] = [
  { key: "all", label: "All", icon: FileText },
  { key: "mine", label: "My payments", icon: Tag },
  { key: "team", label: "Team payments", icon: Package, count: 2 },
];

function Tabs({ compact = false, wrap = false }: { compact?: boolean; wrap?: boolean }) {
  const [active, setActive] = useState<View>("all");

  return (
    <SectionNav
      select
      compact={compact}
      wrap={wrap}
      sections={VIEWS}
      ariaLabel="Ledger and payments"
      active={active}
      onSelect={setActive}
      testIdOf={(key) => `view-${key}`}
    />
  );
}

// A column of TABS, not places: `tablist` / `tab` / `aria-selected` (never `aria-current`), each tab's id its test id,
// only the chosen one in the Tab order; ↓ ↑ choose and focus the next and previous (wrapping), Home and End the ends.
// A count sits at its item's end.
export const SelectColumn: Story = {
  render: () => <Tabs />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = canvas.getByRole("tablist");

    await expect(canvas.getByRole("navigation", { name: "Ledger and payments" })).toContainElement(list);
    await expect(list).toHaveAttribute("aria-orientation", "vertical");
    await expect(canvas.getAllByRole("tab").map((tab) => tab.id)).toEqual(["view-all", "view-mine", "view-team"]);
    await expect(canvas.getByTestId("view-all")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("view-all")).not.toHaveAttribute("aria-current");
    await expect(canvas.getByTestId("view-mine")).toHaveAttribute("aria-selected", "false");
    await expect(canvas.getByTestId("view-mine")).toHaveAttribute("tabindex", "-1");

    await userEvent.click(canvas.getByTestId("view-mine"));
    await expect(canvas.getByTestId("view-mine")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("view-mine")).toHaveAttribute("tabindex", "0");
    await expect(getComputedStyle(canvas.getByTestId("view-mine")).borderLeftColor).not.toBe(CLEAR);

    await userEvent.keyboard("{ArrowDown}");
    await expect(canvas.getByTestId("view-team")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("view-team")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect(canvas.getByTestId("view-all")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowUp}");
    await expect(canvas.getByTestId("view-team")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Home}");
    await expect(canvas.getByTestId("view-all")).toHaveFocus();
    await userEvent.keyboard("{End}");
    await expect(canvas.getByTestId("view-team")).toHaveAttribute("aria-selected", "true");

    // The count: on its item, at its end; none on an item without one.
    const count = canvas.getByTestId("view-team-count");
    await expect(count).toHaveTextContent("2");
    await expect(canvas.getByTestId("view-team")).toContainElement(count);
    await expect(canvas.queryByTestId("view-mine-count")).toBeNull();
  },
};

// A PHONE'S TABS (`wrap`, the-phones-warehouse-restock-is-in-tabs) — the chips take as many rows as they need, every one in
// sight and 36px tall; nothing scrolls sideways.
export const SelectChipsWrapped: Story = {
  render: () => (
    <Box w="16rem" data-testid="narrow">
      <Tabs compact wrap />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tabs = canvas.getAllByRole("tab");
    const list = canvas.getByRole("tablist");
    const edge = canvas.getByTestId("narrow").getBoundingClientRect().right;

    for (const tab of tabs) {
      await expect(tab.getBoundingClientRect().right).toBeLessThanOrEqual(edge + 0.5);
      await expect(tab.offsetHeight).toBe(36);
    }
    await expect(tabs[2]!.getBoundingClientRect().top).toBeGreaterThanOrEqual(tabs[0]!.getBoundingClientRect().bottom);
    await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);

    await userEvent.click(tabs[0]!);
    await userEvent.keyboard("{ArrowRight}");
    await expect(tabs[1]).toHaveAttribute("aria-selected", "true");
  },
};

// The same tabs as a phone's chips: a horizontal tablist, ← → between them.
export const SelectChips: Story = {
  render: () => <Tabs compact />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("tablist")).toHaveAttribute("aria-orientation", "horizontal");
    await userEvent.click(canvas.getByTestId("view-mine"));
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByTestId("view-team")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    await expect(canvas.getByTestId("view-all")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("view-team-count")).toHaveTextContent("2");

    // On the lit chip — solid in the main tone — the count is a light pill, never the chip's own colour (a bare number).
    await userEvent.click(canvas.getByTestId("view-team"));
    const chip = getComputedStyle(canvas.getByTestId("view-team")).backgroundColor;
    await waitFor(() => expect(getComputedStyle(canvas.getByTestId("view-team-count")).backgroundColor).not.toBe(chip));
  },
};
