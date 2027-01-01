import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { supplierClient } from "../../../api/clients";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { SuppliersPage } from "../index";
import { SUPPLIERS_META, SINAR, SUMBER, loaded } from "./kit";
import { dialogGivesTheFocusBack, openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";

// SUPPLIERS — New Supplier with no code (the-supplier-has-no-code), a row's Edit, and its Delete
// (a-deleted-supplier-is-kept-for-its-figures) — and who is offered them (#159). The page's stories are grouped by the part of the screen they are
// about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Suppliers/My Supplier/List/Actions",
  ...SUPPLIERS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// the-supplier-has-no-code: the form asks for a name, a contact, an address and a description — and nothing else.
export const NewSupplierAsksNoCode: Story = {
  name: "New, no code",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-supplier"));
    const name = await screen.findByTestId("supplier-name");
    await waitFor(() => expect(name).toBeVisible());

    await expect(screen.queryByTestId("supplier-code")).toBeNull();
    await expect(screen.queryByTestId("supplier-city")).toBeNull();
    await expect(screen.queryByTestId("supplier-province")).toBeNull();

    // Name is the one required field.
    await expect(screen.getByTestId("submit-supplier")).toBeDisabled();

    await userEvent.type(name, "PT Baru Jaya", { delay: null });
    await userEvent.type(screen.getByTestId("supplier-contact"), "0811-7777-8888", { delay: null });
    await userEvent.type(screen.getByTestId("supplier-address"), "Jl. Kopo 9, Bandung", { delay: null });
    await expect(screen.getByTestId("submit-supplier")).toBeEnabled();
    await userEvent.click(screen.getByTestId("submit-supplier"));

    await waitFor(() => expect(canvas.getByTestId("suppliers-table")).toHaveTextContent("PT Baru Jaya"));
  },
};

// Edit re-opens the record pre-filled, and what is saved is what the row then shows.
export const EditCorrectsTheAddress: Story = {
  name: "Edit the address",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const menu = await openRowSheet(within(canvas.getByTestId(`supplier-row-${SUMBER.id}`)).getByTestId(`supplier-actions-${SUMBER.id}`), `supplier-row-menu-${SUMBER.id}`);
    await pickRowMenuItem(menu, `edit-supplier-${SUMBER.id}`);
    const address = await screen.findByTestId("supplier-address");
    await waitFor(() => expect(address).toHaveValue(SUMBER.address));

    await userEvent.clear(address);
    await userEvent.type(address, "Jl. Kopo 9, Bandung", { delay: null });
    await userEvent.click(screen.getByTestId("submit-supplier"));

    await waitFor(() => expect(screen.queryByTestId("supplier-address")).toBeNull());
    await waitFor(() =>
      expect(canvas.getByTestId(`supplier-row-${SUMBER.id}`)).toHaveTextContent("Jl. Kopo 9, Bandung"),
    );
  },
};

// a-deleted-supplier-is-kept-for-its-figures: delete confirms, says past restocks keep the name, and the supplier leaves the list.
export const DeleteKeepsTheHistory: Story = {
  name: "Delete keeps history",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const menu = await openRowSheet(within(canvas.getByTestId(`supplier-row-${SINAR.id}`)).getByTestId(`supplier-actions-${SINAR.id}`), `supplier-row-menu-${SINAR.id}`);
    await pickRowMenuItem(menu, `delete-supplier-${SINAR.id}`);

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByText(/past restocks and its figures keep its name/)).toBeVisible();
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.queryByTestId(`supplier-row-${SINAR.id}`)).toBeNull());
  },
};

// WHO IS OFFERED THE WRITES (#159): SupplierCreate, SupplierUpdate and SupplierDelete take Root, the Administrator and
// the selling Owner and Admin — the acceptance gives creating, editing and deleting a supplier to `selling:owner` ·
// `selling:admin` (docs/acceptances/supplier/manage.md givens 1–7). The CS reads the list and is offered none of them —
// the page drew New Supplier, Edit and Delete for it, which the server refuses.
export const CustomerServiceIsOfferedNoWrite: Story = {
  name: "CS: no New, Edit or Delete",
  beforeEach: () => {
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // The list is the CS's to read …
    await expect(canvas.getByTestId(`supplier-row-${SINAR.id}`)).toBeVisible();
    // … and no write is offered: no New Supplier, no row's Edit or Delete, no Actions column.
    await expect(canvas.queryByTestId("open-create-supplier")).toBeNull();
    await expect(canvas.queryByTestId(`edit-supplier-${SUMBER.id}`)).toBeNull();
    await expect(canvas.queryByTestId(`delete-supplier-${SINAR.id}`)).toBeNull();
    await expect(canvas.queryByText("Actions")).toBeNull();
    // A right-click on a row opens nothing of ours — the browser's own menu.
    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByTestId(`supplier-row-${SINAR.id}`).querySelector("td")! });
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId(`supplier-row-menu-${SINAR.id}`)).toBeNull();
  },
};

// The selling Admin, as the Owner, is offered every write the server takes from it.
export const TheAdminIsOfferedTheWrites: Story = {
  name: "Admin: New, Edit and Delete",
  beforeEach: () => {
    asRole(Role.SELLING_ADMIN)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("open-create-supplier")).toBeVisible();
    // Edit and Delete are the row's ⋯ menu (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click).
    const menu = await openRowSheet(within(canvas.getByTestId(`supplier-row-${SINAR.id}`)).getByTestId(`supplier-actions-${SINAR.id}`), `supplier-row-menu-${SINAR.id}`);
    await expect(within(menu).getByTestId(`edit-supplier-${SINAR.id}`)).toBeVisible();
    await expect(within(menu).getByTestId(`delete-supplier-${SINAR.id}`)).toBeVisible();
  },
};

// ── docs/acceptances/supplier/manage.md — the `frontend` thens of create and delete ─────────────────────────────

function spyCreate() {
  return spyOn(supplierClient, "supplierCreate");
}

function spyDelete() {
  return spyOn(supplierClient, "supplierDelete");
}

let created: ReturnType<typeof spyCreate> | undefined;
let deleted: ReturnType<typeof spyDelete> | undefined;

/**
 * manage.md 3 — `selling:owner` wants to buy from a new supplier (a name only; no contact, address or description),
 * create supplier → created, shown in My Supplier with its name only: the create sends the name and nothing else, and
 * the new row reads the name, with a dash for its address, its contact and its stores.
 */
export const Acceptance3_CreatedWithANameOnly: Story = {
  name: "manage.md 3 · Created with a name only",
  beforeEach: () => {
    created = spyCreate();

    return () => created?.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-supplier"));
    const name = await screen.findByTestId("supplier-name");
    await waitFor(() => expect(name).toBeVisible());
    await userEvent.click(name);
    await userEvent.paste("Supplier 1");
    await waitFor(() => expect(screen.getByTestId("submit-supplier")).toBeEnabled());
    await userEvent.click(screen.getByTestId("submit-supplier"));

    // Created — with the name alone.
    await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
    await expect(created!.mock.calls[0]![0]).toMatchObject({ name: "Supplier 1", contact: "", address: "", description: "" });
    const made = await created!.mock.results[0]!.value;
    const id = made.supplier!.id;

    // Shown in My Supplier with its name only.
    const row = await canvas.findByTestId(`supplier-row-${id}`, {}, { timeout: 4000 });
    const [supplierCell, , storesCell] = Array.from(row.querySelectorAll("td"));
    await expect(supplierCell).toHaveTextContent(/^Supplier 1—$/);
    await expect(canvas.getByTestId(`supplier-contact-${id}`)).toHaveTextContent(/^—$/);
    await expect(storesCell).toHaveTextContent(/^—$/);
  },
};

/**
 * manage.md 10 — `selling:owner` wants to stop buying from a supplier (one with stores, named on restocks), delete
 * supplier → asks first: Delete opens a confirm that names the supplier, and nothing is deleted until it is confirmed —
 * dismissed, the supplier stays; confirmed, SupplierDelete is called once and the supplier leaves the list.
 */
export const Acceptance10_DeleteAsksFirst: Story = {
  name: "manage.md 10 · Delete asks first",
  beforeEach: () => {
    deleted = spyDelete();

    return () => deleted?.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = `supplier-row-${SUMBER.id}`;

    const menu = await openRowSheet(within(canvas.getByTestId(`supplier-row-${SUMBER.id}`)).getByTestId(`supplier-actions-${SUMBER.id}`), `supplier-row-menu-${SUMBER.id}`);
    await pickRowMenuItem(menu, `delete-supplier-${SUMBER.id}`);
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByRole("alertdialog")).toHaveTextContent(SUMBER.name);

    // Asked — nothing deleted yet.
    await expect(deleted).not.toHaveBeenCalled();
    await expect(canvas.getByTestId(row)).toBeInTheDocument();

    // Dismissed: the supplier stays.
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("confirm-action")).toBeNull());
    await expect(deleted).not.toHaveBeenCalled();
    await expect(canvas.getByTestId(row)).toBeInTheDocument();

    // Confirmed: deleted, once.
    const second = { menu: await openRowSheet(within(canvas.getByTestId(row)).getByTestId(`supplier-actions-${SUMBER.id}`), `supplier-row-menu-${SUMBER.id}`) };
    await pickRowMenuItem(second.menu, `delete-supplier-${SUMBER.id}`);
    const again = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(again).toBeVisible());
    await userEvent.click(again);
    await waitFor(() => expect(canvas.queryByTestId(row)).toBeNull(), { timeout: 4000 });
    await expect(deleted).toHaveBeenCalledTimes(1);
  },
};

// ── the row's menu (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, #208) ───────────────────

/** The list routed, with the supplier's page a marker — so a story sees whether anything opened it. */
const Routed = routedPage(
  [{ path: "/inventories/suppliers", element: <SuppliersPage /> }, marker("/inventories/suppliers/:supplierId", "at-supplier-detail")],
  "/inventories/suppliers",
);

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};

/**
 * THE ROW'S ⋯ (the Actions column — no Ubah / Hapus button on the row any more) opens its menu under itself, named for
 * the supplier: Ubah, a rule, Arsipkan then Hapus, both red (a-supplier-and-its-store-can-be-archived, picture 31). A right-click opens nothing of ours; nothing opens the supplier.
 */
export const TheRowsDotsOpenTheMenu: Story = {
  name: "The row's ⋯ opens the menu",
  parameters: { dataRouter: true },
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll("[data-testid^='edit-supplier-'], [data-testid^='delete-supplier-']")).toHaveLength(0);

    // A right-click on the row opens nothing of ours — the browser's own menu (owner "B", 2026-12-01).
    await rightClickOpensNothing(canvas.getByTestId(`supplier-row-${SUMBER.id}`), `supplier-row-menu-${SUMBER.id}`);
    const menu = await openRowSheet(within(canvas.getByTestId(`supplier-row-${SUMBER.id}`)).getByTestId(`supplier-actions-${SUMBER.id}`), `supplier-row-menu-${SUMBER.id}`);
    await expect(within(menu).getByTestId(`supplier-row-menu-${SUMBER.id}-title`)).toHaveTextContent(`Supplier ${SUMBER.name}`);
    await expect(rowMenuOrder(menu)).toEqual([
      `supplier-row-menu-${SUMBER.id}-title`,
      `edit-supplier-${SUMBER.id}`,
      `supplier-row-menu-${SUMBER.id}-rule`,
      `archive-supplier-${SUMBER.id}`,
      `delete-supplier-${SUMBER.id}`,
    ]);
    await expect(isRed(within(menu).getByTestId(`delete-supplier-${SUMBER.id}`))).toBe(true);
    await expect(isRed(within(menu).getByTestId(`archive-supplier-${SUMBER.id}`))).toBe(true);
    await expect(isRed(within(menu).getByTestId(`edit-supplier-${SUMBER.id}`))).toBe(false);
    // The menu stands under the ⋯.
    await waitFor(() =>
      expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        within(canvas.getByTestId(`supplier-row-${SUMBER.id}`)).getByTestId(`supplier-actions-${SUMBER.id}`).getBoundingClientRect().bottom - 2,
      ),
    );
    await expect(canvas.queryByTestId("at-supplier-detail")).toBeNull();
    await expect(canvas.getByTestId(`supplier-row-${SUMBER.id}`)).toBeInTheDocument();
  },
};

/** ON A PHONE the block's ⋯ (beside the name) opens the same items as a bottom sheet; Ubah opens the form, not the supplier. */
export const PhoneSheet: Story = {
  name: "Phone — the block's ⋯",
  globals: { viewport: { value: "mobile2" } },
  parameters: { dataRouter: true },
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const block = canvas.getByTestId(`supplier-row-${SUMBER.id}`);
    const sheet = await openRowSheet(within(block).getByTestId(`supplier-actions-${SUMBER.id}`), `supplier-row-menu-${SUMBER.id}`);
    await expect(rowMenuOrder(sheet)).toEqual([
      `supplier-row-menu-${SUMBER.id}-title`,
      `edit-supplier-${SUMBER.id}`,
      `supplier-row-menu-${SUMBER.id}-rule`,
      `archive-supplier-${SUMBER.id}`,
      `delete-supplier-${SUMBER.id}`,
    ]);

    await pickRowMenuItem(sheet, `edit-supplier-${SUMBER.id}`);
    const address = await screen.findByTestId("supplier-address");
    await waitFor(() => expect(address).toHaveValue(SUMBER.address));
    await expect(canvas.queryByTestId("at-supplier-detail")).toBeNull();
  },
};

/**
 * EDIT'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): Sumber's ⋯ → Edit, then Esc, three times over
 * with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const EditGivesTheFocusBack: Story = {
  name: "Desktop — Edit's dialog gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId(`supplier-row-${SUMBER.id}`), `supplier-row-menu-${SUMBER.id}`, `edit-supplier-${SUMBER.id}`);
  },
};
