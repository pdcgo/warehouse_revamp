import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { searchFor } from "../../../components/pickers/serverSearchStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { OPNAME_LIST_META, newCount, nothingActive } from "./kit";

// STOCK COUNTS — New Count, at Gudang Pusat (11) with no count under way: every rack, or what one team, one product or one
// rack narrows it to. The first story is docs/acceptances/inventory/opname.md's `frontend` given of *create opname* that
// the server refuses for an empty plan, as the given's `warehouse:owner` (backlog #196) — its rack B-02-1 (43) holds
// nothing, the seed's empty `Rack 3`. The rest are as its Admin.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/List/NewCount",
  ...OPNAME_LIST_META,
  beforeEach: nothingActive(Role.WAREHOUSE_ADMIN),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * opname.md 9 — `warehouse:owner` wants to check the shelves against the system (plan: one rack, Rack 3 · Rack 3 empty)
 * → cannot start, nothing to count.
 */
export const Opname9AnEmptyRackCannotStart: Story = {
  name: "opname.md 9 — an empty rack cannot start",
  beforeEach: nothingActive(Role.WAREHOUSE_OWNER),
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await newCount(canvasElement);
    await userEvent.click(dialog.getByTestId("opname-plan-placement"));

    // The rack picker renders inline, inside the dialog.
    await userEvent.click(dialog.getByTestId("opname-plan-rack"));
    const option = await dialog.findByTestId("rack-select-option-43", {}, { timeout: 5000 });
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await waitFor(() => expect(dialog.getByTestId("opname-new-session-submit")).toBeEnabled());
    await userEvent.click(dialog.getByTestId("opname-new-session-submit"));

    // Refused: the dialog stays, saying there is nothing to count — no count opened.
    await waitFor(() => expect(dialog.getByTestId("opname-new-session-error")).toHaveTextContent("nothing to count"), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId("at-session-detail")).toBeNull();
  },
};

// EVERY RACK, started at once: the dialog says what it locks, and the watch page opens on the new count.
export const EveryRack: Story = {
  name: "Every rack",
  play: async ({ canvasElement }) => {
    const { canvas, dialog, content } = await newCount(canvasElement);

    await expect(dialog.getByTestId("opname-new-session-lock")).toHaveTextContent("locked");
    // ON A DESKTOP IT IS A DIALOG, NOT A SHEET — its own height, well short of the window.
    await waitFor(() => expect(content.getBoundingClientRect().height).toBeLessThan(window.innerHeight * 0.8));
    await userEvent.click(dialog.getByTestId("opname-new-session-submit"));
    await canvas.findByTestId("at-session-detail");
  },
};

// A narrower plan needs what it is narrowed to — an empty one selects nothing.
export const NeedsItsTarget: Story = {
  name: "Needs its target",
  play: async ({ canvasElement }) => {
    const { dialog } = await newCount(canvasElement);

    await expect(dialog.getByTestId("opname-new-session-submit")).toBeEnabled();
    await userEvent.click(dialog.getByTestId("opname-plan-placement"));
    await waitFor(() => expect(dialog.getByTestId("opname-new-session-submit")).toBeDisabled());
  },
};

// A team plan: the team is picked inside the dialog — its list renders inline, so it takes the click.
export const OneTeam: Story = {
  name: "One team",
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await newCount(canvasElement);

    await userEvent.click(dialog.getByTestId("opname-plan-team"));
    await userEvent.click(await dialog.findByRole("combobox"));
    const option = await dialog.findByTestId("team-select-option-SL-01");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(dialog.getByTestId("opname-new-session-submit")).toBeEnabled());
    await userEvent.click(dialog.getByTestId("opname-new-session-submit"));
    await canvas.findByTestId("at-session-detail");
  },
};

// A product plan: the product is picked from what THIS warehouse holds or has held (a-warehouse-picks-only-what-it-has-held)
// — the warehouse Admin may not discover every team's catalogue, and a count counts what is here. "beras" finds Toko
// Melati's Beras, with its owner, and not Toko Anggrek's Beras Premium, which was never here; the count starts on it.
export const OneProduct: Story = {
  name: "One product",
  play: async ({ canvasElement }) => {
    const { canvas, dialog, content } = await newCount(canvasElement);

    await userEvent.click(dialog.getByTestId("opname-plan-product"));
    await waitFor(() => expect(dialog.getByTestId("opname-new-session-submit")).toBeDisabled());
    await expect(content).toHaveTextContent("Only products this warehouse holds or has held");

    const input = await dialog.findByRole("combobox");
    await userEvent.click(input);
    // The word, then its ANSWER — Beras alone — before any option is read: the picker opens on its first page
    // (a-product-picker-needs-no-two-letters), which holds Beras too, and the answer draws the list again with new nodes.
    await searchFor(input, "beras", () => dialog.getAllByRole("option"));
    const option = () => dialog.getByTestId("product-select-option-SKU-BERAS-5K");
    await expect(dialog.getAllByRole("option")).toHaveLength(1);
    await waitFor(() => expect(option()).toBeVisible());
    await expect(option()).toHaveTextContent("Toko Melati");
    await expect(dialog.queryByTestId("product-select-option-SL-03-ANG-039")).toBeNull();
    await userEvent.click(option());

    await waitFor(() => expect(dialog.getByTestId("opname-new-session-submit")).toBeEnabled());
    await userEvent.click(dialog.getByTestId("opname-new-session-submit"));
    await canvas.findByTestId("at-session-detail");
  },
};

// ON A PHONE it is a drawer at the screen's foot, its two buttons equal halves.
export const Phone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const { dialog, content } = await newCount(canvasElement);

    await waitFor(() => expect(Math.round(content.getBoundingClientRect().bottom)).toBe(window.innerHeight));
    const cancel = dialog.getByTestId("opname-new-session-cancel").getBoundingClientRect();
    const submit = dialog.getByTestId("opname-new-session-submit").getBoundingClientRect();
    await expect(Math.abs(cancel.width - submit.width)).toBeLessThanOrEqual(1);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
