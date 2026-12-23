import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@chakra-ui/react";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { SELF_ID, userStub } from "../../../.storybook/userStub";
import { userClient } from "../../api/clients";
import { userEvent } from "../../lib/userEventStory";
import { TeamAgentsCard } from "../settings/components/TeamAgentsCard";
import { PROFILE_FOLDED_KEY } from "./components/profileFolds";
import { ProfilePage } from "./index";

// MY PROFILE (/profile) — the signed-in person editing THEMSELVES. The stub signs in as Ani; her email is in the
// fixtures, and each story gives her a phone first, so a save that blanked either would show.
//
// The form starts from ProfileDetail (her OWN row, email and phone included) and a save sends only what changed:
// UpdateProfile reads an absent field as "leave alone".
//
// LAID OUT AS SETTINGS (profile-is-laid-out-as-settings): the canvas's full width, sections that fold from their titles —
// Data diri (the picture beside "Masuk sebagai" and the three fields), Kata sandi (and Notifikasi, in a browser that
// takes pushes — not here) — each with its icon, every one open on arrival and a fold remembered in this browser under
// `wh-profile-folded`, apart from Settings' `wh-settings-folded`. The runner's stories share one browser, so the meta
// forgets Profile's folds before each. NO AGEN AI: the person's agents and the URL moved to the Agen AI (MCP) app's page
// (the-mcp-is-a-built-in-app, *Profile*; its stories: Pages/Every Team/Apps/Agen AI (MCP)).

const STORED_PHONE = "+6281211112222";

function aniHasAPhone() {
  userStub.updateUser({ userId: SELF_ID, phoneNumber: STORED_PHONE });
}

const meta = {
  title: "Pages/Outside the Menu/Profile",
  component: ProfilePage,
  parameters: {
    signedIn: true,
    // The two desktop canvases beside the 258px sidebar, with the page story's own 20px gutter a side: a 1440 screen
    // leaves 1142px for the page, a 1280 screen 982px; and the phones nothing may run past (nothing-runs-past-a-phones-edge).
    viewport: {
      options: {
        phone320: { name: "Phone 320", styles: { width: "320px", height: "720px" }, type: "mobile" },
        phone390: { name: "Phone 390", styles: { width: "390px", height: "844px" }, type: "mobile" },
        canvas1440: { name: "Canvas of a 1440 screen", styles: { width: "1182px", height: "900px" }, type: "desktop" },
        canvas1280: { name: "Canvas of a 1280 screen", styles: { width: "1022px", height: "800px" }, type: "desktop" },
      },
    },
  },
  beforeEach: () => {
    aniHasAPhone();
    // Every section starts open: forget a fold another story left in the browser.
    localStorage.removeItem(PROFILE_FOLDED_KEY);
  },
} satisfies Meta<typeof ProfilePage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const name = await canvas.findByTestId("profile-name", {}, { timeout: 4000 });
  await waitFor(() => expect(name).toHaveValue("Ani Rahayu"));
  return canvas;
}

/** Loaded — every section drawn whole. */
async function drawn(canvasElement: HTMLElement) {
  return loaded(canvasElement);
}

const SECTIONS = ["details", "password"];

/** Each section's title bar test id, its lucide icon, its English title and its card's test id. */
const SECTION: Record<string, { toggle: string; icon: string; title: string; card: string }> = {
  details: { toggle: "profile-fold-details", icon: "lucide-circle-user", title: "Personal details", card: "profile-details" },
  password: { toggle: "profile-fold-password", icon: "lucide-key-round", title: "Password", card: "profile-password" },
};

/** The sections on the page, top to bottom, by key. */
function sectionsOn(canvasElement: HTMLElement): string[] {
  return Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-section]")).map((el) => el.dataset.section ?? "");
}

/** The folds stored in this browser under a page's key — Profile's unless named. */
function stored(key = "wh-profile-folded"): unknown {
  const raw = localStorage.getItem(key);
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

/** PROFILE MAY BE MOUNTED AGAIN IN PLACE — as leaving the page and coming back does — by a button above it. */
function Remountable({ withSettingsAgents = false }: { withSettingsAgents?: boolean }) {
  const [round, setRound] = useState(0);

  return (
    <>
      <Button size="xs" variant="outline" mb="card" data-testid="story-remount" onClick={() => setRound((r) => r + 1)}>
        Mount Again
      </Button>
      <ProfilePage key={`profile-${round}`} />
      {/* Settings' own Agen AI section (Gudang Cabang's, read by no agent) — a fold under Settings' key. */}
      {withSettingsAgents && <TeamAgentsCard key={`settings-${round}`} teamId={14n} />}
    </>
  );
}

// A picture for the layout stories: Ani's avatar, drawn inline so no network is needed.
const PICTURE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#fda4af"/><stop offset="1" stop-color="#6366f1"/></linearGradient></defs>' +
      '<rect width="96" height="96" fill="url(#g)"/><circle cx="48" cy="38" r="17" fill="#fff7ed"/>' +
      '<path d="M16 96c4-22 18-32 32-32s28 10 32 32z" fill="#fff7ed"/></svg>',
  );

/** Ani with a picture; the returned function takes it away again. */
function aniHasAPicture() {
  const ani = userStub.profileDetail().user;
  if (!ani) {
    return undefined;
  }
  const before = ani.avatarUrl;
  ani.avatarUrl = PICTURE;

  return () => {
    ani.avatarUrl = before;
  };
}

/** Nothing inside a section runs past the phone's right edge (nothing-runs-past-a-phones-edge). */
async function nothingPastTheEdge(canvasElement: HTMLElement) {
  const past = Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-section] *")).filter(
    (el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > window.innerWidth + 0.5,
  );
  await expect(past.map((el) => el.dataset.testid ?? el.tagName)).toEqual([]);
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
}

/** Data diri on a desktop canvas: the picture BESIDE the column of fields, each about 560px at most, Simpan at the right. */
async function detailsBesideThePicture(canvas: ReturnType<typeof within>) {
  const card = canvas.getByTestId("profile-details").getBoundingClientRect();
  const picture = canvas.getByTestId("profile-picture").getBoundingClientRect();
  const signedIn = canvas.getByTestId("profile-username").getBoundingClientRect();

  for (const field of ["profile-name", "profile-email", "profile-phone"]) {
    const box = canvas.getByTestId(field).getBoundingClientRect();
    await expect(box.width).toBeLessThanOrEqual(560);
    await expect(box.width).toBeGreaterThan(300);
    // Beside the picture: to its right.
    await expect(box.left).toBeGreaterThan(picture.right);
  }
  // On the same band: "Masuk sebagai" starts above the picture's foot.
  await expect(signedIn.left).toBeGreaterThan(picture.right);
  await expect(signedIn.top).toBeLessThan(picture.bottom);

  // Simpan at its own width at the section's right end — its padding (24px) from the card's right edge.
  const save = canvas.getByTestId("save-profile").getBoundingClientRect();
  await expect(save.width).toBeLessThan(200);
  await expect(Math.abs(card.right - 24 - save.right)).toBeLessThan(1.5);
  return card;
}

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

/** The form shows what is stored — the name, and the email and phone no other screen reads back to her. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("profile-email")).toHaveValue("ani@example.test");
    await expect(canvas.getByTestId("profile-phone")).toHaveValue(STORED_PHONE);
  },
};

export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
  },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

/** A name-only save keeps the email and the phone — the phone is where a forgotten password's code goes. */
export const ANameOnlySaveKeepsEmailAndPhone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const name = canvas.getByTestId("profile-name");
    await userEvent.clear(name);
    await userEvent.type(name, "Ani R", { delay: 40 });
    await userEvent.click(canvas.getByTestId("save-profile"));

    await waitFor(() => expect(userStub.profileDetail().user?.name).toBe("Ani R"));

    const stored = userStub.profileDetail().user;
    await expect(stored?.email).toBe("ani@example.test");
    await expect(stored?.phoneNumber).toBe(STORED_PHONE);

    // The form still shows them after the save.
    await expect(canvas.getByTestId("profile-email")).toHaveValue("ani@example.test");
    await expect(canvas.getByTestId("profile-phone")).toHaveValue(STORED_PHONE);
  },
};

/** Simpan sends ONLY what changed — the email and the phone are absent from a name-only save's request. */
export const SimpanSendsOnlyWhatChanged: Story = {
  name: "Simpan sends only what changed",
  beforeEach: () => {
    const spy = spyOn(userClient, "updateProfile");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const name = canvas.getByTestId("profile-name");
    await userEvent.clear(name);
    await userEvent.type(name, "Ani S", { delay: 40 });
    await userEvent.click(canvas.getByTestId("save-profile"));

    await waitFor(() => expect(callsOf(userClient.updateProfile)).toBe(1));
    const req = (userClient.updateProfile as unknown as { mock: { calls: [Record<string, unknown>][] } }).mock.calls[0]![0];
    await expect(req.name).toBe("Ani S");
    await expect(req.email).toBeUndefined();
    await expect(req.phoneNumber).toBeUndefined();
  },
};

// A story-only control standing in for "something made the profile stale" — it invalidates the `users` cache, as a
// write to a person does, so ProfileDetail answers again under the open form.
function StoryReread() {
  const client = useQueryClient();

  return (
    <Button size="xs" mt="4" data-testid="story-reread" onClick={() => void client.invalidateQueries({ queryKey: ["users"] })}>
      Read the profile again
    </Button>
  );
}

/** How many times a spied client method has been called so far. */
function callsOf(method: unknown): number {
  return (method as { mock: { calls: unknown[] } }).mock.calls.length;
}

/**
 * A RE-READ NEVER OVERWRITES WHAT IS BEING TYPED (#122, useSeedOnce). ProfileDetail is a query now, always fresh: it
 * answers again under the open form — and the name and phone being typed stay exactly as typed.
 */
export const ARereadKeepsWhatWasTyped: Story = {
  name: "A re-read of the profile keeps what was typed",
  beforeEach: () => {
    const spy = spyOn(userClient, "profileDetail");

    return () => spy.mockRestore();
  },
  render: () => (
    <>
      <ProfilePage />
      <StoryReread />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const name = canvas.getByTestId("profile-name");
    await userEvent.clear(name);
    await userEvent.type(name, "Ani Baru", { delay: 40 });
    const phone = canvas.getByTestId("profile-phone");
    await userEvent.clear(phone);
    await userEvent.type(phone, "08123", { delay: 40 });

    await userEvent.click(canvas.getByTestId("story-reread"));
    await waitFor(() => expect(callsOf(userClient.profileDetail)).toBe(2));
    // The answer is in: give it a render to land on the form.
    await new Promise((resolve) => setTimeout(resolve, 200));

    await expect(canvas.getByTestId("profile-name")).toHaveValue("Ani Baru");
    await expect(canvas.getByTestId("profile-phone")).toHaveValue("08123");
  },
};

// ── The sections fold ────────────────────────────────────────────────────────────────────────────

/**
 * EVERY SECTION OPEN ON ARRIVAL — Data diri, Kata sandi in that order, each title bar open with its icon, its title and its
 * chevron, and what each holds showing. No Agen AI section — it moved to the Agen AI (MCP) app's page.
 */
export const EverySectionStartsOpen: Story = {
  name: "Every section open on arrival",
  play: async ({ canvasElement }) => {
    const canvas = await drawn(canvasElement);

    await expect(sectionsOn(canvasElement)).toEqual(SECTIONS);
    for (const key of SECTIONS) {
      await titleBarIsWhole(canvas, key);
      await expect(canvas.getByTestId(SECTION[key]!.toggle)).toHaveAttribute("aria-expanded", "true");
      await expect(canvas.getByTestId(SECTION[key]!.card)).toHaveAttribute("data-state", "open");
    }
    await expect(canvas.getByTestId("profile-picture")).toBeVisible();
    await expect(canvas.getByTestId("change-picture")).toBeVisible();
    await expect(canvas.getByTestId("profile-username")).toBeVisible();
    await expect(canvas.getByTestId("save-profile")).toBeVisible();
    await expect(canvas.getByTestId("open-change-password")).toBeVisible();
    await expect(stored()).toBeNull();

    // Agen AI moved to the Agen AI (MCP) app's page: no section, no URL, no link left behind.
    await expect(canvas.queryByTestId("profile-agents")).toBeNull();
    await expect(canvas.queryByTestId("profile-fold-agents")).toBeNull();
    await expect(canvas.queryByText("AI Agents")).toBeNull();
  },
};

/**
 * A CLICK ON A TITLE FOLDS IT, AND IT STAYS FOLDED — Kata sandi folded is its title bar alone (icon, title, chevron), the
 * fold is stored in this browser, and Profile mounted again (leaving and coming back) opens it folded.
 */
export const AFoldIsRemembered: Story = {
  name: "A fold, remembered after a remount",
  render: () => <Remountable />,
  play: async ({ canvasElement }) => {
    const canvas = await drawn(canvasElement);

    await userEvent.click(canvas.getByTestId(SECTION.password!.toggle));

    await waitFor(() => expect(canvas.getByTestId("open-change-password")).not.toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId(SECTION.password!.toggle)).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.getByTestId("profile-password")).toHaveAttribute("data-state", "closed");
    await titleBarIsWhole(canvas, "password");
    await expect(stored()).toEqual(["password"]);

    await userEvent.click(canvas.getByTestId("story-remount"));
    await waitFor(() => expect(canvas.getByTestId("profile-name")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId(SECTION.password!.toggle)).toHaveAttribute("aria-expanded", "false"));
    await expect(canvas.getByTestId("open-change-password")).not.toBeVisible();
    await titleBarIsWhole(canvas, "password");
  },
};

/** A second click opens it again — its content back, and the browser forgets the fold. */
export const ASecondClickOpensIt: Story = {
  name: "A second click opens it",
  play: async ({ canvasElement }) => {
    const canvas = await drawn(canvasElement);
    const details = canvas.getByTestId(SECTION.details!.toggle);

    await userEvent.click(details);
    await waitFor(() => expect(canvas.getByTestId("profile-name")).not.toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("save-profile")).not.toBeVisible();

    await userEvent.click(details);
    await waitFor(() => expect(canvas.getByTestId("profile-name")).toBeVisible(), { timeout: 5000 });
    await expect(details).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByTestId("save-profile")).toBeVisible();
    // What was stored is still in the form — the content stayed mounted while folded.
    await expect(canvas.getByTestId("profile-phone")).toHaveValue(STORED_PHONE);
    await expect(stored()).toEqual([]);
  },
};

/** A fold in one section leaves the others open — and two folds are both kept. */
export const AFoldLeavesTheOthersOpen: Story = {
  name: "A fold leaves the others open",
  play: async ({ canvasElement }) => {
    const canvas = await drawn(canvasElement);

    await userEvent.click(canvas.getByTestId(SECTION.password!.toggle));
    await waitFor(() => expect(canvas.getByTestId("open-change-password")).not.toBeVisible(), { timeout: 5000 });

    await expect(canvas.getByTestId(SECTION.details!.toggle)).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByTestId("profile-name")).toBeVisible();

    await userEvent.click(canvas.getByTestId(SECTION.details!.toggle));
    await waitFor(() => expect(canvas.getByTestId("profile-name")).not.toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId(SECTION.password!.toggle)).toHaveAttribute("aria-expanded", "false");
    await expect(stored()).toEqual(["password", "details"]);
  },
};

/**
 * PROFILE AND SETTINGS FOLD APART — each under its own browser key: Settings' Agen AI folded leaves Profile's sections
 * open and Profile's store untouched, and Profile's Kata sandi folded leaves Settings' open, each after both are mounted
 * again. (Profile had an Agen AI section of the same key until it moved to the Agen AI (MCP) app's page.)
 */
export const ProfileAndSettingsFoldApart: Story = {
  name: "Profile and Settings fold apart",
  beforeEach: () => {
    localStorage.removeItem("wh-settings-folded");

    return () => localStorage.removeItem("wh-settings-folded");
  },
  render: () => <Remountable withSettingsAgents />,
  play: async ({ canvasElement }) => {
    const canvas = await drawn(canvasElement);
    await canvas.findByTestId("settings-agents-empty", {}, { timeout: 4000 });

    // Settings' Agen AI folded → Profile's sections stay open, Profile's store untouched.
    await userEvent.click(canvas.getByTestId("settings-fold-agents"));
    await waitFor(() => expect(canvas.getByTestId("settings-fold-agents")).toHaveAttribute("aria-expanded", "false"));
    await userEvent.click(canvas.getByTestId("story-remount"));
    await waitFor(() => expect(canvas.getByTestId("profile-name")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("settings-fold-agents")).toHaveAttribute("aria-expanded", "false"));
    for (const key of SECTIONS) {
      await expect(canvas.getByTestId(SECTION[key]!.toggle)).toHaveAttribute("aria-expanded", "true");
    }
    await expect(stored("wh-settings-folded")).toEqual(["agents"]);
    await expect(stored()).toBeNull();

    // Settings' opened again; Profile's Kata sandi folded → Settings' stays open.
    await userEvent.click(canvas.getByTestId("settings-fold-agents"));
    await userEvent.click(canvas.getByTestId(SECTION.password!.toggle));
    await waitFor(() => expect(canvas.getByTestId("open-change-password")).not.toBeVisible(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("story-remount"));
    await waitFor(() => expect(canvas.getByTestId("profile-name")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId(SECTION.password!.toggle)).toHaveAttribute("aria-expanded", "false"));
    await expect(canvas.getByTestId("settings-fold-agents")).toHaveAttribute("aria-expanded", "true");
    await expect(stored()).toEqual(["password"]);
    await expect(stored("wh-settings-folded")).toEqual([]);
  },
};

// ── The layout ───────────────────────────────────────────────────────────────────────────────────

/**
 * FULL WIDTH ON A 1440 SCREEN (profile-is-laid-out-as-settings) — the sections span the canvas (no 448px column); Data
 * diri has the picture BESIDE "Masuk sebagai" and the three fields, each about 560px at most; Simpan at its own width at
 * the section's right end, as Ganti kata sandi.
 */
export const FullWidthOnA1440Screen: Story = {
  name: "Full width on a 1440 screen",
  globals: { viewport: { value: "canvas1440" } },
  beforeEach: aniHasAPicture,
  play: async ({ canvasElement }) => {
    const canvas = await drawn(canvasElement);
    await expect(window.innerWidth).toBe(1182);

    const card = await detailsBesideThePicture(canvas);
    // The canvas less the page gutter on each side (20px) — no 448px column any more.
    await expect(card.width).toBeGreaterThan(1100);
    await expect(canvas.getByTestId("profile-page").getBoundingClientRect().width).toBeGreaterThan(1100);

    const password = canvas.getByTestId("profile-password").getBoundingClientRect();
    const change = canvas.getByTestId("open-change-password").getBoundingClientRect();
    await expect(change.width).toBeLessThan(250);
    await expect(Math.abs(password.right - 24 - change.right)).toBeLessThan(1.5);
  },
};

/** A 1280 screen's narrower canvas: still the picture beside the fields, each kept readable, Simpan at the right. */
export const OnA1280Screen: Story = {
  name: "On a 1280 screen",
  globals: { viewport: { value: "canvas1280" } },
  beforeEach: aniHasAPicture,
  play: async ({ canvasElement }) => {
    const canvas = await drawn(canvasElement);
    await expect(window.innerWidth).toBe(1022);

    const card = await detailsBesideThePicture(canvas);
    await expect(card.width).toBeGreaterThan(960);
  },
};

/** A 390 PHONE: one column — the picture over the fields — and nothing past the edge; the card pads 16px. */
export const OnA390Phone: Story = {
  name: "Phone 390 · one column, nothing past the edge",
  globals: { viewport: { value: "phone390" }, locale: "id" },
  beforeEach: aniHasAPicture,
  play: async ({ canvasElement }) => {
    const canvas = await drawn(canvasElement);
    await expect(window.innerWidth).toBe(390);

    const picture = canvas.getByTestId("profile-picture").getBoundingClientRect();
    await expect(canvas.getByTestId("profile-username").getBoundingClientRect().top).toBeGreaterThanOrEqual(picture.bottom);
    await titleBarIsWhole(canvas, "details", "Data diri");
    await nothingPastTheEdge(canvasElement);
    // a-phone-card-is-padded-less: a phone's card pads 16px.
    const body = canvas.getByTestId("profile-details").querySelector<HTMLElement>("[class*=card__body]");
    await expect(body ? getComputedStyle(body).paddingLeft : "").toBe("16px");
  },
};

/** The narrowest phone (320): nothing past the edge, and a section folds the same way. */
export const OnA320PhoneASectionFolds: Story = {
  name: "Phone 320 · a section folds, nothing past the edge",
  globals: { viewport: { value: "phone320" }, locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await drawn(canvasElement);
    await expect(window.innerWidth).toBe(320);

    await nothingPastTheEdge(canvasElement);

    await userEvent.click(canvas.getByTestId(SECTION.details!.toggle));
    await waitFor(() => expect(canvas.getByTestId("profile-name")).not.toBeVisible(), { timeout: 5000 });
    await titleBarIsWhole(canvas, "details", "Data diri");
    await expect(stored()).toEqual(["details"]);
  },
};
