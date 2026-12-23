import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { warehouseInfoClient } from "../../../api/clients";
import { userEvent } from "../../../lib/userEventStory";
import { SettingsPage } from "../index";
import { WAREHOUSE, callsOf, hoursLoaded, lastCall, noHours, setProfile, settingsMeta, todayIso } from "./kit";

// SETTINGS — HARI TUTUP (a-warehouse-records-its-holidays): one-off closures, added and deleted from Settings through the
// very ClosuresEditor Edit warehouse shows — drawn `bare` inside Settings' own section, which folds on its own.

const meta = {
  ...settingsMeta,
  title: "Pages/Every Team/Settings/Closures",
  component: SettingsPage,
} satisfies Meta<typeof SettingsPage>;

export default meta;
type Story = StoryObj<typeof meta>;


/** A holiday recorded from Settings — through the very ClosuresEditor Edit warehouse shows — is listed. */
export const AClosureAddedIsListed: Story = {
  name: "A closure added is listed",
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);
    const day = todayIso();

    // The calendar opens on this month, so today's cell is on it (the DatePicker stories' way of picking a day).
    const visible = (el: Element) => (el as HTMLElement).offsetParent !== null;
    for (const field of ["closure-first-day", "closure-last-day"]) {
      await userEvent.click(canvas.getByTestId(field));
      const content = await screen.findByTestId(`${field}-content`, {}, { timeout: 5000 });
      await waitFor(() => expect(content).toBeVisible());
      const cell = await waitFor(() => {
        const found = Array.from(
          content.querySelectorAll<HTMLElement>(`[data-part="table-cell-trigger"][data-value="${day}"]`),
        ).find((el) => visible(el) && !el.hasAttribute("data-outside-range"));
        expect(found).toBeDefined();
        return found!;
      });
      await userEvent.click(cell);
      await waitFor(() => expect(content).not.toBeVisible());
    }

    await fillIn(canvas.getByTestId("closure-reason"), "Idul Fitri");
    await userEvent.click(canvas.getByTestId("closure-add"));

    await waitFor(() => expect(canvas.getByTestId("warehouse-closure-10")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("warehouse-closure-10")).toHaveTextContent("Idul Fitri");
    const sent = lastCall<{ teamId: bigint; firstDay: string; lastDay: string }>(warehouseInfoClient.warehouseClosureAdd);
    await expect(sent).toMatchObject({ teamId: WAREHOUSE, firstDay: day, lastDay: day });
  },
};

/** A listed closure deleted from Settings is gone. */
export const AClosureDeletedIsGone: Story = {
  name: "A closure deleted is gone",
  beforeEach: () => {
    setProfile({
      ...noHours(),
      closures: [{ id: 1n, warehouseId: WAREHOUSE, firstDay: "2027-03-30", lastDay: "2027-04-06", reason: "Idul Fitri" }],
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = await hoursLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("warehouse-closure-1")).toBeVisible(), { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("warehouse-closure-delete-1"));
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.queryByTestId("warehouse-closure-1")).toBeNull(), { timeout: 5000 });
    await expect(callsOf(warehouseInfoClient.warehouseClosureDelete)).toBe(1);
  },
};
