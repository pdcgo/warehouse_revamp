import { useState } from "react";
import type { ReactNode } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Button, Icon, Input, Stack, Text } from "@chakra-ui/react";
import { Plus, Warehouse } from "lucide-react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { ALL_DATES, DateRangePicker, isAllDates } from "../datetime/DateRangePicker";
import type { DateRange } from "../datetime/DateRangePicker";
import { TeamSelect } from "../teams/TeamSelect";
import { MARKETPLACES } from "../pickers/MarketplaceSelect";
import { marketplaceLabel } from "../badges/MarketplaceBadge";
import { BrandLogo } from "../badges/BrandLogo";
import { FilterChips } from "./FilterChips";
import { FilterGroup } from "./FilterPanel";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { fillIn } from "../inputs/fillInStory";
import { FilterBar, FilterField, FilterMore, FilterSearch, SettledSearch, description } from "./FilterBar";

// The bar as a list page actually uses it: the caller owns the filter state, the bar owns where the
// controls sit. Every story drives this, because a filter strip with pinned values cannot be typed
// into — and "does Clear appear once you type" is most of what there is to review here.
function ListFilters({
  width,
  actions,
  initialQuery = "",
  withMore = false,
  initialMore = 0n,
}: {
  width?: string;
  actions?: ReactNode;
  initialQuery?: string;
  withMore?: boolean;
  initialMore?: bigint;
}) {
  const [q, setQ] = useState(initialQuery);
  const [teamId, setTeamId] = useState(0n);
  const [range, setRange] = useState<DateRange>(ALL_DATES);
  const [moreTeam, setMoreTeam] = useState(initialMore);

  // What "filtering" means is the PAGE's answer, not the bar's: only the page knows which of its
  // controls are at rest. The bar just renders Clear when told the list is narrowed.
  const active = q.trim() !== "" || teamId > 0n || !isAllDates(range) || moreTeam > 0n;

  return (
    <Box w={width ?? "full"}>
      <FilterBar
        active={active}
        actions={actions}
        onClear={() => {
          setQ("");
          setTeamId(0n);
          setRange(ALL_DATES);
          setMoreTeam(0n);
        }}
        moreCount={moreTeam > 0n ? 1 : 0}
        more={
          withMore ? (
            <FilterField testId="bar-more-team" icon={Warehouse}>
              <TeamSelect value={moreTeam > 0n ? moreTeam : undefined} onChange={setMoreTeam} placeholder="Any warehouse" />
            </FilterField>
          ) : undefined
        }
      >
        <FilterSearch value={q} onChange={setQ} placeholder="Search orders" testId="bar-search" />

        {/* A picker goes in a FilterField, never bare: the field is what gives every dropdown on
            every list the same width, and what stops it shrinking when the row runs out of room. */}
        <FilterField testId="bar-team">
          <TeamSelect
            value={teamId > 0n ? teamId : undefined}
            onChange={setTeamId}
            placeholder="All teams"
          />
        </FilterField>

        {/* The date range goes LAST — it is the widest control and the one most often left alone. */}
        <DateRangePicker value={range} onChange={setRange} testId="bar-date" />
      </FilterBar>
    </Box>
  );
}

const meta = {
  title: "Components/Chrome/FilterBar",
  component: FilterBar,
  parameters: {
    docs: { description: { component: description } },
  },
  // Every story renders `ListFilters` (the bar plus the state a page would hold), so nothing reads
  // these — they exist because `children` is required and the meta has to satisfy the props.
  args: { children: null },
} satisfies Meta<typeof FilterBar>;

export default meta;
type Story = StoryObj<typeof meta>;

// At rest: search, one picker, the date range. No Clear — nothing is being narrowed yet.
export const Default: Story = {
  render: () => <ListFilters />,
};

// The same bar with a filter applied. The only difference is the Clear button, and that is the point:
// the strip does not change shape when somebody starts filtering.
export const Filtering: Story = {
  render: () => <ListFilters initialQuery="INV-2201" />,
};

// A list page's own action ("New Order") lives on the RIGHT of the same strip, not on a row of its
// own — the filters and the one thing you came to create belong on one line.
export const WithPageAction: Story = {
  render: () => (
    <ListFilters
      width="56rem"
      actions={
        <Button size="xs" colorPalette="brand" data-testid="bar-action">
          <Icon as={Plus} boxSize="4" />
          New Order
        </Button>
      }
    />
  ),
};

// Narrow enough that the row cannot hold every control — a phone at the shelf, or a browser beside a
// spreadsheet. The controls wrap at full size rather than compressing into unreadable stubs.
export const Narrow: Story = {
  render: () => <ListFilters width="26rem" />,
};

// ── The layout rules, as tests ──────────────────────────────────────────────────────────────────

// One rem in pixels. The widths here are theme tokens (`13rem`, `sm`), measured against the root font
// — so a test written in raw pixels would be pinning a number that has nothing to do with the rule it
// claims to check, and would break the day the type scale is retuned (as it already was once).
function rem(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize);
}

// RULE 3: CLEAR EXISTS ONLY WHILE FILTERING. A Clear button sitting over an unfiltered list is a
// control that does nothing, and worse, it reads as "something is being hidden from you". It appears
// when the page says the list is narrowed and leaves the moment it isn't.
export const ClearAppearsOnlyWhileFiltering: Story = {
  render: () => <ListFilters />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = canvas.getByTestId("filter-bar");

    await expect(canvas.queryByTestId("filter-bar-clear")).not.toBeInTheDocument();
    await expect(bar).not.toHaveAttribute("data-filtering");

    // A controlled input at machine speed drops characters — type like a person.
    await userEvent.type(canvas.getByTestId("bar-search"), "INV-22", { delay: 40 });

    const clear = await canvas.findByTestId("filter-bar-clear");
    await expect(clear).toBeVisible();
    await expect(bar).toHaveAttribute("data-filtering", "true");
    // Red and bold (owner, `clear-filters-is-red-and-bold`) — the error tone's text, Lato's one strong weight.
    await expect(getComputedStyle(clear).fontWeight).toBe("700");
    await expect(getComputedStyle(clear).color).toBe("rgb(185, 28, 28)");

    await userEvent.click(clear);

    await expect(canvas.getByTestId("bar-search")).toHaveValue("");
    await expect(canvas.queryByTestId("filter-bar-clear")).not.toBeInTheDocument();
    await expect(bar).not.toHaveAttribute("data-filtering");
  },
};

// RULE 1: ORDER IS READING ORDER, AND ACTIONS ARE ALWAYS LAST. The Spacer lives inside the component
// precisely so a caller cannot write "New Order" between two filters — pass it as `actions` and it
// ends up on the right whatever else the bar is holding.
export const PageActionsStayOnTheRight: Story = {
  render: () => (
    <ListFilters
      width="56rem"
      actions={
        <Button size="xs" colorPalette="brand" data-testid="bar-action">
          New Order
        </Button>
      }
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const bar = canvas.getByTestId("filter-bar").getBoundingClientRect();
    const lastFilter = canvas.getByTestId("bar-date").getBoundingClientRect();
    const action = canvas.getByTestId("bar-action").getBoundingClientRect();

    // Right of every filter…
    await expect(action.left).toBeGreaterThan(lastFilter.right);
    // …and hard against the end of the strip, rather than trailing the last filter.
    await expect(bar.right - action.right).toBeLessThan(2);
  },
};

// RULE 2: CONTROLS WRAP, THEY DO NOT SQUEEZE. This is the rule a hand-rolled strip loses first — a
// flex row with no wrap turns a 13rem team picker into a 60px sliver showing three letters of a
// placeholder. At any width, a picker is either full size or on the next line.
export const ControlsWrapInsteadOfSqueezing: Story = {
  render: () => <ListFilters width="26rem" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const search = canvas.getByTestId("bar-search").getBoundingClientRect();
    const team = canvas.getByTestId("bar-team").getBoundingClientRect();

    // Still its full 13rem in a container too narrow to hold the row. Measured in rem, not pixels, so
    // the assertion holds whatever the root font is.
    await expect(team.width).toBeGreaterThanOrEqual(13 * rem() - 1);
    // Which it can only be by having moved to a second line.
    await expect(team.top).toBeGreaterThanOrEqual(search.bottom);
  },
};

// The search is the ONE control allowed to flex — it reads fine at any width, so it takes the slack
// instead of leaving a ragged gap. It stops growing at `sm` so a wide screen gets a search box rather
// than a search field the width of the page.
export const SearchTakesTheSlackUpToSm: Story = {
  render: () => <ListFilters width="72rem" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Grown past its 14rem basis, and capped at `sm` (24rem) well short of the 72rem container.
    const search = canvas.getByTestId("bar-search").getBoundingClientRect();
    await expect(search.width).toBeGreaterThan(14 * rem());
    await expect(search.width).toBeLessThanOrEqual(24 * rem() + 1);
  },
};

// THE SEARCH SAYS IT SEARCHES, AND CLEARS (every-filter-clears-from-its-own-x) — a search icon at its start, and once
// something is typed an × at its end that empties it and leaves the cursor in the box for the next word.
export const SearchHasAnIconAndClears: Story = {
  render: () => <ListFilters />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = canvas.getByTestId("bar-search");

    await expect(search.parentElement?.querySelector("svg.lucide-search")).not.toBeNull();
    await expect(canvas.queryByTestId("bar-search-clear")).not.toBeInTheDocument();

    await userEvent.type(search, "INV-22", { delay: 40 });
    const clear = await canvas.findByTestId("bar-search-clear");
    await expect(clear).toHaveAccessibleName("Clear search");

    await userEvent.click(clear);
    await expect(search).toHaveValue("");
    await expect(search).toHaveFocus();
    await expect(canvas.queryByTestId("bar-search-clear")).not.toBeInTheDocument();
    // The search was the only filter, so the strip is at rest again.
    await expect(canvas.queryByTestId("filter-bar-clear")).not.toBeInTheDocument();
  },
};

/**
 * MANY FILTERS KEEP ONE ROW (owner, on the restock list: *"deretan filter … terlalu panjang sampai overflow ke bawah"*) —
 * the filters used now and then wait behind More Filters, counted, and open in a column under it. Clear empties them too.
 */
export const MoreFiltersWaitBehindAButton: Story = {
  render: () => <ListFilters withMore initialMore={2n} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("bar-more-team")).toBeNull();
    await expect(canvas.getByTestId("filter-bar-more-count")).toHaveTextContent("1");

    await userEvent.click(canvas.getByTestId("filter-bar-more"));
    await waitFor(() => expect(screen.getByTestId("bar-more-team")).toBeVisible());
    // Its icon says what it filters, at the start of the control, and the text starts after it.
    await expect(screen.getByTestId("bar-more-team-icon")).toBeVisible();
    await expect(getComputedStyle(screen.getByTestId("bar-more-team").querySelector("input")!).paddingLeft).toBe("32px");

    await userEvent.click(canvas.getByTestId("filter-bar-clear"));
    await waitFor(() => expect(canvas.queryByTestId("filter-bar-more-count")).toBeNull());
  },
};

// A strip with two folding pickers, at a fixed width — nothing narrows the list, so Clear's room is kept, hidden.
function FoldFilters({ width }: { width: string }) {
  const [q, setQ] = useState("");
  return (
    <Box w={width}>
      <FilterBar
        active={q !== ""}
        onClear={() => setQ("")}
        fold={["a", "b"].map((id) => ({
          active: false,
          node: (
            <FilterField w="12rem" testId={`bar-fold-${id}`}>
              <Input placeholder={id} />
            </FilterField>
          ),
        }))}
      >
        <FilterSearch value={q} onChange={setQ} testId="bar-search" />
      </FilterBar>
    </Box>
  );
}

// THE LESSER FILTERS FOLD BEHIND ONE BUTTON (the-warehouse-filters-fold-behind-one-button) — the search and the date stay
// in the strip; the marketplace is a panel of chips behind Filter. A click there is the panel's DRAFT: Terapkan applies it
// and closes the panel, Reset empties it, and the button counts what is applied.
function FoldedFilters() {
  const [q, setQ] = useState("");
  const [range, setRange] = useState<DateRange>(ALL_DATES);
  const [marketplace, setMarketplace] = useState(Marketplace.UNSPECIFIED);
  const [draft, setDraft] = useState(Marketplace.UNSPECIFIED);
  const more = marketplace !== Marketplace.UNSPECIFIED ? 1 : 0;
  const active = q.trim() !== "" || !isAllDates(range) || more > 0;

  return (
    <FilterBar
      active={active}
      count={more + (q.trim() !== "" ? 1 : 0) + (isAllDates(range) ? 0 : 1)}
      // What the PANEL narrows, named — a line of chips under the strip; the search and the date show themselves.
      applied={[
        ...(marketplace !== Marketplace.UNSPECIFIED
          ? [
              {
                id: "marketplace",
                group: "Marketplace",
                label: marketplaceLabel(marketplace),
                leading: <BrandLogo marketplace={marketplace} />,
                onRemove: () => setMarketplace(Marketplace.UNSPECIFIED),
              },
            ]
          : []),
      ]}
      onClear={() => {
        setQ("");
        setRange(ALL_DATES);
        setMarketplace(Marketplace.UNSPECIFIED);
      }}
    >
      <FilterSearch value={q} onChange={setQ} placeholder="Search orders" testId="bar-search" />
      <FilterField w="auto">
        <DateRangePicker value={range} onChange={setRange} testId="bar-date" />
      </FilterField>
      <FilterMore
        count={more}
        onOpen={() => setDraft(marketplace)}
        onApply={() => setMarketplace(draft)}
        onReset={() => setDraft(Marketplace.UNSPECIFIED)}
      >
        <FilterGroup label="Marketplace" testId="bar-marketplace">
          <FilterChips
            value={draft}
            all={Marketplace.UNSPECIFIED}
            allLabel="All"
            options={MARKETPLACES.map((m) => ({ value: m, label: marketplaceLabel(m) }))}
            ariaLabel="Marketplace"
            onChange={setDraft}
            testId="bar-marketplace-chip"
          />
        </FilterGroup>
      </FilterMore>
    </FilterBar>
  );
}

export const LesserFiltersFoldBehindOneButton: Story = {
  render: () => <FoldedFilters />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = canvas.getByTestId("filter-bar-open");
    // The runner's canvas decides the shell: on a phone the date is in the sheet too — this is the desktop's rule.
    if (!canvas.queryByTestId("bar-date")) return;

    // In the strip: the search, the date, Filter — no number yet.
    await expect(canvas.getByTestId("bar-search")).toBeVisible();
    await expect(open).toHaveTextContent("Filters");
    await expect(canvas.queryByTestId("bar-marketplace")).toBeNull();
    await expect(canvas.queryByTestId("filter-bar-count")).toBeNull();

    // Filter opens the panel: chips, and Reset · Apply at its foot — both on the right, Apply at the end
    // (a-filter-panels-buttons-sit-on-the-right).
    await userEvent.click(open);
    const sheet = await screen.findByTestId("filter-bar-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    const panel = sheet.getBoundingClientRect();
    const apply = within(sheet).getByTestId("filter-bar-apply").getBoundingClientRect();
    const reset = within(sheet).getByTestId("filter-bar-reset").getBoundingClientRect();
    await expect(reset.left).toBeGreaterThan(panel.left + panel.width / 2);
    await expect(reset.right).toBeLessThan(apply.left);
    await expect(panel.right - apply.right).toBeLessThan(32);
    const shopee = within(sheet).getByTestId(`bar-marketplace-chip-${Marketplace.SHOPEE}`);

    // A click is a draft — nothing is counted, Reset still off — until Apply.
    await userEvent.click(shopee);
    await expect(shopee).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.queryByTestId("filter-bar-count")).toBeNull();
    await expect(canvas.getByTestId("filter-bar-clear")).toBeDisabled();
    await userEvent.click(within(sheet).getByTestId("filter-bar-apply"));
    await waitFor(() => expect(canvas.getByTestId("filter-bar-count")).toHaveTextContent("1"));
    await expect(canvas.getByTestId("filter-bar-clear")).toBeEnabled();

    // Reset empties the panel, and nothing is applied until Apply.
    await userEvent.click(open);
    await waitFor(() => expect(within(sheet).getByTestId("filter-bar-reset")).toBeVisible());
    await userEvent.click(within(sheet).getByTestId("filter-bar-reset"));
    await expect(within(sheet).getByTestId(`bar-marketplace-chip-${Marketplace.UNSPECIFIED}`)).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByTestId("filter-bar-count")).toHaveTextContent("1");
    await userEvent.click(within(sheet).getByTestId("filter-bar-apply"));
    await waitFor(() => expect(canvas.queryByTestId("filter-bar-count")).toBeNull());
  },
};

/**
 * WHAT THE PANEL NARROWS IS NAMED (active-filters-are-a-line-of-chips-under-the-strip) — a small line under the strip, a
 * chip per panel filter with its own ×, the marketplace's with its logo. The search is not in it — the field shows itself.
 * Reset is not in it either: it is in the strip, after Filter — outlined, red, with its icon, never a bare red word — and
 * there from the start, disabled while nothing narrows the list.
 */
export const TheActiveFiltersAreALine: Story = {
  render: () => <FoldedFilters />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The runner's canvas decides the shell: on a phone Reset stays in the sheet — this is the desktop's rule.
    if (!canvas.queryByTestId("bar-date")) return;
    await expect(canvas.queryByTestId("filter-bar-applied")).toBeNull();
    // Reset is there from the start, off: nothing to reset yet — and named Reset, with its icon.
    await expect(canvas.getByTestId("filter-bar-clear")).toBeDisabled();
    await expect(canvas.getByTestId("filter-bar-clear")).toHaveTextContent(/^Reset$/);

    // The search narrows the list — Reset comes on, but no line: the field already says what it holds.
    await userEvent.type(canvas.getByTestId("bar-search"), "INV-22", { delay: 40 });
    await waitFor(() => expect(canvas.getByTestId("filter-bar-clear")).toBeEnabled());
    await expect(canvas.queryByTestId("filter-bar-applied")).toBeNull();

    await userEvent.click(canvas.getByTestId("filter-bar-open"));
    const sheet = await screen.findByTestId("filter-bar-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await userEvent.click(within(sheet).getByTestId(`bar-marketplace-chip-${Marketplace.SHOPEE}`));
    await userEvent.click(within(sheet).getByTestId("filter-bar-apply"));

    const line = await canvas.findByTestId("filter-bar-applied");
    await expect(line).toHaveTextContent(/^Active filters\s*Marketplace: Shopee$/);
    const shopee = within(line).getByTestId("filter-bar-applied-marketplace");
    const logo = within(shopee).getByTestId(`brand-logo-marketplace-${Marketplace.SHOPEE}`);
    await expect(logo).toBeVisible();
    // Small, but not tight: a 24px chip, its logo clear of the round end.
    const chip = shopee.getBoundingClientRect();
    await expect(Math.round(chip.height)).toBe(24);
    await expect(logo.getBoundingClientRect().left - chip.left).toBeGreaterThanOrEqual(8);

    // Reset is in the STRIP, right after Filter on its row — a button with its icon — and is the only one.
    const reset = canvas.getByTestId("filter-bar-clear");
    await expect(within(line).queryByTestId("filter-bar-clear")).toBeNull();
    await expect(reset.querySelector("svg.lucide-rotate-ccw")).not.toBeNull();
    await expect(canvas.getAllByTestId("filter-bar-clear")).toHaveLength(1);
    const open = canvas.getByTestId("filter-bar-open").getBoundingClientRect();
    await expect(reset.getBoundingClientRect().left).toBeGreaterThan(open.right);
    await expect(Math.abs(reset.getBoundingClientRect().top - open.top)).toBeLessThan(8);
    await expect(line.getBoundingClientRect().top).toBeGreaterThan(open.bottom);

    // An × sets its one filter back; the rest stay.
    const remove = within(line).getByTestId("filter-bar-applied-marketplace-remove");
    await expect(remove).toHaveAccessibleName("Remove the Marketplace filter");
    await userEvent.click(remove);
    // Its only chip gone, the line goes; the search stays, and Reset stays on.
    await waitFor(() => expect(canvas.queryByTestId("filter-bar-applied")).toBeNull());
    await expect(canvas.getByTestId("bar-search")).toHaveValue("INV-22");

    // Reset empties everything, and turns itself off — it stays where it is, so nothing in the strip moves.
    await userEvent.click(canvas.getByTestId("filter-bar-clear"));
    await waitFor(() => expect(canvas.getByTestId("filter-bar-clear")).toBeDisabled());
    await expect(canvas.getByTestId("bar-search")).toHaveValue("");
  },
};

/** A strip with no panel, its search filling and Reset asked for — every control but the search keeps its width. */
function FillingFilters() {
  const [q, setQ] = useState("");
  const [teamId, setTeamId] = useState(0n);

  return (
    <FilterBar
      reset
      active={q.trim() !== "" || teamId > 0n}
      onClear={() => {
        setQ("");
        setTeamId(0n);
      }}
    >
      <FilterSearch value={q} onChange={setQ} placeholder="Search batches" testId="bar-search" fill />
      <FilterField testId="bar-team">
        <TeamSelect value={teamId > 0n ? teamId : undefined} onChange={setTeamId} placeholder="All teams" />
      </FilterField>
    </FilterBar>
  );
}

/**
 * WHAT DOES NOT FIT FOLDS (owner, on the restock list: *"pada layar yang kondisinya dia wrap kebawah maka masukan ke Filter
 * Lainnya agar tetap 1 baris"*) — wide, both pickers sit in the strip; narrower, the LAST folds under More Filters first;
 * narrowest, both. The strip is one row at every width.
 */
export const WhatDoesNotFitFolds: Story = {
  render: () => (
    <Stack gap="6">
      <Box data-testid="wide">
        <FoldFilters width="60rem" />
      </Box>
      <Box data-testid="medium">
        <FoldFilters width="45rem" />
      </Box>
      <Box data-testid="narrow">
        <FoldFilters width="36rem" />
      </Box>
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const inStrip = (box: string) =>
      ["a", "b"].filter((id) => canvasElement.querySelector(`[data-testid="${box}"] [data-testid="bar-fold-${id}"]`));
    await waitFor(() => expect(inStrip("wide")).toEqual(["a", "b"]));
    await waitFor(() => expect(inStrip("medium")).toEqual(["a"]));
    await waitFor(() => expect(inStrip("narrow")).toEqual([]));
  },
};

/**
 * THE SEARCH FILLS, RESET ENDS THE STRIP (a-list-search-fills-the-strip-and-reset-ends-it) — with no panel to name, `reset`
 * gives the strip the same Reset: there from the start, off while nothing narrows the list, alone at the strip's right
 * end; the search takes everything up to the next control.
 */
export const TheSearchFillsAndResetEndsTheStrip: Story = {
  render: () => <FillingFilters />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The runner's canvas decides the shell: on a phone Reset stays in the sheet — this is the desktop's rule.
    if (!canvas.queryByTestId("bar-team")) return;

    const strip = canvas.getByTestId("filter-bar").getBoundingClientRect();
    const reset = canvas.getByTestId("filter-bar-clear");
    await expect(reset).toBeDisabled();
    await expect(reset).toHaveTextContent(/^Reset$/);
    await expect(reset.querySelector("svg.lucide-rotate-ccw")).not.toBeNull();
    await expect(Math.abs(strip.right - reset.getBoundingClientRect().right)).toBeLessThan(2);

    // The search runs up to the team field — no cap, no gap.
    const search = canvas.getByTestId("bar-search").getBoundingClientRect();
    await expect(search.width).toBeGreaterThan(24 * rem());
    await expect(canvas.getByTestId("bar-team").getBoundingClientRect().left - search.right).toBeLessThan(24);

    // Typing turns it on, in the same place; a click empties the strip and turns it off.
    const before = reset.getBoundingClientRect().left;
    await userEvent.type(canvas.getByTestId("bar-search"), "teh", { delay: 40 });
    await waitFor(() => expect(reset).toBeEnabled());
    await expect(reset.getBoundingClientRect().left).toBe(before);
    await userEvent.click(reset);
    await waitFor(() => expect(reset).toBeDisabled());
    await expect(canvas.getByTestId("bar-search")).toHaveValue("");
  },
};

// ── The settled search (#500, the-list-searches-settle-in-their-box-warehouse-first) ─────────────────────────────────

// A list page's settled search: `SettledSearch` holds what is typed and hands the page the word once typing pauses. The
// page here holds its word as a list page does (its `q`), shows it, and logs every word handed to it; Hapus Filter and
// *Back* are words the PAGE sets.
function SettledFilters() {
  const [q, setQ] = useState("");
  const [handed, setHanded] = useState<string[]>([]);
  const [teamId, setTeamId] = useState(0n);

  return (
    <Stack gap="3">
      <FilterBar
        active={q.trim() !== "" || teamId > 0n}
        onClear={() => {
          setQ("");
          setTeamId(0n);
        }}
      >
        <SettledSearch
          word={q}
          onSearch={(word) => {
            setHanded((all) => [...all, word]);
            setQ(word);
          }}
          placeholder="Search orders"
          testId="bar-search"
        />
        <FilterField testId="bar-team">
          <TeamSelect value={teamId > 0n ? teamId : undefined} onChange={setTeamId} placeholder="All teams" />
        </FilterField>
      </FilterBar>
      <Text data-testid="bar-word">{q}</Text>
      <Text data-testid="bar-handed">{handed.join("|")}</Text>
      {/* An older address, as Back would bring it — a word the page sets. */}
      <Button size="xs" variant="outline" alignSelf="start" data-testid="bar-back" onClick={() => setQ("teh")}>
        Back
      </Button>
    </Stack>
  );
}

/**
 * THE BOX HOLDS THE WORD WHILE IT IS TYPED, AND HANDS IT ON ONCE TYPING PAUSES (#500): keys typed in one burst stay in the
 * box — the page has not got them, so nothing narrows yet and there is no Clear — and 250 ms after the last key the page
 * gets the word, ONCE, whole.
 */
export const SettledSearchHandsTheWordOncePaused: Story = {
  name: "Settled search: the word goes to the page once typing pauses",
  render: () => <SettledFilters />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = canvas.getByTestId("bar-search");

    await userEvent.type(search, "kopi", { delay: null });
    await expect(search).toHaveValue("kopi");
    // Held in the box: the page's word is still empty, and nothing narrows the list.
    await expect(canvas.getByTestId("bar-word")).toHaveTextContent(/^$/);
    await expect(canvas.getByTestId("filter-bar")).not.toHaveAttribute("data-filtering");

    // Settled: the page has the word, once and whole — and it narrows.
    await waitFor(() => expect(canvas.getByTestId("bar-word")).toHaveTextContent(/^kopi$/));
    await expect(canvas.getByTestId("bar-handed")).toHaveTextContent(/^kopi$/);
    await expect(canvas.getByTestId("filter-bar")).toHaveAttribute("data-filtering", "true");
  },
};

/**
 * A WORD THE PAGE SETS IS SHOWN, AND NEVER HANDED BACK (#487's guard, carried into the shared box): Clear right after a
 * settled word empties the box at once, and past one more pause the old word has not gone back to the page; *Back* to an
 * older address shows its word in the box, handed nowhere.
 */
export const SettledSearchShowsTheWordThePageSets: Story = {
  name: "Settled search: a word the page sets is shown, not handed back",
  render: () => <SettledFilters />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = canvas.getByTestId("bar-search");

    await fillIn(search, "zzz");
    await waitFor(() => expect(canvas.getByTestId("bar-word")).toHaveTextContent(/^zzz$/));

    await userEvent.click(canvas.getByTestId("filter-bar-clear"));
    await expect(search).toHaveValue("");
    // Past one more pause: where the old word, handed back, would have gone to the page again.
    await new Promise((resolve) => setTimeout(resolve, 500));
    await expect(search).toHaveValue("");
    await expect(canvas.getByTestId("bar-word")).toHaveTextContent(/^$/);
    await expect(canvas.getByTestId("bar-handed")).toHaveTextContent(/^zzz$/);

    await userEvent.click(canvas.getByTestId("bar-back"));
    await expect(search).toHaveValue("teh");
    await new Promise((resolve) => setTimeout(resolve, 500));
    await expect(canvas.getByTestId("bar-handed")).toHaveTextContent(/^zzz$/);
  },
};

/**
 * ON A PHONE THE SETTLED SEARCH STAYS IN THE ROW (a-phone-filters-from-a-sheet): the strip finds it by type as it finds
 * FilterSearch, so it is beside the Filter button — the team field is in the sheet — and a word typed there settles.
 */
export const OnAPhoneTheSettledSearchStaysInTheRow: Story = {
  name: "Settled search: on a phone it stays in the row",
  globals: { viewport: { value: "mobile2" } },
  render: () => <SettledFilters />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByTestId("bar-search");

    await expect(canvas.getByTestId("filter-bar")).toContainElement(search);
    await expect(canvas.getByTestId("filter-bar-open")).toBeVisible();
    await expect(canvas.queryByTestId("bar-team")).not.toBeInTheDocument();

    await fillIn(search, "teh");
    await waitFor(() => expect(canvas.getByTestId("bar-word")).toHaveTextContent(/^teh$/));
  },
};
