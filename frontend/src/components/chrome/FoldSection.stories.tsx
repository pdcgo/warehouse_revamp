import { useState } from "react";
import type { ReactNode } from "react";
import { Button, Field, Input, Stack, Text } from "@chakra-ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Bot, KeyRound } from "lucide-react";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { FoldSection, READABLE_FIELD_MAX_W, SAVE_AT_THE_RIGHT, description, foldTestId } from "./FoldSection";

// THE FOLD SECTION — one card of a page laid out as Settings (Settings, Profile). Two pages' keys stand in here: a page
// passes its own browser key, so its folds are its own.

const PAGE_A = "story-page-a-folded";
const PAGE_B = "story-page-b-folded";

function forget() {
  localStorage.removeItem(PAGE_A);
  localStorage.removeItem(PAGE_B);
}

const meta = {
  title: "Components/Chrome/FoldSection",
  component: FoldSection,
  parameters: { docs: { description: { component: description } } },
  args: {
    storageKey: PAGE_A,
    sectionKey: "password",
    foldTestId: foldTestId("page-a", "password"),
    icon: KeyRound,
    title: "Password",
    testId: "page-a-password",
    children: null,
  },
  // Every section starts open: forget a fold another story left in the browser.
  beforeEach: forget,
} satisfies Meta<typeof FoldSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One page's two sections — a form with a readable field and Simpan at the right, and a plain one. */
function PageA() {
  return (
    <Stack gap="section">
      <FoldSection
        storageKey={PAGE_A}
        sectionKey="details"
        foldTestId={foldTestId("page-a", "details")}
        icon={KeyRound}
        title="Details"
        testId="page-a-details"
      >
        <Stack gap="card">
          <Field.Root maxW={READABLE_FIELD_MAX_W}>
            <Field.Label>Name</Field.Label>
            <Input defaultValue="Ani Rahayu" data-testid="page-a-name" />
          </Field.Root>
          <Button colorPalette="brand" {...SAVE_AT_THE_RIGHT} data-testid="page-a-save">
            Save
          </Button>
        </Stack>
      </FoldSection>
      <AgentsOf storageKey={PAGE_A} page="page-a" />
    </Stack>
  );
}

function AgentsOf({ storageKey, page }: { storageKey: string; page: string }) {
  return (
    <FoldSection
      storageKey={storageKey}
      sectionKey="agents"
      foldTestId={foldTestId(page, "agents")}
      icon={Bot}
      title="AI Agents"
      testId={`${page}-agents`}
    >
      <Text data-testid={`${page}-agents-body`}>Two agents connected.</Text>
    </FoldSection>
  );
}

/** Mounted again in place — as leaving the page and coming back does — by a button above it. */
function Remountable({ children }: { children: (round: number) => ReactNode }) {
  const [round, setRound] = useState(0);

  return (
    <>
      <Button size="xs" variant="outline" mb="card" data-testid="story-remount" onClick={() => setRound((r) => r + 1)}>
        Mount again
      </Button>
      {children(round)}
    </>
  );
}

/** A title bar shows its icon, its title and its chevron — open or folded. */
async function titleBarIsWhole(toggle: HTMLElement, title: string, icon: string) {
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveTextContent(title);
  const icons = toggle.querySelectorAll("svg");
  await expect(icons).toHaveLength(2);
  await expect(icons[0]!.getAttribute("class") ?? "").toContain(icon);
  await expect(icons[1]!.getAttribute("class") ?? "").toContain("lucide-chevron-down");
}

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

/** Every section open on arrival: its title bar (icon, title, chevron), then its content; a field stays readable. */
export const OpenOnArrival: Story = {
  name: "Open on arrival",
  render: () => <PageA />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    for (const [key, title, icon] of [
      ["details", "Details", "lucide-key-round"],
      ["agents", "AI Agents", "lucide-bot"],
    ] as const) {
      const toggle = canvas.getByTestId(foldTestId("page-a", key));
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await titleBarIsWhole(toggle, title, icon);
    }
    await expect(canvas.getByTestId("page-a-name")).toBeVisible();
    await expect(canvas.getByTestId("page-a-agents-body")).toBeVisible();
    // About 560px at most, and Simpan at its own width at the card's right end.
    await expect(canvas.getByTestId("page-a-name").getBoundingClientRect().width).toBeLessThanOrEqual(560);
    const card = canvas.getByTestId("page-a-details").getBoundingClientRect();
    const save = canvas.getByTestId("page-a-save").getBoundingClientRect();
    await expect(save.width).toBeLessThan(card.width / 2);
    await expect(card.right - save.right).toBeLessThan(40);
  },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

/** A click on a title folds it — its title bar alone — and the page mounted again keeps it folded; a second click opens it. */
export const AFoldIsRemembered: Story = {
  name: "A fold, remembered after a remount",
  render: () => <Remountable>{(round) => <PageA key={round} />}</Remountable>,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId(foldTestId("page-a", "details")));
    await waitFor(() => expect(canvas.getByTestId("page-a-name")).not.toBeVisible(), { timeout: 5000 });
    await titleBarIsWhole(canvas.getByTestId(foldTestId("page-a", "details")), "Details", "lucide-key-round");
    await expect(canvas.getByTestId("page-a-details")).toHaveAttribute("data-state", "closed");
    await expect(JSON.parse(localStorage.getItem(PAGE_A) ?? "null")).toEqual(["details"]);
    // The other stays open.
    await expect(canvas.getByTestId("page-a-agents-body")).toBeVisible();

    await userEvent.click(canvas.getByTestId("story-remount"));
    await waitFor(() => expect(canvas.getByTestId(foldTestId("page-a", "details"))).toHaveAttribute("aria-expanded", "false"));
    await expect(canvas.getByTestId("page-a-name")).not.toBeVisible();

    await userEvent.click(canvas.getByTestId(foldTestId("page-a", "details")));
    await waitFor(() => expect(canvas.getByTestId("page-a-name")).toBeVisible(), { timeout: 5000 });
    await expect(JSON.parse(localStorage.getItem(PAGE_A) ?? "null")).toEqual([]);
  },
};

/** Two pages' sections of the same name fold apart — each page's folds are under its own key. */
export const PagesFoldApart: Story = {
  name: "Two pages fold apart",
  render: () => (
    <Remountable>
      {(round) => (
        <Stack gap="section" key={round}>
          <AgentsOf storageKey={PAGE_A} page="page-a" />
          <AgentsOf storageKey={PAGE_B} page="page-b" />
        </Stack>
      )}
    </Remountable>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId(foldTestId("page-a", "agents")));
    await waitFor(() => expect(canvas.getByTestId("page-a-agents-body")).not.toBeVisible(), { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("story-remount"));
    await waitFor(() => expect(canvas.getByTestId(foldTestId("page-a", "agents"))).toHaveAttribute("aria-expanded", "false"));
    await expect(canvas.getByTestId(foldTestId("page-b", "agents"))).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByTestId("page-b-agents-body")).toBeVisible();
    await expect(localStorage.getItem(PAGE_B)).toBeNull();
  },
};

/** A store that is not a list opens every section. */
export const AnUnreadableStoreOpensEverySection: Story = {
  name: "An unreadable store opens every section",
  beforeEach: () => {
    localStorage.setItem(PAGE_A, "{not a list");
  },
  render: () => <PageA />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId(foldTestId("page-a", "details"))).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByTestId(foldTestId("page-a", "agents"))).toHaveAttribute("aria-expanded", "true");
  },
};
