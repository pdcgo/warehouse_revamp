import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, waitFor, within } from "storybook/test";

import { warehouseInfoClient } from "../../../api/clients";
import { userEvent } from "../../../lib/userEventStory";
import { SettingsPage } from "../index";
import { WAREHOUSE, callsOf, hoursLoaded, lastCall, monToSat, settingsMeta } from "./kit";
import type { DayInit } from "./kit";

// SETTINGS — JAM DAN LOKASI, the `frontend` then of docs/acceptances/teams/warehouse_hours.md *set receiving hours*
// (the-warehouse-sets-its-own-hours-in-settings, a-warehouse-with-no-hours-is-not-closed): the warehouse's Owner, with no
// hours set, sets receiving Mon–Sat 08:00–17:00 and the *set your hours* prompt goes. Its sibling `frontend` then, 9
// (Staff get no hours editor), is Hours.stories.tsx's StaffGetNoHoursEditor. The kit (./kit.tsx) serves Gudang Pusat (11)
// with no hours to start, as its Owner, and the re-read after a save answers what was saved.

const meta = {
  ...settingsMeta,
  title: "Pages/Every Team/Settings/Hours acceptance",
  component: SettingsPage,
} satisfies Meta<typeof SettingsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The grid as "weekday open–close" lines, one per open day — what the owner set. */
function openDays(days: DayInit[]): string[] {
  return days.filter((d) => d.open).map((d) => `${d.weekday} ${d.openTime}–${d.closeTime}`);
}

/**
 * Acceptance warehouse_hours 3 — warehouse:owner, no hours set, sets receiving Mon–Sat 08:00–17:00: the prompt is gone
 * (the six days saved in one WarehouseInfoUpdate, the profile read again).
 */
export const WarehouseHours3OwnerSetsMonToSatThePromptGoes: Story = {
  name: "warehouse_hours 3 — the owner sets receiving Mon–Sat 08:00–17:00, the prompt gone",
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("settings-warehouse-hours-prompt")).toBeVisible());

    for (let day = 1; day <= 6; day++) {
      await userEvent.click(within(canvas.getByTestId(`receiving-hours-open-${day}`)).getByRole("checkbox"));
      await waitFor(() => expect(canvas.getByTestId(`receiving-hours-from-${day}`)).toBeVisible());
      fireEvent.change(canvas.getByTestId(`receiving-hours-from-${day}`), { target: { value: "08:00" } });
      fireEvent.change(canvas.getByTestId(`receiving-hours-to-${day}`), { target: { value: "17:00" } });
      await waitFor(() => expect(canvas.getByTestId(`receiving-hours-from-${day}`)).toHaveValue("08:00"));
    }
    await expect(within(canvas.getByTestId("receiving-hours-open-7")).getByRole("checkbox")).not.toBeChecked();

    await userEvent.click(canvas.getByTestId("settings-warehouse-hours-save"));

    await waitFor(() => expect(callsOf(warehouseInfoClient.warehouseInfoUpdate)).toBe(1));
    const sent = lastCall<{ teamId: bigint; receivingHours: DayInit[] }>(warehouseInfoClient.warehouseInfoUpdate);
    await expect(sent.teamId).toBe(WAREHOUSE);
    await expect(openDays(sent.receivingHours)).toEqual(openDays(monToSat()));

    await waitFor(() => expect(canvas.queryByTestId("settings-warehouse-hours-prompt")).toBeNull(), { timeout: 5000 });
  },
};
