import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam, asRole } from "../../../../.storybook/sessionScenario";
import { warehouseInfoClient } from "../../../api/clients";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { Weekday } from "../../../gen/warehouse/warehouse/v1/warehouse_info_pb";
import { userEvent } from "../../../lib/userEventStory";
import { SettingsPage } from "../index";
import {
  WAREHOUSE,
  callsOf,
  hoursLoaded,
  lastCall,
  monToSat,
  noHours,
  setProfile,
  settingsDrawn,
  settingsMeta,
  withHours,
} from "./kit";
import type { DayInit } from "./kit";

// SETTINGS — JAM DAN LOKASI (the-warehouse-sets-its-own-hours-in-settings): the warehouse's location and its two weekly
// grids, set by its Owner and Admin with the editors Edit warehouse uses; the prompt while no receiving hours are set; who
// gets no editor; one read of the profile. The kit (./kit.tsx) serves Gudang Pusat (11) with no hours to start.

const meta = {
  ...settingsMeta,
  title: "Pages/Every Team/Settings/Hours",
  component: SettingsPage,
} satisfies Meta<typeof SettingsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An Admin, hours set: no prompt, and the grids and the address as stored. */
export const HoursSet: Story = {
  name: "Hours set — no prompt, the grids and the address as stored",
  beforeEach: () => {
    asRole(Role.WAREHOUSE_ADMIN)();
    withHours();
  },
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("settings-warehouse-location")).toHaveValue("Jl. Gudang 1, Bekasi"));
    await expect(canvas.queryByTestId("settings-warehouse-hours-prompt")).toBeNull();
    await expect(within(canvas.getByTestId("receiving-hours-open-1")).getByRole("checkbox")).toBeChecked();
    await expect(canvas.getByTestId("receiving-hours-from-1")).toHaveValue("08:00");
    await expect(canvas.getByTestId("receiving-hours-to-6")).toHaveValue("17:00");
    await expect(within(canvas.getByTestId("receiving-hours-open-7")).getByRole("checkbox")).not.toBeChecked();
    await expect(within(canvas.getByTestId("operating-hours-open-1")).getByRole("checkbox")).toBeChecked();
  },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

/**
 * ON A 320px PHONE THE HOURS FIT THE SCREEN (nothing-runs-past-a-phones-edge) — in Indonesian, the longer copy, with every
 * weekday open: the shared weekly grid wraps its times under the day there, so nothing runs past the screen's edge.
 */
export const OnAPhoneTheHoursFitTheScreen: Story = {
  name: "On a 320px phone the hours fit the screen, in Indonesian",
  globals: { viewport: { value: "phone320" }, locale: "id" },
  beforeEach: () => {
    withHours();
  },
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("receiving-hours-to-1")).toBeVisible());
    await expect(window.innerWidth).toBe(320);

    const past = Array.from(canvas.getByTestId("settings-warehouse-hours").querySelectorAll<HTMLElement>("*")).filter(
      (el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > window.innerWidth + 0.5,
    );
    await expect(past.map((el) => el.dataset.testid ?? el.tagName)).toEqual([]);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** Where each of a grid's rows ends, against its own column — a row past its column runs into the other grid. */
function rowsPastTheirColumn(canvasElement: HTMLElement): string[] {
  const past: string[] = [];
  for (const id of ["operating-hours", "receiving-hours"]) {
    const grid = canvasElement.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
    const column = grid.getBoundingClientRect();
    for (const row of Array.from(grid.children).slice(1)) {
      const parts = Array.from(row.children);
      if (parts[parts.length - 1]!.getBoundingClientRect().right > column.right + 0.5) past.push(`${id}: ${row.textContent}`);
    }
  }
  return past;
}

/**
 * THE TWO WEEKLY GRIDS SIT SIDE BY SIDE WHERE BOTH FIT WHOLE (settings-is-full-width-sections-that-fold) — in Indonesian,
 * the longer rows: side by side on a 1440 screen's canvas, every row inside its own column.
 */
export const TheGridsSitSideBySideOnA1440Screen: Story = {
  name: "The grids side by side on a 1440 screen",
  globals: { viewport: { value: "canvas1440" }, locale: "id" },
  beforeEach: () => {
    withHours();
  },
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("receiving-hours-to-1")).toBeVisible());
    await expect(window.innerWidth).toBe(1182);

    const operating = canvas.getByTestId("operating-hours").getBoundingClientRect();
    const receiving = canvas.getByTestId("receiving-hours").getBoundingClientRect();
    await expect(receiving.top).toBe(operating.top);
    await expect(receiving.left).toBeGreaterThan(operating.right);
    await expect(rowsPastTheirColumn(canvasElement)).toEqual([]);
  },
};

/** …and one under the other on a 1280 screen's canvas, where two Indonesian grids do not both fit whole. */
export const TheGridsStackOnA1280Screen: Story = {
  name: "The grids one under the other on a 1280 screen",
  globals: { viewport: { value: "canvas1280" }, locale: "id" },
  beforeEach: () => {
    withHours();
  },
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("receiving-hours-to-1")).toBeVisible());
    await expect(window.innerWidth).toBe(1022);

    const operating = canvas.getByTestId("operating-hours").getBoundingClientRect();
    const receiving = canvas.getByTestId("receiving-hours").getBoundingClientRect();
    await expect(receiving.top).toBeGreaterThanOrEqual(operating.bottom);
    await expect(rowsPastTheirColumn(canvasElement)).toEqual([]);
  },
};

/** A week closed EVERY day is not a schedule anyone means — still "not set", still prompted. */
export const AWeekClosedEveryDayIsNotSet: Story = {
  name: "A week closed every day is not set — the prompt stays",
  beforeEach: () => {
    setProfile({
      ...noHours(),
      receivingHours: monToSat().map((day) => ({ ...day, open: false, openTime: "", closeTime: "" })),
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("settings-warehouse-hours-prompt")).toBeVisible());
  },
};

/**
 * THE OWNER SETS THE RECEIVING HOURS — one WarehouseInfoUpdate carrying the grid and the address typed; the profile is
 * read again, and the prompt goes once the hours are stored. The form keeps what was typed.
 */
export const TheOwnerSetsTheReceivingHours: Story = {
  name: "The owner sets the receiving hours — saved, the prompt gone",
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("settings-warehouse-hours-prompt")).toBeVisible());

    await userEvent.click(within(canvas.getByTestId("receiving-hours-open-1")).getByRole("checkbox"));
    await waitFor(() => expect(canvas.getByTestId("receiving-hours-from-1")).toBeVisible());
    await userEvent.type(canvas.getByTestId("settings-warehouse-location"), "Jl. Baru 7", { delay: 30 });
    await userEvent.click(canvas.getByTestId("settings-warehouse-hours-save"));

    await waitFor(() => expect(callsOf(warehouseInfoClient.warehouseInfoUpdate)).toBe(1));
    const sent = lastCall<{ teamId: bigint; location: string; receivingHours: DayInit[] }>(
      warehouseInfoClient.warehouseInfoUpdate,
    );
    await expect(sent.teamId).toBe(WAREHOUSE);
    await expect(sent.location).toBe("Jl. Baru 7");
    await expect(sent.receivingHours.find((d) => d.weekday === Weekday.MONDAY)).toMatchObject({
      open: true,
      openTime: "09:00",
      closeTime: "17:00",
    });

    await waitFor(() => expect(canvas.queryByTestId("settings-warehouse-hours-prompt")).toBeNull(), { timeout: 5000 });
    await expect(callsOf(warehouseInfoClient.warehouseInfoDetail)).toBe(2);
    await expect(canvas.getByTestId("settings-warehouse-location")).toHaveValue("Jl. Baru 7");
    await expect(within(canvas.getByTestId("receiving-hours-open-1")).getByRole("checkbox")).toBeChecked();
  },
};

/** The Admin sets the operating hours — a day opened, sent whole with the receiving grid it did not touch. */
export const TheAdminSetsTheOperatingHours: Story = {
  name: "The admin sets the operating hours — sent with the stored receiving grid",
  beforeEach: () => {
    asRole(Role.WAREHOUSE_ADMIN)();
    withHours();
  },
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("settings-warehouse-location")).toHaveValue("Jl. Gudang 1, Bekasi"));

    await userEvent.click(within(canvas.getByTestId("operating-hours-open-7")).getByRole("checkbox"));
    await waitFor(() => expect(canvas.getByTestId("operating-hours-from-7")).toBeVisible());
    await userEvent.click(canvas.getByTestId("settings-warehouse-hours-save"));

    await waitFor(() => expect(callsOf(warehouseInfoClient.warehouseInfoUpdate)).toBe(1));
    const sent = lastCall<{ operatingHours: DayInit[]; receivingHours: DayInit[]; location: string }>(
      warehouseInfoClient.warehouseInfoUpdate,
    );
    await expect(sent.operatingHours.find((d) => d.weekday === Weekday.SUNDAY)?.open).toBe(true);
    await expect(sent.receivingHours.filter((d) => d.open)).toHaveLength(6);
    await expect(sent.location).toBe("Jl. Gudang 1, Bekasi");
  },
};

/** ONE WarehouseInfoDetail a load — the form, the prompt and the closures list all draw from it. */
export const ReadsTheProfileOnce: Story = {
  name: "Reads the warehouse's profile once — the form, the prompt and the closures from one read",
  play: async ({ canvasElement }) => {
    await hoursLoaded(canvasElement);
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(callsOf(warehouseInfoClient.warehouseInfoDetail)).toBe(1);
  },
};

/** Warehouse Staff: no hours editor, no prompt, no closures — and no read of the profile. The fee card is as before. */
export const StaffGetNoHoursEditor: Story = {
  name: "Staff get no hours editor",
  beforeEach: () => {
    asRole(Role.WAREHOUSE_STAFF)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await settingsDrawn(canvasElement);

    await expect(canvas.queryByTestId("settings-warehouse-hours")).toBeNull();
    await expect(canvas.queryByTestId("settings-warehouse-hours-prompt")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-closures")).toBeNull();
    await expect(callsOf(warehouseInfoClient.warehouseInfoDetail)).toBe(0);
  },
};

/** A monitor (the admin team reading a warehouse) writes nothing, so it gets no editor either. */
export const AMonitorGetsNoHoursEditor: Story = {
  name: "A monitor gets no hours editor",
  beforeEach: () => {
    asAdminTeam(Role.ADMIN_OWNER, [])();
  },
  play: async ({ canvasElement }) => {
    const canvas = await settingsDrawn(canvasElement);

    await expect(canvas.queryByTestId("settings-warehouse-hours")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-closures")).toBeNull();
  },
};

/** A selling team has no warehouse hours to set — not even for Root, whose role WarehouseInfoUpdate takes. */
export const ASellingTeamHasNoHours: Story = {
  name: "A selling team has no hours card",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.ROOT)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await settingsDrawn(canvasElement, false);
    await waitFor(() => expect(canvas.getByTestId("save-default-warehouse")).toBeVisible(), { timeout: 5000 });

    await expect(canvas.queryByTestId("settings-warehouse-hours")).toBeNull();
    await expect(canvas.queryByTestId("warehouse-closures")).toBeNull();
  },
};
