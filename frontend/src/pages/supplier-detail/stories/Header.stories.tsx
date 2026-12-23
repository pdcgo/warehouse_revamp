import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asRole } from "../../../../.storybook/sessionScenario";
import { channelFixture, supplierFixture } from "../../../../.storybook/supplierFixtures";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { SUPPLIER_DETAIL_META, AtCahaya, AtSinar, SHOPEE_STORE, SUMBER, TOKOPEDIA_STORE, loaded, routedAt } from "./kit";

// SUPPLIER DETAIL — who the supplier is, under its name (the-supplier-is-described-under-its-name), its own Edit and
// Delete, the way back — and a supplier this team may only read, or that is gone, and who is offered its writes (#160).
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Suppliers/My Supplier/Detail/Header",
  ...SUPPLIER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const MAKMUR_JAYA = supplierFixture("UD Makmur Jaya"); // team 13's
const LAMA_TUTUP = supplierFixture("CV Lama Tutup"); // deleted

const MAKMUR_JAYA_STORE = channelFixture(341n);

const AtAnotherTeams = routedAt(MAKMUR_JAYA.id);
const AtDeleted = routedAt(LAMA_TUTUP.id);

// the-supplier-has-no-code · no-province-or-city: a contact, an address, a description.
export const TheDecidedFields: Story = {
  name: "Decided fields",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("supplier-detail-name")).toHaveTextContent(SUMBER.name);
    await expect(canvas.getByTestId("supplier-detail-contact")).toHaveTextContent(SUMBER.contact);
    await expect(canvas.getByTestId("supplier-detail-address")).toHaveTextContent(SUMBER.address);
    await expect(canvas.getByTestId("supplier-detail-description")).toHaveTextContent(SUMBER.description);
  },
};

// WHO THE SUPPLIER IS, UNDER ITS NAME — a line of icons and words and its note, not a card of uppercase labels; the
// contact copies with one click.
export const TheSupplierIsDescribedUnderItsName: Story = {
  name: "Described under its name",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const name = canvas.getByTestId("supplier-detail-name").getBoundingClientRect();
    const meta = canvas.getByTestId("supplier-detail-meta");
    await expect(meta.getBoundingClientRect().top).toBeGreaterThanOrEqual(name.bottom);
    await expect(meta.getBoundingClientRect().bottom).toBeLessThan(canvas.getByRole("tablist").getBoundingClientRect().top);
    await expect(within(meta).queryByText("CONTACT")).toBeNull();
    await expect(within(meta).getByRole("button", { name: /copy/i })).toBeInTheDocument();
  },
};

// …and a field left empty is left out: Toko Grosir Sinar has nothing but a name.
export const AnEmptyFieldIsLeftOut: Story = {
  name: "Empty field left out",
  render: () => <AtSinar />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("supplier-detail-meta")).toBeNull();
  },
};

// UBAH FROM THE PAGE — the list row's pair, now beside the name too. What is saved is what the line then says.
export const EditFromThePage: Story = {
  name: "Edit",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("supplier-detail-edit"));
    const contact = await screen.findByTestId("supplier-contact");
    await waitFor(() => expect(contact).toHaveValue(SUMBER.contact));
    await userEvent.clear(contact);
    await userEvent.type(contact, "0811-0000-1234", { delay: 20 });
    await userEvent.click(screen.getByTestId("submit-supplier"));

    await waitFor(() => expect(canvas.getByTestId("supplier-detail-contact")).toHaveTextContent("0811-0000-1234"));
  },
};

// HAPUS FROM THE PAGE confirms, keeps the supplier for its figures, and goes back to the list — the page it was on
// no longer opens.
export const DeleteFromThePageGoesBackToTheList: Story = {
  name: "Delete, then the list",
  render: () => <AtCahaya />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("supplier-detail-delete"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    await canvas.findByTestId("at-suppliers", {}, { timeout: 4000 });
  },
};

export const BackGoesToTheList: Story = {
  name: "Back to the list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("supplier-detail-back"));
    await canvas.findByTestId("at-suppliers");
  },
};

// READS CROSS TEAMS, WRITES DO NOT. Another selling team's supplier, opened here by its URL, reads in full —
// SupplierDetail answers for any team — but this team may not change it, so the page offers no Add Channel and no
// Edit or Delete on a store: the server would answer NotFound to every one.
export const AnotherTeamsSupplierIsReadOnly: Story = {
  name: "Another team's, read-only",
  render: () => <AtAnotherTeams />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("supplier-detail-name")).toHaveTextContent(MAKMUR_JAYA.name);
    await canvas.findByTestId(`channel-row-${MAKMUR_JAYA_STORE.id}`);

    await expect(canvas.queryByTestId("add-channel")).toBeNull();
    await expect(canvas.queryAllByTestId(/^edit-channel-|^delete-channel-/)).toHaveLength(0);
    // …nor Ubah or Hapus on the supplier itself.
    await expect(canvas.queryByTestId("supplier-detail-edit")).toBeNull();
    await expect(canvas.queryByTestId("supplier-detail-delete")).toBeNull();
    await expect(within(canvas.getByTestId("channels-table")).queryByText("Actions")).toBeNull();
  },
};

// WHO IS OFFERED THE WRITES (#160): SupplierUpdate, SupplierDelete and SupplierChannelCreate / Update / Delete take Root,
// the Administrator and the selling Owner and Admin (supplier.proto, supplier_channel.proto; the acceptance gives
// editing and deleting a supplier to `selling:owner` · `selling:admin`, docs/acceptances/supplier/manage.md givens 4–7),
// so the page offers them through canManageSuppliers (lib/roles.ts, #159) — the CS reads its own team's supplier, its
// stores and their figures exactly as before, and is offered no Edit, no Delete and no store's Add, Edit or Delete.

/** Every write the page offers its supplier's keeper: the header's Edit and Delete, Add Store, a store's Edit and Delete. */
async function expectEveryWrite(canvas: ReturnType<typeof within>) {
  await canvas.findByTestId(`channel-row-${SHOPEE_STORE.id}`, {}, { timeout: 4000 });

  await waitFor(() => expect(canvas.getByTestId("supplier-detail-edit")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("supplier-detail-delete")).toBeVisible();
  await expect(canvas.getByTestId("add-channel")).toBeVisible();
  await expect(canvas.getByTestId(`edit-channel-${SHOPEE_STORE.id}`)).toBeVisible();
  await expect(canvas.getByTestId(`delete-channel-${TOKOPEDIA_STORE.id}`)).toBeVisible();
}

/** No write at all — the header's pair (and its phone icons), Add Store, any store's Edit or Delete. */
async function expectNoWrite(canvas: ReturnType<typeof within>) {
  await expect(canvas.queryByTestId("supplier-detail-edit")).toBeNull();
  await expect(canvas.queryByTestId("supplier-detail-delete")).toBeNull();
  await expect(canvas.queryByTestId("supplier-detail-menu")).toBeNull();
  await expect(canvas.queryByTestId("add-channel")).toBeNull();
  await expect(canvas.queryByTestId("add-channel-empty")).toBeNull();
  await expect(canvas.queryAllByTestId(/^edit-channel-|^delete-channel-/)).toHaveLength(0);
}

export const CustomerServiceIsOfferedNoWrite: Story = {
  name: "CS: no Edit, Delete or store actions",
  beforeEach: () => {
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // The page is the CS's to read, as before — who the supplier is, its stores, their Sold and Ready, the Export …
    await expect(canvas.getByTestId("supplier-detail-name")).toHaveTextContent(SUMBER.name);
    await expect(canvas.getByTestId("supplier-detail-contact")).toHaveTextContent(SUMBER.contact);
    await canvas.findByTestId(`channel-row-${SHOPEE_STORE.id}`, {}, { timeout: 4000 });
    await expect(canvas.getByTestId(`channel-row-${TOKOPEDIA_STORE.id}`)).toBeVisible();
    await waitFor(() =>
      expect(canvas.getByTestId(`channel-sold-${SHOPEE_STORE.id}`)).toHaveTextContent(/^1\.204ordered \w+ \d+, \d{4}$/),
    );
    await expect(canvas.getByTestId(`channel-ready-${SHOPEE_STORE.id}`)).toHaveTextContent(/^86restocked \w+ \d+, \d{4}$/);
    await expect(canvas.getByTestId("channels-export")).toBeVisible();

    // … and no write is offered: no Edit or Delete beside the name, no Add Store, no store's Edit or Delete, no Actions
    // column.
    await expectNoWrite(canvas);
    await expect(within(canvas.getByTestId("channels-table")).queryByText("Actions")).toBeNull();
  },
};

// …nor the empty store list's own Add Store: Toko Grosir Sinar has no store yet, and the CS reads only that.
export const CustomerServiceGetsNoAddOnAnEmptyList: Story = {
  name: "CS: no Add on an empty store list",
  render: () => <AtSinar />,
  beforeEach: () => {
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await canvas.findByTestId("channels-empty", {}, { timeout: 4000 });
    await expectNoWrite(canvas);
    // …nor the hint naming the Add it does not have.
    await expect(canvas.queryByText(/Add the stores this supplier sells through/)).toBeNull();
  },
};

// The Owner's empty store list names the step beside its Add.
export const TheOwnersEmptyListSaysToAddAStore: Story = {
  name: "Owner: the empty store list says to add one",
  render: () => <AtSinar />,
  beforeEach: () => {
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const empty = await canvas.findByTestId("channels-empty", {}, { timeout: 4000 });
    await expect(within(empty).getByText(/Add the stores this supplier sells through/)).toBeVisible();
    await expect(canvas.getByTestId("add-channel-empty")).toBeVisible();
  },
};

// …and on a phone, where the header's pair is two icons on the name's row: none for the CS, nor a store block's pair.
export const CustomerServiceOnAPhone: Story = {
  name: "CS · phone: no Edit, Delete or store actions",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: () => {
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(window.innerWidth).toBeLessThanOrEqual(414);
    await canvas.findByTestId(`channel-row-${SHOPEE_STORE.id}`, {}, { timeout: 4000 });
    await expectNoWrite(canvas);
  },
};

// The selling Admin, as the Owner, is offered every write the server takes from it.
export const TheAdminIsOfferedTheWrites: Story = {
  name: "Admin: Edit, Delete and store actions",
  beforeEach: () => {
    asRole(Role.SELLING_ADMIN)();
  },
  play: async ({ canvasElement }) => {
    await expectEveryWrite(await loaded(canvasElement));
  },
};

export const TheOwnerIsOfferedTheWrites: Story = {
  name: "Owner: Edit, Delete and store actions",
  beforeEach: () => {
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    await expectEveryWrite(await loaded(canvasElement));
  },
};

// a-deleted-supplier-is-kept-for-its-figures: a deleted supplier leaves every detail — kept for past restocks
// and the figures, read by id, never opened as a record.
export const ADeletedSupplierIsNotFound: Story = {
  name: "Deleted, not found",
  render: () => <AtDeleted />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const said = await canvas.findByTestId("supplier-detail-error", {}, { timeout: 4000 });
    // The server's typed refusal (SupplierServiceError.supplier_not_found), said in the app's words — never its
    // English "supplier not found" (each-service-declares-its-refusals-as-one-error-oneof).
    await waitFor(() => expect(said).toHaveTextContent(i18n.t("serviceError.supplier.supplierNotFound")), { timeout: 5000 });
  },
};
