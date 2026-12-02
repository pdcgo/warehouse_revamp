import { create } from "@bufbuild/protobuf";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { warehouseInfoClient } from "../../../api/clients";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import {
  WarehouseClosureAddResponseSchema,
  WarehouseClosureDeleteResponseSchema,
  WarehouseInfoDetailResponseSchema,
  WarehouseInfoUpdateResponseSchema,
  Weekday,
} from "../../../gen/warehouse/warehouse/v1/warehouse_info_pb";
import { jakartaToday } from "../../../lib/jakartaDay";
import { SETTINGS_FOLDED_KEY } from "../components/settingsFolds";
import { SettingsPage } from "../index";

// THE SETTINGS PAGE'S STORY KIT (stories-are-grouped-by-the-part-of-the-screen) — the meta every part file spreads (bar
// its title, written in each file), the warehouse profile's spies, and the helpers the parts share.
//
// A WAREHOUSE'S OWN SETTINGS (the-warehouse-sets-its-own-hours-in-settings) — its Owner and Admin set the receiving
// hours, the operating hours, the closures and the location here, with the editors root's Teams → Edit warehouse uses;
// Staff get no editor. While the receiving hours are NOT SET the card says so first: a warehouse with none is not
// closed, so a seller's order shows it no warning (a-warehouse-with-no-hours-is-not-closed).
//
// The profile is served by spies (warehouseInfoStub answers an empty one and has no writes): Gudang Pusat (11) starts
// with NO hours, no location and no closures — a story's own `beforeEach` gives it hours — and every write lands in
// `profile`, so the re-read after a save answers what was saved.
//
// EVERY SECTION STARTS OPEN (settings-sections-start-open-and-remember-a-fold), and a fold is remembered in the browser,
// which the runner shares between stories — so the meta forgets every fold before each story, as a fresh browser would.

export const WAREHOUSE = 11n;
/** Toko Anggrek — a selling team (.storybook/teamCodeStub.ts: SL-03). */
export const ANGGREK = 15n;

export interface DayInit {
  weekday: Weekday;
  open: boolean;
  openTime: string;
  closeTime: string;
}

interface ClosureInit {
  id: bigint;
  warehouseId: bigint;
  firstDay: string;
  lastDay: string;
  reason: string;
}

interface Profile {
  location: string;
  operatingHours: DayInit[];
  receivingHours: DayInit[];
  closures: ClosureInit[];
}

let profile: Profile = noHours();
let nextClosureId = 10n;

export function noHours(): Profile {
  return { location: "", operatingHours: [], receivingHours: [], closures: [] };
}

/** Sets the profile the spies serve — a story's own `beforeEach`. */
export function setProfile(next: Profile) {
  profile = next;
}

/** The decisions' own grid: Mon–Sat 08:00–17:00, closed Sunday. */
export function monToSat(): DayInit[] {
  const days = [Weekday.MONDAY, Weekday.TUESDAY, Weekday.WEDNESDAY, Weekday.THURSDAY, Weekday.FRIDAY, Weekday.SATURDAY];

  return [
    ...days.map((weekday) => ({ weekday, open: true, openTime: "08:00", closeTime: "17:00" })),
    { weekday: Weekday.SUNDAY, open: false, openTime: "", closeTime: "" },
  ];
}

export function withHours() {
  profile = { ...noHours(), location: "Jl. Gudang 1, Bekasi", receivingHours: monToSat(), operatingHours: monToSat() };
}

function answer() {
  return create(WarehouseInfoDetailResponseSchema, { info: { teamId: WAREHOUSE, ...profile } });
}

/** Forgets every fold — the browser as on a first visit. */
export function forgetFolds() {
  localStorage.removeItem(SETTINGS_FOLDED_KEY);
}

/** How many times a spied client method has been called so far. */
export function callsOf(method: unknown): number {
  return (method as { mock: { calls: unknown[] } }).mock.calls.length;
}

/** The last request a spied client method was called with. */
export function lastCall<T>(method: unknown): T {
  const calls = (method as { mock: { calls: T[][] } }).mock.calls;
  return calls[calls.length - 1]![0]!;
}

/** Jakarta's today, yyyy-mm-dd — the day a day's DatePicker marks and opens on (its calendar is Jakarta's, #167). */
export function todayIso(): string {
  return jakartaToday();
}

/** The hours card loaded: its form seeded from the one read of the profile. */
export async function hoursLoaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("settings-warehouse-location")).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("receiving-hours")).toBeVisible());
  return canvas;
}

/** A Settings page drawn far enough to judge what is NOT on it: the team name card, and the fee card of a warehouse. */
export async function settingsDrawn(canvasElement: HTMLElement, warehouse = true) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("settings-team-name")).toBeVisible(), { timeout: 5000 });
  if (warehouse) {
    await waitFor(() => expect(canvas.getByTestId("settings-warehouse-fee")).toBeVisible(), { timeout: 5000 });
  }
  // Long enough for a card mounted after the page to have drawn.
  await new Promise((resolve) => setTimeout(resolve, 300));
  return canvas;
}

/** The meta every Settings story file spreads — each writes its own `title` beside it. */
export const settingsMeta = {
  component: SettingsPage,
  parameters: {
    signedIn: true,
    // The narrowest phone nothing may run past (nothing-runs-past-a-phones-edge) — a story-file viewport, merged with
    // the workbench's own by the runner.
    // The two desktop canvases beside the 258px sidebar, with the page story's own 20px gutter a side: a 1440 screen
    // leaves 1142px for the page, a 1280 screen 982px (settings-is-full-width-sections-that-fold).
    viewport: {
      options: {
        phone320: { name: "Phone 320", styles: { width: "320px", height: "720px" }, type: "mobile" },
        canvas1440: { name: "Canvas of a 1440 screen", styles: { width: "1182px", height: "900px" }, type: "desktop" },
        canvas1280: { name: "Canvas of a 1280 screen", styles: { width: "1022px", height: "800px" }, type: "desktop" },
      },
    },
  },
  beforeEach: () => {
    asTeam(WAREHOUSE)();
    asRole(Role.WAREHOUSE_OWNER)();
    forgetFolds();
    profile = noHours();
    nextClosureId = 10n;

    const detail = spyOn(warehouseInfoClient, "warehouseInfoDetail").mockImplementation(async () => answer());
    const update = spyOn(warehouseInfoClient, "warehouseInfoUpdate").mockImplementation(async (req) => {
      profile = {
        ...profile,
        location: req.location ?? "",
        operatingHours: (req.operatingHours ?? []) as DayInit[],
        receivingHours: (req.receivingHours ?? []) as DayInit[],
      };
      return create(WarehouseInfoUpdateResponseSchema, { info: { teamId: WAREHOUSE, ...profile } });
    });
    const add = spyOn(warehouseInfoClient, "warehouseClosureAdd").mockImplementation(async (req) => {
      const closure = {
        id: nextClosureId++,
        warehouseId: WAREHOUSE,
        firstDay: req.firstDay ?? "",
        lastDay: req.lastDay ?? "",
        reason: req.reason ?? "",
      };
      profile = { ...profile, closures: [...profile.closures, closure] };
      return create(WarehouseClosureAddResponseSchema, { closure });
    });
    const remove = spyOn(warehouseInfoClient, "warehouseClosureDelete").mockImplementation(async (req) => {
      profile = { ...profile, closures: profile.closures.filter((c) => c.id !== req.closureId) };
      return create(WarehouseClosureDeleteResponseSchema, {});
    });

    return () => {
      detail.mockRestore();
      update.mockRestore();
      add.mockRestore();
      remove.mockRestore();
      forgetFolds();
    };
  },
};
