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

/** Monday..Saturday — the rows' `-open-<day>` / `-from-<day>` / `-to-<day>` numbers (the backend's Weekday 1..6). */
const MON_TO_SAT = [1, 2, 3, 4, 5, 6];

/**
 * Acceptance warehouse_hours 3 — warehouse:owner, no hours set, sets receiving Mon–Sat 08:00–17:00: the prompt is gone
 * (the six days saved in one WarehouseInfoUpdate, the profile read again).
 *
 * ONE wait per step, not two per day (#544): every `waitFor` costs a timer even when it passes at once, and on a busy
 * full run each timer waits behind the other story files — tick, wait, set, wait six times over took it past vitest's
 * 15 s on the e2e PC (#540's gate). So: the six days ticked, one wait for their time boxes; the twelve times set, one
 * wait reading all twelve back. With every timer 500 ms late (the late-timer probe of #537 / #540) the old rounds ran
 * out at 15 s and these take 11.5 s; they run out only past ~650 ms late, the old past ~430. Each tick is drawn before
 * the next click (React draws a discrete event's update before any timer runs), and a day lost would leave its time
 * boxes undrawn — red in the first wait.
 */
export const WarehouseHours3OwnerSetsMonToSatThePromptGoes: Story = {
  name: "warehouse_hours 3 — the owner sets receiving Mon–Sat 08:00–17:00, the prompt gone",
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("settings-warehouse-hours-prompt")).toBeVisible());

    for (const day of MON_TO_SAT) {
      await userEvent.click(within(canvas.getByTestId(`receiving-hours-open-${day}`)).getByRole("checkbox"));
    }
    await waitFor(() => {
      for (const day of MON_TO_SAT) {
        expect(canvas.getByTestId(`receiving-hours-from-${day}`)).toBeVisible();
      }
    });

    for (const day of MON_TO_SAT) {
      fireEvent.change(canvas.getByTestId(`receiving-hours-from-${day}`), { target: { value: "08:00" } });
      fireEvent.change(canvas.getByTestId(`receiving-hours-to-${day}`), { target: { value: "17:00" } });
    }
    await waitFor(() => {
      for (const day of MON_TO_SAT) {
        expect(canvas.getByTestId(`receiving-hours-from-${day}`)).toHaveValue("08:00");
        expect(canvas.getByTestId(`receiving-hours-to-${day}`)).toHaveValue("17:00");
      }
    });
    await expect(within(canvas.getByTestId("receiving-hours-open-7")).getByRole("checkbox")).not.toBeChecked();

    await userEvent.click(canvas.getByTestId("settings-warehouse-hours-save"));

    // Saved once and the profile read again — one wait for both.
    await waitFor(
      () => {
        expect(callsOf(warehouseInfoClient.warehouseInfoUpdate)).toBe(1);
        expect(canvas.queryByTestId("settings-warehouse-hours-prompt")).toBeNull();
      },
      { timeout: 5000 },
    );
    const sent = lastCall<{ teamId: bigint; receivingHours: DayInit[] }>(warehouseInfoClient.warehouseInfoUpdate);
    await expect(sent.teamId).toBe(WAREHOUSE);
    await expect(openDays(sent.receivingHours)).toEqual(openDays(monToSat()));
  },
};
