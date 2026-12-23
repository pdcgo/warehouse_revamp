import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@chakra-ui/react";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { SETTINGS_FOLDED_KEY } from "../components/settingsFolds";
import { SettingsPage } from "../index";
import { ANGGREK, settingsDrawn, settingsMeta, withHours } from "./kit";

// SETTINGS — THE SECTIONS (settings-is-full-width-sections-that-fold, a-settings-section-carries-its-icon,
// settings-sections-start-open-and-remember-a-fold): the page at full width, every card a section whose title bar — its
// icon, its title, a chevron at the right end — folds it; every section open on arrival, and a fold remembered in this
// browser (`wh-settings-folded`), per section, the same in every team. What each card holds and who sees it is unchanged:
// a warehouse's Owner gets Profil tim · Biaya Gudang · Jam dan lokasi · Hari Tutup · Agen AI, a selling team's Owner
// Profil tim · Kode tim · Gudang Pengiriman Default · Gudang Retur · Agen AI. The kit forgets every fold before each story.

const meta = {
  ...settingsMeta,
  title: "Pages/Every Team/Settings/Sections",
  component: SettingsPage,
} satisfies Meta<typeof SettingsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const WAREHOUSE_OWNER_SECTIONS = ["profile", "warehouseFee", "hours", "closures", "agents"];
const SELLING_OWNER_SECTIONS = ["profile", "teamCode", "defaultWarehouse", "returnWarehouse", "agents"];

/** Each section's title bar test id, and the lucide icon its title carries (the decision's table). */
const SECTION: Record<string, { toggle: string; icon: string; title: string }> = {
  profile: { toggle: "settings-fold-profile", icon: "lucide-users", title: "Team profile" },
  teamCode: { toggle: "settings-fold-team-code", icon: "lucide-tag", title: "Team code" },
  defaultWarehouse: { toggle: "settings-fold-default-warehouse", icon: "lucide-truck", title: "Default Shipping Warehouse" },
  returnWarehouse: { toggle: "settings-fold-return-warehouse", icon: "lucide-undo-2", title: "Return Warehouse" },
  warehouseFee: { toggle: "settings-fold-warehouse-fee", icon: "lucide-percent", title: "Warehouse Fee" },
  hours: { toggle: "settings-fold-hours", icon: "lucide-clock", title: "Hours and location" },
  closures: { toggle: "settings-fold-closures", icon: "lucide-calendar-x", title: "Closures" },
  agents: { toggle: "settings-fold-agents", icon: "lucide-bot", title: "AI Agents" },
};

/** The sections on the page, top to bottom, by key. */
function sectionsOn(canvasElement: HTMLElement): string[] {
  return Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-section]")).map((el) => el.dataset.section ?? "");
}

/** The folds stored in this browser. */
function stored(): unknown {
  const raw = localStorage.getItem(SETTINGS_FOLDED_KEY);
  return raw === null ? null : JSON.parse(raw);
}

/** A section's title bar shows its icon, its title and its chevron — open or folded. */
async function titleBarIsWhole(canvas: ReturnType<typeof within>, key: string, title = SECTION[key]!.title) {
  const toggle = canvas.getByTestId(SECTION[key]!.toggle);
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveTextContent(title);
  const icons = toggle.querySelectorAll("svg");
  await expect(icons).toHaveLength(2);
  await expect(icons[0]!.getAttribute("class") ?? "").toContain(SECTION[key]!.icon);
  await expect(icons[1]!.getAttribute("class") ?? "").toContain("lucide-chevron-down");
}

/** The Owner of a warehouse with hours set — every section drawn. */
async function warehouseDrawn(canvasElement: HTMLElement) {
  const canvas = await settingsDrawn(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("settings-warehouse-location")).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("settings-agents-members")).toBeVisible(), { timeout: 5000 });
  return canvas;
}

/** SETTINGS MAY BE MOUNTED AGAIN IN PLACE — as leaving the page and coming back does — by a button beside it. */
function Remountable() {
  const [round, setRound] = useState(0);

  return (
    <>
      <Button size="xs" variant="outline" mb="card" data-testid="story-remount" onClick={() => setRound((r) => r + 1)}>
        Mount Settings Again
      </Button>
      <SettingsPage key={round} />
    </>
  );
}

// ── On arrival ───────────────────────────────────────────────────────────────────────────────────

/**
 * EVERY SECTION OPEN ON ARRIVAL (settings-sections-start-open-and-remember-a-fold) — a warehouse's Owner: each section's
 * title bar says it is open, carries its icon and its chevron, and what it holds shows — the field the e2e specs fill.
 */
export const EverySectionStartsOpen: Story = {
  name: "Every section open on arrival",
  beforeEach: () => {
    withHours();
  },
  play: async ({ canvasElement }) => {
    const canvas = await warehouseDrawn(canvasElement);

    await expect(sectionsOn(canvasElement)).toEqual(WAREHOUSE_OWNER_SECTIONS);
    for (const key of WAREHOUSE_OWNER_SECTIONS) {
      await titleBarIsWhole(canvas, key);
      await expect(canvas.getByTestId(SECTION[key]!.toggle)).toHaveAttribute("aria-expanded", "true");
    }
    await expect(canvas.getByTestId("settings-team-name")).toBeVisible();
    await expect(canvas.getByTestId("warehouse-fee-percent")).toBeVisible();
    await expect(canvas.getByTestId("receiving-hours-from-1")).toBeVisible();
    await expect(canvas.getByTestId("closure-reason")).toBeVisible();
    await expect(canvas.getByTestId("settings-agents-members")).toBeVisible();
    await expect(stored()).toBeNull();

    // Hari Tutup is ONE card with ONE title: the shared ClosuresEditor is drawn bare inside it (never a card in a card).
    await expect(canvasElement.querySelectorAll('[data-testid="warehouse-closures"]')).toHaveLength(1);
    await expect(within(canvas.getByTestId("warehouse-closures")).getAllByRole("heading")).toHaveLength(1);
  },
};

/** A selling team's Owner: its own five sections, in its order, each with its icon — the gates as before. */
export const ASellingTeamsSections: Story = {
  name: "A selling team's sections",
  beforeEach: () => {
    asTeam(ANGGREK)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await settingsDrawn(canvasElement, false);
    await waitFor(() => expect(canvas.getByTestId("save-return-warehouse")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("settings-agents-members")).toBeVisible(), { timeout: 5000 });

    await expect(sectionsOn(canvasElement)).toEqual(SELLING_OWNER_SECTIONS);
    for (const key of SELLING_OWNER_SECTIONS) {
      await titleBarIsWhole(canvas, key);
      await expect(canvas.getByTestId(SECTION[key]!.toggle)).toHaveAttribute("aria-expanded", "true");
    }
    await expect(canvas.getByTestId("settings-team-code")).toBeVisible();
    await expect(canvas.getByTestId("save-default-warehouse")).toBeVisible();
  },
};

/** A warehouse's Admin: no agents section (the Owner's), the rest as the Owner's — the gates unchanged. */
export const AWarehouseAdminsSections: Story = {
  name: "A warehouse admin's sections",
  beforeEach: () => {
    asRole(Role.WAREHOUSE_ADMIN)();
    withHours();
  },
  play: async ({ canvasElement }) => {
    const canvas = await settingsDrawn(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("settings-warehouse-location")).toBeVisible(), { timeout: 5000 });

    await expect(sectionsOn(canvasElement)).toEqual(["profile", "warehouseFee", "hours", "closures"]);
    await expect(canvas.queryByTestId("settings-agents")).toBeNull();
  },
};

// ── Folding ──────────────────────────────────────────────────────────────────────────────────────

/**
 * A CLICK ON A TITLE FOLDS IT, AND IT STAYS FOLDED — the fee section folded is its title bar alone (icon, title,
 * chevron), the fold is stored in this browser, and Settings mounted again (leaving and coming back) opens it folded.
 */
export const AFoldIsRemembered: Story = {
  name: "A fold, remembered after a remount",
  render: () => <Remountable />,
  play: async ({ canvasElement }) => {
    const canvas = await warehouseDrawn(canvasElement);
    const fee = canvas.getByTestId(SECTION.warehouseFee!.toggle);

    await userEvent.click(fee);

    await waitFor(() => expect(canvas.getByTestId("warehouse-fee-percent")).not.toBeVisible(), { timeout: 5000 });
    await expect(fee).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.getByTestId("save-warehouse-fee")).not.toBeVisible();
    await titleBarIsWhole(canvas, "warehouseFee");
    await expect(stored()).toEqual(["warehouseFee"]);

    await userEvent.click(canvas.getByTestId("story-remount"));
    await waitFor(() => expect(canvas.getByTestId("settings-team-name")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId(SECTION.warehouseFee!.toggle)).toHaveAttribute("aria-expanded", "false"));
    await expect(canvas.getByTestId("warehouse-fee-percent")).not.toBeVisible();
    await titleBarIsWhole(canvas, "warehouseFee");
  },
};

/** A second click opens it again — its fields back, and the browser forgets the fold. */
export const ASecondClickOpensIt: Story = {
  name: "A second click opens it",
  play: async ({ canvasElement }) => {
    const canvas = await warehouseDrawn(canvasElement);
    const fee = canvas.getByTestId(SECTION.warehouseFee!.toggle);

    await userEvent.click(fee);
    await waitFor(() => expect(canvas.getByTestId("warehouse-fee-percent")).not.toBeVisible(), { timeout: 5000 });

    await userEvent.click(fee);
    await waitFor(() => expect(canvas.getByTestId("warehouse-fee-percent")).toBeVisible(), { timeout: 5000 });
    await expect(fee).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByTestId("save-warehouse-fee")).toBeVisible();
    await expect(stored()).toEqual([]);
  },
};

/** A fold in one section leaves every other open — and two folds are both kept. */
export const AFoldLeavesTheOthersOpen: Story = {
  name: "A fold leaves the others open",
  play: async ({ canvasElement }) => {
    const canvas = await warehouseDrawn(canvasElement);

    await userEvent.click(canvas.getByTestId(SECTION.hours!.toggle));
    await waitFor(() => expect(canvas.getByTestId("receiving-hours")).not.toBeVisible(), { timeout: 5000 });

    for (const key of ["profile", "warehouseFee", "closures", "agents"]) {
      await expect(canvas.getByTestId(SECTION[key]!.toggle)).toHaveAttribute("aria-expanded", "true");
    }
    await expect(canvas.getByTestId("settings-team-name")).toBeVisible();
    await expect(canvas.getByTestId("warehouse-fee-percent")).toBeVisible();
    await expect(canvas.getByTestId("closure-reason")).toBeVisible();

    await userEvent.click(canvas.getByTestId(SECTION.closures!.toggle));
    await waitFor(() => expect(canvas.getByTestId("closure-reason")).not.toBeVisible(), { timeout: 5000 });
    await expect(stored()).toEqual(["hours", "closures"]);
  },
};

/**
 * A FOLD MADE IN ONE TEAM HOLDS IN EVERY TEAM — one remembered state per section, whichever team is current: the
 * browser holds Profil tim and Agen AI folded, and a selling team's Settings opens with those two folded, the rest open.
 */
export const AStoredFoldHoldsInEveryTeam: Story = {
  name: "A stored fold holds in every team",
  beforeEach: () => {
    asTeam(ANGGREK)();
    asRole(Role.SELLING_OWNER)();
    localStorage.setItem(SETTINGS_FOLDED_KEY, JSON.stringify(["profile", "agents", "hours"]));
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("save-return-warehouse")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId(SECTION.agents!.toggle)).toBeVisible(), { timeout: 5000 });

    await expect(canvas.getByTestId(SECTION.profile!.toggle)).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.getByTestId("settings-team-name")).not.toBeVisible();
    await expect(canvas.getByTestId(SECTION.agents!.toggle)).toHaveAttribute("aria-expanded", "false");
    for (const key of ["teamCode", "defaultWarehouse", "returnWarehouse"]) {
      await expect(canvas.getByTestId(SECTION[key]!.toggle)).toHaveAttribute("aria-expanded", "true");
    }
    await expect(canvas.getByTestId("save-default-warehouse")).toBeVisible();
  },
};

/** The title bar is a real button: Enter folds it, Space opens it again. */
export const TheKeyboardFoldsIt: Story = {
  name: "The keyboard folds it",
  play: async ({ canvasElement }) => {
    const canvas = await warehouseDrawn(canvasElement);
    const profile = canvas.getByTestId(SECTION.profile!.toggle);

    await expect(profile.tagName).toBe("BUTTON");
    profile.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(canvas.getByTestId("settings-team-name")).not.toBeVisible(), { timeout: 5000 });
    await expect(profile).toHaveAttribute("aria-expanded", "false");

    await userEvent.keyboard(" ");
    await waitFor(() => expect(canvas.getByTestId("settings-team-name")).toBeVisible(), { timeout: 5000 });
    await expect(profile).toHaveAttribute("aria-expanded", "true");
  },
};

/**
 * A STORE THAT CANNOT BE READ OPENS EVERY SECTION — a fold written by hand that is not a list, and a browser that refuses
 * storage (a private window): every section open, and a click still folds (for as long as the page stays).
 */
export const AnUnreadableStoreOpensEverySection: Story = {
  name: "An unreadable store opens every section",
  beforeEach: () => {
    localStorage.setItem(SETTINGS_FOLDED_KEY, "{not a list");
  },
  play: async ({ canvasElement }) => {
    const canvas = await warehouseDrawn(canvasElement);
    for (const key of WAREHOUSE_OWNER_SECTIONS) {
      await expect(canvas.getByTestId(SECTION[key]!.toggle)).toHaveAttribute("aria-expanded", "true");
    }

    // Storage refused from here on: reading and writing the fold both throw.
    const read = Storage.prototype.getItem;
    const write = Storage.prototype.setItem;
    const getItem = spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key: string) {
      if (key === SETTINGS_FOLDED_KEY) throw new DOMException("refused", "SecurityError");
      return read.call(this, key);
    });
    const setItem = spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === SETTINGS_FOLDED_KEY) throw new DOMException("refused", "SecurityError");
      write.call(this, key, value);
    });

    try {
      await userEvent.click(canvas.getByTestId(SECTION.warehouseFee!.toggle));
      await waitFor(() => expect(canvas.getByTestId("warehouse-fee-percent")).not.toBeVisible(), { timeout: 5000 });
      await expect(canvas.getByTestId(SECTION.warehouseFee!.toggle)).toHaveAttribute("aria-expanded", "false");
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  },
};

// ── The layout at full width ─────────────────────────────────────────────────────────────────────

/**
 * FULL WIDTH, FIELDS KEPT READABLE (settings-is-full-width-sections-that-fold) — on a 1440 screen's canvas: the sections
 * span it; the name field is about 560px at most and sits BESIDE the picture; Simpan is at its own width, at the card's
 * right end.
 */
export const FullWidthWithReadableFields: Story = {
  name: "Full width, readable fields, Simpan at the right",
  globals: { viewport: { value: "canvas1440" } },
  beforeEach: () => {
    withHours();
  },
  play: async ({ canvasElement }) => {
    const canvas = await warehouseDrawn(canvasElement);
    await expect(window.innerWidth).toBe(1182);

    const card = canvas.getByTestId("settings-profile").getBoundingClientRect();
    // The canvas less the page gutter on each side (20px) — no 512px column any more.
    await expect(card.width).toBeGreaterThan(1100);

    const name = canvas.getByTestId("settings-team-name").getBoundingClientRect();
    const picture = canvas.getByTestId("team-picture").getBoundingClientRect();
    await expect(name.width).toBeLessThanOrEqual(560);
    await expect(name.width).toBeGreaterThan(300);
    // Beside the picture: to its right, on the same band.
    await expect(name.left).toBeGreaterThan(picture.right);
    await expect(name.top).toBeLessThan(picture.bottom);

    for (const [section, save] of [
      ["settings-profile", "save-team-name"],
      ["settings-warehouse-fee", "save-warehouse-fee"],
      ["settings-warehouse-hours", "settings-warehouse-hours-save"],
    ] as const) {
      const box = canvas.getByTestId(section).getBoundingClientRect();
      const button = canvas.getByTestId(save).getBoundingClientRect();
      await expect(button.width).toBeLessThan(200);
      // At the card's right end: its padding (24px) from the card's right edge.
      await expect(Math.abs(box.right - 24 - button.right)).toBeLessThan(1.5);
    }

    await expect(canvas.getByTestId("settings-warehouse-location").getBoundingClientRect().width).toBeLessThanOrEqual(560);
    await expect(canvas.getByTestId("warehouse-fee-cap").getBoundingClientRect().width).toBeLessThan(300);
  },
};

/** A PHONE: one column, the picture over the name, and a section folds the same way — nothing past the 320px edge. */
export const OnAPhoneASectionFolds: Story = {
  name: "Phone · a section folds, nothing past the edge",
  globals: { viewport: { value: "phone320" }, locale: "id" },
  beforeEach: () => {
    withHours();
  },
  play: async ({ canvasElement }) => {
    const canvas = await warehouseDrawn(canvasElement);
    await expect(window.innerWidth).toBe(320);

    const name = canvas.getByTestId("settings-team-name").getBoundingClientRect();
    const picture = canvas.getByTestId("team-picture").getBoundingClientRect();
    await expect(name.top).toBeGreaterThanOrEqual(picture.bottom);

    const past = Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-section] *")).filter(
      (el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > window.innerWidth + 0.5,
    );
    await expect(past.map((el) => el.dataset.testid ?? el.tagName)).toEqual([]);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    await userEvent.click(canvas.getByTestId(SECTION.profile!.toggle));
    await waitFor(() => expect(canvas.getByTestId("settings-team-name")).not.toBeVisible(), { timeout: 5000 });
    await titleBarIsWhole(canvas, "profile", "Profil tim");
  },
};
