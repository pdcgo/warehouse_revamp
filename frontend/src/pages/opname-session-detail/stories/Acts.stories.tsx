import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { layerHears } from "../../../components/chrome/layerStory";
import { dialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import { At21, OPNAME_DETAIL_META, loaded } from "./kit";

// STOCK COUNT DETAIL — the count's acts: Count and Finalize, the next step filled, and Cancel Count.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Detail/Acts",
  ...OPNAME_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// EVERY ROW OF #21 IS COUNTED: Finalize is the filled button, and nothing says what is left.
export const ReadyToFinalize: Story = {
  name: "Ready to finalize",
  render: () => <At21 />,
  beforeEach: asTeam(14n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "2101");

    await expect(canvas.getByTestId("opname-detail-finalize")).toBeEnabled();
    await expect(canvas.queryByTestId("opname-detail-finalize-wait")).toBeNull();
  },
};

// …and it opens the finalize page.
export const OpensFinalize: Story = {
  name: "Finalize opens its page",
  render: () => <At21 />,
  beforeEach: asTeam(14n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "2101");

    await userEvent.click(canvas.getByTestId("opname-detail-finalize"));
    await canvas.findByTestId("at-session-finalize");
  },
};

// CANCEL NAMES THE COUNT AND ITS STATUS MOVE (an-act-names-its-record-and-its-status-move), and a cancelled count has no
// acts left (an-abandoned-count-waits-for-the-admin).
export const CancelCount: Story = {
  name: "Cancel",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-detail-cancel"));
    const dialog = await screen.findByRole("alertdialog");
    await layerHears(dialog);
    await expect(within(dialog).getByTestId("opname-cancel-identity")).toHaveTextContent("Count #15");
    await expect(within(dialog).getByTestId("opname-cancel-status-from")).toHaveTextContent("Active");
    await expect(within(dialog).getByTestId("opname-cancel-status-to")).toHaveTextContent("Cancelled");
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    await toastSays("Count #15 cancelled");
    await waitFor(() => expect(canvas.queryByTestId("opname-detail-cancel")).toBeNull());
    await expect(canvas.queryByTestId("opname-detail-count")).toBeNull();
  },
};

/** ON A PHONE THE FOOT'S ⋯ › CANCEL OPENS A DRAWER AND GIVES THE FOCUS BACK TO THE ⋯ — every time (#246). */
export const PhoneCancel: Story = {
  name: "Cancel on a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dots = canvas.getByTestId("opname-detail-menu");

    await dialogGivesTheFocusBack(dots, "opname-detail-menu-sheet", "opname-detail-cancel", { sheetDots: dots });
  },
};
