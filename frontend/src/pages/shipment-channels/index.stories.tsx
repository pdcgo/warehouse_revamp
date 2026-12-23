import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { shipmentChannels } from "../../../.storybook/fixtures";
import { LocationProbe, routedPage } from "../../../.storybook/pageStory";
import { formatUnixDate } from "../../lib/datetime";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../components/chrome/rowMenuStory";
import { userEvent } from "../../lib/userEventStory";
import { ShipmentChannelsPage } from "./index";

// ⚠ PROTOTYPE for design_accept — docs/business/shipment/context_decision.md.
//
// Root curates the courier catalogue. Every play() below is one recorded decision; the stub serves the
// same rules the server will (soft delete, restore, code uniqueness over deleted rows).

const [jne, , , pos] = shipmentChannels;

const meta = {
  title: "Pages/Root/Shipping",
  component: ShipmentChannelsPage,
  parameters: {},
} satisfies Meta<typeof ShipmentChannelsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

export const Default: Story = {};

// THE LAST CHANGE'S DAY IS JAKARTA'S (a-table-date-is-short-and-every-time-is-wib, backlog #169) — the stub's seed, 09:00
// WIB on 1 Sep, read through the app's WIB formatter. Before, the cell printed the browser's own
// `toLocaleDateString()`, in the browser's zone and format.
export const TheLastChangeIsJakartasDay: Story = {
  name: "Last change on Jakarta's day",
  play: async ({ canvasElement }) => {
    const row = await within(canvasElement).findByTestId(`shipment-channel-row-${jne!.code}`);

    await expect(row).toHaveTextContent(formatUnixDate(1_788_228_000n)); // 2026-09-01T09:00:00+07:00
  },
};

export const WithDeletedShown: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId(`shipment-channel-row-${jne!.code}`);
    await userEvent.click(canvas.getByText("Show deleted channels"));
    await canvas.findByTestId(`shipment-channel-row-${pos!.code}`);
  },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// a-deleted-channel-still-resolves-by-id: the management list hides deleted channels until asked —
// otherwise root could never find the one to restore.
export const DeletedChannelsAreHiddenUntilAsked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId(`shipment-channel-row-${jne!.code}`);
    await expect(canvas.queryByTestId(`shipment-channel-row-${pos!.code}`)).toBeNull();

    await userEvent.click(canvas.getByText("Show deleted channels"));

    const status = await canvas.findByTestId(`shipment-channel-status-${pos!.code}`);
    await expect(status).toHaveTextContent("Deleted");
  },
};

// THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — opened at a URL that shows deleted channels, the
// box is ticked and the deleted row is listed; a search is written back beside it.
const AtFilteredUrl = routedPage(
  [{ path: "/shipping", element: <><ShipmentChannelsPage /><LocationProbe /></> }],
  "/shipping?deleted=1",
);

export const FiltersLiveInTheUrl: Story = {
  parameters: { dataRouter: true },
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId(`shipment-channel-row-${pos!.code}`, {}, { timeout: 4000 });
    const location = canvas.getByTestId("location-search");

    const showDeleted = within(canvas.getByTestId("shipment-channel-show-deleted")).getByRole("checkbox", { hidden: true });
    await expect(showDeleted).toBeChecked();

    await userEvent.type(canvas.getByTestId("shipment-channel-search"), pos!.code, { delay: 40 });
    await waitFor(() => expect(location).toHaveTextContent(`q=${pos!.code}`));
    await expect(location).toHaveTextContent("deleted=1");
    await waitFor(() => expect(canvas.queryByTestId(`shipment-channel-row-${jne!.code}`)).toBeNull());
  },
};

// a-channel-is-soft-deleted: delete confirms, then the row leaves the live list — and is still there,
// marked, when deleted channels are shown.
export const DeleteConfirmsAndSoftDeletes: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const menu = await openRowSheet(within(await canvas.findByTestId(`shipment-channel-row-${jne!.code}`)).getByTestId(`shipment-channel-actions-${jne!.code}`), `shipment-channel-row-menu-${jne!.code}`);
    await pickRowMenuItem(menu, `delete-${jne!.code}`);

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.queryByTestId(`shipment-channel-row-${jne!.code}`)).toBeNull());

    await userEvent.click(canvas.getByText("Show deleted channels"));
    const status = await canvas.findByTestId(`shipment-channel-status-${jne!.code}`);
    await waitFor(() => expect(status).toHaveTextContent("Deleted"));
  },
};

// a-deleted-code-is-restored-not-recreated: a deleted row offers Restore — and nothing else.
export const ADeletedChannelIsRestored: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId(`shipment-channel-row-${jne!.code}`);
    await userEvent.click(canvas.getByText("Show deleted channels"));

    const menu = await openRowSheet(within(await canvas.findByTestId(`shipment-channel-row-${pos!.code}`)).getByTestId(`shipment-channel-actions-${pos!.code}`), `shipment-channel-row-menu-${pos!.code}`);
    await expect(rowMenuOrder(menu)).toEqual([`shipment-channel-row-menu-${pos!.code}-title`, `restore-${pos!.code}`]);
    await pickRowMenuItem(menu, `restore-${pos!.code}`);

    await waitFor(() => expect(canvas.getByTestId(`shipment-channel-status-${pos!.code}`)).toHaveTextContent("Live"), { timeout: 5000 });
  },
};

// a-deleted-code-is-restored-not-recreated: creating "pos" again is refused, and the message says restore — the refusal's
// ShipmentServiceError case said in the person's language, naming the code (not the server's English sentence).
export const RecreatingADeletedCodeIsRefused: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("open-create-shipment-channel"));

    const code = await screen.findByTestId("shipment-channel-code");
    await waitFor(() => expect(code).toBeVisible());
    await userEvent.type(code, pos!.code, { delay: 40 });
    await userEvent.type(screen.getByTestId("shipment-channel-name"), "POS", { delay: 40 });
    await userEvent.click(screen.getByTestId("shipment-channel-save"));

    const error = await screen.findByTestId("shipment-channel-form-error");
    await expect(error).toHaveTextContent(`Code ${pos!.code} belongs to a deleted channel — restore that channel instead.`);
    await expect(error).not.toHaveTextContent("restore it instead");
  },
};

// a-code-never-changes: the edit dialog shows the code read-only; only name and desc change.
export const EditingKeepsTheCode: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const menu = await openRowSheet(within(await canvas.findByTestId(`shipment-channel-row-${jne!.code}`)).getByTestId(`shipment-channel-actions-${jne!.code}`), `shipment-channel-row-menu-${jne!.code}`);
    await pickRowMenuItem(menu, `edit-${jne!.code}`);

    const code = await screen.findByTestId("shipment-channel-code");
    await waitFor(() => expect(code).toBeVisible());
    await expect(code).toHaveValue(jne!.code);
    await expect(code).toHaveAttribute("readonly");

    const name = screen.getByTestId("shipment-channel-name");
    await userEvent.clear(name);
    await userEvent.type(name, "JNE Express", { delay: 40 });
    await userEvent.click(screen.getByTestId("shipment-channel-save"));

    const row = await canvas.findByTestId(`shipment-channel-row-${jne!.code}`);
    await waitFor(() => expect(row).toHaveTextContent("JNE Express"));
    // The name keeps its logo — keyed by the code, not the name an admin just edited.
    await expect(within(row).getByTestId(`brand-logo-courier-${jne!.code}`)).toBeVisible();
  },
};

export const NewChannelAppears: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("open-create-shipment-channel"));

    const code = await screen.findByTestId("shipment-channel-code");
    await waitFor(() => expect(code).toBeVisible());
    await userEvent.type(code, "anteraja", { delay: 40 });
    await userEvent.type(screen.getByTestId("shipment-channel-name"), "AnterAja", { delay: 40 });
    await userEvent.click(screen.getByTestId("shipment-channel-save"));

    await canvas.findByTestId("shipment-channel-row-anteraja");
  },
};

// ── A ROW'S ACTS ARE ITS MENU (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, #208) ──────────

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};

/**
 * THE ROW'S ⋯ on JNE opens *Courier JNE* under itself: Edit, a rule, Delete last in red — no ✎ / 🗑 icon on a row any
 * more; a right-click opens nothing of ours, and a row still opens nothing (the page has no courier page).
 */
export const TheRowsDotsOpenTheMenu: Story = {
  name: "The row's ⋯ opens the menu",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await canvas.findByTestId(`shipment-channel-row-${jne!.code}`);
    const headers = [...canvasElement.querySelectorAll("thead th")].map((th) => th.textContent?.trim());
    await expect(headers.at(-1)).toBe("Actions");
    await expect(canvasElement.querySelectorAll("[data-testid^='edit-'], [data-testid^='delete-']")).toHaveLength(0);

    // A right-click on the row opens nothing of ours — the browser's own menu (owner "B", 2026-12-01).
    await rightClickOpensNothing(row, `shipment-channel-row-menu-${jne!.code}`);
    const menu = await openRowSheet(within(row).getByTestId(`shipment-channel-actions-${jne!.code}`), `shipment-channel-row-menu-${jne!.code}`);
    await expect(within(menu).getByTestId(`shipment-channel-row-menu-${jne!.code}-title`)).toHaveTextContent("Courier JNE");
    await expect(rowMenuOrder(menu)).toEqual([
      `shipment-channel-row-menu-${jne!.code}-title`,
      `edit-${jne!.code}`,
      `shipment-channel-row-menu-${jne!.code}-rule`,
      `delete-${jne!.code}`,
    ]);
    await expect(isRed(within(menu).getByTestId(`delete-${jne!.code}`))).toBe(true);
    await expect(isRed(within(menu).getByTestId(`edit-${jne!.code}`))).toBe(false);
    // The menu stands under the ⋯.
    await waitFor(() =>
      expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        within(row).getByTestId(`shipment-channel-actions-${jne!.code}`).getBoundingClientRect().bottom - 2,
      ),
    );
  },
};

/**
 * ON A PHONE the table stays a table, so each row keeps a ⋯ in its last column, opening the same items as a bottom
 * sheet — Delete confirms; a right-click there opens nothing of ours.
 */
export const PhoneSheet: Story = {
  name: "Phone — the row's ⋯",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await canvas.findByTestId(`shipment-channel-row-${jne!.code}`);
    const sheet = await openRowSheet(within(row).getByTestId(`shipment-channel-actions-${jne!.code}`), `shipment-channel-row-menu-${jne!.code}`);
    await expect(rowMenuOrder(sheet)).toEqual([
      `shipment-channel-row-menu-${jne!.code}-title`,
      `edit-${jne!.code}`,
      `shipment-channel-row-menu-${jne!.code}-rule`,
      `delete-${jne!.code}`,
    ]);
    await pickRowMenuItem(sheet, `delete-${jne!.code}`);
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("confirm-action")).toBeNull());
    await expect(canvas.getByTestId(`shipment-channel-row-${jne!.code}`)).toBeInTheDocument();
  },
};

/**
 * EDIT'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): JNE's ⋯ → Edit, then Esc, three times over with
 * the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const EditGivesTheFocusBack: Story = {
  name: "Desktop — Edit's dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const row = await within(canvasElement).findByTestId(`shipment-channel-row-${jne!.code}`, {}, { timeout: 4000 });
    await dialogGivesTheFocusBack(row, `shipment-channel-row-menu-${jne!.code}`, `edit-${jne!.code}`);
  },
};
