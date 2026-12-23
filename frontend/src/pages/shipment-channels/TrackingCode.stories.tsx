import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { shipmentChannels } from "../../../.storybook/fixtures";
import { DESKTOP, PHONE, TAG_VIEWPORTS } from "../../../.storybook/restockTagKit";
import { trackingLinksForStory } from "../../../.storybook/trackingLinkStub";
import { openRowSheet, pickRowMenuItem } from "../../components/chrome/rowMenuStory";
import { userEvent } from "../../lib/userEventStory";
import { ShipmentChannelsPage } from "./index";

// THE CHANNELS SCREEN — EACH COURIER'S BITESHIP CODE (an-orders-tracking-is-read-through-biteship, its *which courier*
// row; the look: the-biteship-tracking-design-is-accepted). Root keeps the code Biteship knows a courier by (`jne`,
// `gojek` for GoSend) — EMPTY = that courier's orders are not tracked in the app and keep the link only. The table has a
// *Tracking code* column after *Tracking link* (mono like Code, `—` when empty); the form a fifth, OPTIONAL field under
// the link — lower-cased as typed, refused (Save off) unless lower-case letters, digits and `_`; sent as
// `biteship_courier_code` by Create and Update, the value shown, so an emptied field clears it.
//
// Against the real stub: the couriers start with the codes shipment 00004 seeds (.storybook/shipmentTrackingStub.ts —
// jne, jnt, sicepat, the deleted pos).

const meta = {
  title: "Pages/Root/Shipping/Tracking code",
  component: ShipmentChannelsPage,
  parameters: { viewport: { options: TAG_VIEWPORTS } },
  globals: DESKTOP,
  beforeEach: () => trackingLinksForStory(),
} satisfies Meta<typeof ShipmentChannelsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const [jne, , sicepat] = shipmentChannels;

/** Opens the edit dialog of a channel — Ubah in the row's menu, from its ⋯ — and answers its Biteship code field. */
async function editCodeOf(canvasElement: HTMLElement, code: string) {
  const canvas = within(canvasElement);
  const row = await canvas.findByTestId(`shipment-channel-row-${code}`, {}, { timeout: 4000 });
  const menu = await openRowSheet(within(row).getByTestId(`shipment-channel-actions-${code}`), `shipment-channel-row-menu-${code}`);
  await pickRowMenuItem(menu, `edit-${code}`);
  const field = await screen.findByTestId("shipment-channel-biteship-code");
  await waitFor(() => expect(field).toBeVisible());
  return field;
}

/** THE COLUMN — each courier's code after the link, mono; the column headed *Tracking code*. */
export const TheCodesColumn: Story = {
  name: "The Tracking code column",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cell = await canvas.findByTestId(`shipment-channel-biteship-${jne!.code}`, {}, { timeout: 4000 });

    await expect(cell).toHaveTextContent(/^jne$/);
    await expect(getComputedStyle(cell).fontFamily).toMatch(/mono/i);
    await expect(canvas.getByTestId(`shipment-channel-biteship-${sicepat!.code}`)).toHaveTextContent(/^sicepat$/);
    const headers = [...canvasElement.querySelectorAll("thead th")].map((th) => th.textContent);
    await expect(headers.indexOf("Tracking code")).toBe(headers.indexOf("Tracking link") + 1);
  },
};

/** EDIT OPENS WITH THE CODE — JNE's `jne` in the fifth field, its hint, no required mark; Save is on. */
export const EditShowsTheCode: Story = {
  name: "Edit — the code in its field, with its hint",
  play: async ({ canvasElement }) => {
    const field = await editCodeOf(canvasElement, jne!.code);

    await expect(field).toHaveValue("jne");
    await expect(screen.getByTestId("shipment-channel-biteship-code-help")).toHaveTextContent(
      "Empty = this courier's orders are not tracked in the app",
    );
    await expect(field).not.toBeRequired();
    await expect(screen.getByTestId("shipment-channel-save")).toBeEnabled();
  },
};

/** A CODE THAT IS NOT BITESHIP'S SHAPE — lower-cased as typed, then refused for its `-`: the field says so, Save is off. */
export const RefusesACodeOfAnotherShape: Story = {
  name: "Refuses a code of another shape — fixed, Save is back",
  play: async ({ canvasElement }) => {
    const field = await editCodeOf(canvasElement, sicepat!.code);
    await userEvent.clear(field);
    await userEvent.type(field, "SICEPAT-REG", { delay: null });

    await expect(field).toHaveValue("sicepat-reg");
    await expect(await screen.findByTestId("shipment-channel-biteship-code-error")).toHaveTextContent(
      "Lower-case letters, digits and _ only",
    );
    await expect(screen.getByTestId("shipment-channel-save")).toBeDisabled();

    await userEvent.clear(field);
    await userEvent.type(field, "sicepat", { delay: null });
    await waitFor(() => expect(screen.queryByTestId("shipment-channel-biteship-code-error")).toBeNull());
    await expect(screen.getByTestId("shipment-channel-save")).toBeEnabled();
  },
};

/** CLEARING THE CODE — an emptied field saves: Update sends "", and the row reads `—` (that courier is not tracked). */
export const ClearsTheCode: Story = {
  name: "Clears the code — the row reads —",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await editCodeOf(canvasElement, sicepat!.code);
    await userEvent.clear(field);
    await userEvent.click(screen.getByTestId("shipment-channel-save"));

    await waitFor(() => expect(canvas.getByTestId(`shipment-channel-biteship-${sicepat!.code}`)).toHaveTextContent("—"));
    // The link is untouched by it.
    await expect(canvas.getByTestId(`shipment-channel-tracking-${jne!.code}`)).not.toHaveTextContent("—");
  },
};

/** A NEW CHANNEL WITH ITS CODE — Create sends it; the new row shows it. GoSend is `gojek` on Biteship. */
export const ANewChannelWithItsCode: Story = {
  name: "A new channel with its code",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("open-create-shipment-channel", {}, { timeout: 4000 }));
    const code = await screen.findByTestId("shipment-channel-code");
    await waitFor(() => expect(code).toBeVisible());
    await userEvent.type(code, "gosend", { delay: 30 });
    await userEvent.type(screen.getByTestId("shipment-channel-name"), "GoSend", { delay: 30 });
    await userEvent.type(screen.getByTestId("shipment-channel-biteship-code"), "gojek", { delay: 30 });
    await userEvent.click(screen.getByTestId("shipment-channel-save"));

    await waitFor(() => expect(canvas.getByTestId("shipment-channel-biteship-gosend")).toHaveTextContent(/^gojek$/));
  },
};

/** NO CODE IS FINE — the field is optional: a channel saves without one, and reads `—`. */
export const ACodeIsOptional: Story = {
  name: "A code is optional",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("open-create-shipment-channel", {}, { timeout: 4000 }));
    const code = await screen.findByTestId("shipment-channel-code");
    await waitFor(() => expect(code).toBeVisible());
    await userEvent.type(code, "lex", { delay: 30 });
    await userEvent.type(screen.getByTestId("shipment-channel-name"), "LEX ID", { delay: 30 });
    await expect(screen.getByTestId("shipment-channel-save")).toBeEnabled();
    await userEvent.click(screen.getByTestId("shipment-channel-save"));

    await waitFor(() => expect(canvas.getByTestId("shipment-channel-biteship-lex")).toHaveTextContent("—"));
  },
};

/** THE FORM ON A PHONE (390). Read-only (the picture). */
export const EditOnAPhone: Story = {
  name: "Edit — phone",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const field = await editCodeOf(canvasElement, jne!.code);
    await expect(field).toHaveValue("jne");
  },
};
