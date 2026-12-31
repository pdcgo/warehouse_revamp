import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor } from "storybook/test";

import { moveTheClock } from "../../../../.storybook/heldClock";
import { customShipmentClient } from "../../../api/clients";
import { formatUnixDateTime } from "../../../lib/datetime";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, loaded } from "./kit";

// THE ROWS OF THE TEAM'S LIST — what a cell says, what a row opens. Its acts: RowMenu.stories.tsx; its tags: Tags.stories.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/List/Rows",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A PARCEL ASKED FOR PAST THE 6-MONTH LINE drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and its cell gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027. The
// fixtures are dated when their module loads, on the real clock, so the story sets the two it reads itself, as the list
// answers them: 801 was asked for on 14 Jun 2026 at 09:10 WIB, past the line; 802 on 30 Dec at 10:00, inside it.
const ASKED_IN_JUNE = BigInt(Date.parse("2026-06-14T02:10:00Z") / 1000);
const ASKED_LAST_WEEK = BigInt(Date.parse("2026-12-30T03:00:00Z") / 1000);

/** June's parcel reads `14 Jun 2026`, its full moment on hover; last week's reads `30 Dec 10:00`, nothing on hover. */
export const AnOldParcelGivesItsClockOnHover: Story = {
  name: "A parcel past 6 months — its year, the clock on hover",
  beforeEach: () => {
    const realClock = moveTheClock("2027-01-02T03:00:00Z");
    const real = customShipmentClient.customShipmentList;
    const spy = spyOn(customShipmentClient, "customShipmentList").mockImplementation(async (req, options) => {
      const res = await real(req, options);
      for (const s of res.customShipments) {
        if (s.id === 801n) s.createdAtUnix = ASKED_IN_JUNE;
        if (s.id === 802n) s.createdAtUnix = ASKED_LAST_WEEK;
      }

      return res;
    });

    return () => {
      spy.mockRestore();
      realClock();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const old = canvas.getByTestId("custom-shipment-when-801");
    await expect(old).toHaveTextContent(/^14 Jun 2026$/);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(ASKED_IN_JUNE));
    await expect(formatUnixDateTime(ASKED_IN_JUNE)).toMatch(/09:10/);

    const recent = canvas.getByTestId("custom-shipment-when-802");
    await expect(recent).toHaveTextContent(/^30 Dec 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};

// Paket Baru opens the form; a row opens its parcel.
export const NewParcelAndARowOpen: Story = {
  name: "New parcel and a row open",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-row-804"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-page")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("custom-shipment-back"));

    await userEvent.click(await canvas.findByTestId("open-create-custom-shipment"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form")).toBeVisible(), { timeout: 5000 });
  },
};
