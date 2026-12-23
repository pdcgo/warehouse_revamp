import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam, asPlatformOnly, asRole } from "../../../../.storybook/sessionScenario";
import { customShipmentScenario } from "../../../../.storybook/customShipmentScenario";
import {
  DESKTOP,
  NEXT_TAG_ID,
  PHONE,
  TAG,
  TAG_VIEWPORTS,
  createTag,
  customShipmentTagScenario,
} from "../../../../.storybook/customShipmentTagScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { CustomShipmentTagType } from "../../../gen/warehouse/inventory/v1/custom_shipment_tag_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { clearToasts, sellingAt, warehouseAt } from "../../../features/customShipment/storyKit";
import { fitsTheScreen } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";

// A PARCEL'S PAGE — ITS TAGS BOX (backlog #193, on #192's backend). Both sides of a custom shipment tag it
// (custom-shipments-have-their-own-tag-list): the selling team on its parcel page (the box in the parcel card, right
// before Catatan) and the warehouse on its pick page (a card before the team's note) — the order pages' accepted Tags box
// (the-order-tags-prototype-is-accepted) on the parcels' own list. Every role but a monitor, in every status; system tags,
// Kelola tag kirim paket (rename, delete) for Root / the Administrator. The stub plays the ten tag RPCs
// (.storybook/customShipmentTagScenario.ts).
//
// The scene: 801 (Diminta, the team's note) carries Bungkus Ulang (Gudang Pusat's), Fragile, Sampel VIP; 802 an admin's
// *Cek Gudang*; 806 is cancelled and carries none. Toko Kenanga's *Kirim Pagi* is on the one list.

const At801 = sellingAt("/inventories/custom-shipments/801");
const At802 = sellingAt("/inventories/custom-shipments/802");
const At806 = sellingAt("/inventories/custom-shipments/806");
const PickAt801 = warehouseAt("/inventories/custom-shipments/801");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Detail/Tags",
  component: At801,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: TAG_VIEWPORTS } },
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  globals: DESKTOP,
  render: () => <At801 />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

const asRoot = () => {
  asPlatformOnly(Role.ROOT, [])();
  asTeam(12n)();
};

async function box(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const found = await canvas.findByTestId("custom-shipment-tags-box", {}, { timeout: 4000 });
  return { canvas, section: within(found) };
}

/** Type into the add box; the options are portalled, so they are read off `screen`. */
async function typeTag(canvas: Canvas, text: string) {
  const input = canvas.getByTestId("custom-shipment-tag-add-input");
  await userEvent.click(input);
  await userEvent.type(input, text, { delay: 40 });
  const list = await screen.findByTestId("custom-shipment-tag-add-options", {}, { timeout: 3000 });
  await waitFor(() => expect(list).toBeVisible());
  return input;
}

const chipIds = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid='custom-shipment-tags'] [data-tag-type]")].map((el) => el.getAttribute("data-testid"));

const detailReads = () => customShipmentScenario.calls.filter((c) => c.rpc === "CustomShipmentDetail").length;

/**
 * THE BOX — in the parcel card, the card's full width, right before Catatan; 801's three custom tags by name, each with
 * its × (the warehouse's *Bungkus Ulang* too — a parcel's tags are one set); the line says both sides see the same tags.
 * No *Kelola tag*: rename and delete are the admins'.
 */
export const TheTagsBox: Story = {
  name: "Selling — the box, in the parcel card before Catatan",
  play: async ({ canvasElement }) => {
    const { canvas, section } = await box(canvasElement);
    await expect(chipIds(canvasElement)).toEqual([
      `custom-shipment-tag-${TAG.bungkusUlang}`,
      `custom-shipment-tag-${TAG.fragile}`,
      `custom-shipment-tag-${TAG.sampelVip}`,
    ]);
    for (const id of [TAG.bungkusUlang, TAG.fragile, TAG.sampelVip]) {
      await expect(section.getByTestId(`custom-shipment-tag-${id}-remove`)).toBeVisible();
    }
    await expect(section.getByTestId("custom-shipment-tags-hint")).toHaveTextContent("The selling team and the warehouse see the same tags.");
    await expect(section.queryByTestId("custom-shipment-tag-manage")).toBeNull();
    await expect(section.getByTestId("custom-shipment-tag-add")).toBeInTheDocument();

    const field = canvas.getByTestId("custom-shipment-detail-tags");
    await expect(canvas.getByTestId("custom-shipment-parcel-card")).toContainElement(field);
    await expect(field.nextElementSibling).toBe(canvas.getByTestId("custom-shipment-detail-note").parentElement);
  },
};

/**
 * ADD A TAG ANOTHER TEAM MADE, THEN MAKE ONE — Toko Kenanga's *Kirim Pagi* is on the parcels' one list: "kirim" finds it,
 * a pick puts it on. *VIP* is an ORDER tag (another list), so the name is free here: *Buat tag "VIP"* makes it and puts it
 * on. Each put-on answers the parcel's tags, set into the page's own read — the parcel is not read again.
 */
export const AddAndCreate: Story = {
  name: "Selling — add another team's tag, create one",
  play: async ({ canvasElement }) => {
    const { canvas, section } = await box(canvasElement);
    const reads = detailReads();

    await typeTag(canvas, "kirim");
    await userEvent.click(screen.getByTestId(`custom-shipment-tag-add-option-${TAG.kirimPagi}`));
    await expect(await section.findByTestId(`custom-shipment-tag-${TAG.kirimPagi}`)).toHaveTextContent("Kirim Pagi");
    await expect(canvas.getByTestId("custom-shipment-tag-add-input")).toHaveValue("");

    await typeTag(canvas, "VIP");
    const create = screen.getByTestId("custom-shipment-tag-add-create-custom");
    await expect(create).toHaveTextContent("Create tag “VIP”");
    await expect(screen.queryByTestId("custom-shipment-tag-add-create-system")).toBeNull();
    await userEvent.click(create);
    await waitFor(() => expect(section.getByTestId(`custom-shipment-tag-${NEXT_TAG_ID}`)).toHaveTextContent("VIP"));

    await expect(customShipmentTagScenario.calls).toEqual([
      { rpc: "CustomShipmentTagAdd", teamId: 12n, parcelId: 801n, tagId: TAG.kirimPagi },
      { rpc: "CustomShipmentTagCreate", name: "VIP" },
      { rpc: "CustomShipmentTagAdd", teamId: 12n, parcelId: 801n, tagId: NEXT_TAG_ID },
    ]);
    await expect(detailReads()).toBe(reads);
  },
};

/**
 * ONE NAME, ONE TAG — "  fragile " is *Fragile*, already on: it says so, greyed, and NO create is offered. A custom tag
 * comes off by its ×.
 */
export const OneNameOneTagAndRemove: Story = {
  name: "Selling — a name that exists is never a twin; remove by ×",
  play: async ({ canvasElement }) => {
    const { canvas, section } = await box(canvasElement);
    await typeTag(canvas, "  fragile ");
    const on = await screen.findByTestId(`custom-shipment-tag-add-on-${TAG.fragile}`);
    await expect(on).toHaveTextContent("Already on this parcel");
    await expect(on).toHaveAttribute("data-disabled");
    await expect(screen.queryByTestId("custom-shipment-tag-add-create-custom")).toBeNull();
    await userEvent.keyboard("{Escape}");

    await userEvent.click(section.getByTestId(`custom-shipment-tag-${TAG.fragile}-remove`));
    await waitFor(() => expect(section.queryByTestId(`custom-shipment-tag-${TAG.fragile}`)).toBeNull());
    await expect(customShipmentTagScenario.calls).toEqual([
      { rpc: "CustomShipmentTagRemove", teamId: 12n, parcelId: 801n, tagId: TAG.fragile },
    ]);
  },
};

/** AN ADMIN'S SYSTEM TAG, FOR A TEAM'S USER — 802's *Cek Gudang* is locked (a lock, no ×), the line says who may change it. */
export const ASystemTagIsLockedForATeamsUser: Story = {
  name: "Selling — an admin's system tag is locked",
  render: () => <At802 />,
  play: async ({ canvasElement }) => {
    const { section } = await box(canvasElement);
    await expect(section.getByTestId(`custom-shipment-tag-${TAG.cekGudang}-lock`)).toBeInTheDocument();
    await expect(section.queryByTestId(`custom-shipment-tag-${TAG.cekGudang}-remove`)).toBeNull();
    await expect(section.getByTestId("custom-shipment-tags-hint")).toHaveTextContent("you cannot change it");
  },
};

/**
 * …AND NOT OFFERED TO PUT ON — with nothing typed no system tag is in the add list; typed toward, *Cek Gudang* is offered
 * greyed (*Admin only*) and a pick of it does nothing.
 */
export const ASystemTagIsGreyedInTheAddList: Story = {
  name: "Selling — an admin's system tag is greyed in the add list",
  play: async ({ canvasElement }) => {
    const { canvas, section } = await box(canvasElement);
    await userEvent.click(canvas.getByTestId("custom-shipment-tag-add-input"));
    await screen.findByTestId(`custom-shipment-tag-add-option-${TAG.kirimPagi}`, {}, { timeout: 3000 });
    await expect(screen.queryByTestId(`custom-shipment-tag-add-option-${TAG.cekGudang}`)).toBeNull();
    await userEvent.keyboard("{Escape}");

    await typeTag(canvas, "cek");
    const sys = screen.getByTestId(`custom-shipment-tag-add-option-${TAG.cekGudang}`);
    await expect(sys).toHaveAttribute("data-disabled");
    await expect(sys).toHaveTextContent("Admin only");
    await userEvent.click(sys, { pointerEventsCheck: 0 });
    await expect(section.queryByTestId(`custom-shipment-tag-${TAG.cekGudang}`)).toBeNull();
    await expect(customShipmentTagScenario.calls).toEqual([]);
  },
};

/** IN EVERY STATUS — the cancelled 806 has none ("No tags on this parcel yet.") and is tagged like any other. */
export const TagACancelledParcel: Story = {
  name: "Selling — every status: tag a cancelled parcel",
  render: () => <At806 />,
  play: async ({ canvasElement }) => {
    const { canvas, section } = await box(canvasElement);
    await expect(section.getByText("No tags on this parcel yet.")).toBeVisible();
    await typeTag(canvas, "sampel");
    await userEvent.click(screen.getByTestId(`custom-shipment-tag-add-option-${TAG.sampelVip}`));
    await expect(await section.findByTestId(`custom-shipment-tag-${TAG.sampelVip}`)).toHaveTextContent("Sampel VIP");
    await expect(customShipmentTagScenario.calls).toEqual([
      { rpc: "CustomShipmentTagAdd", teamId: 12n, parcelId: 806n, tagId: TAG.sampelVip },
    ]);
  },
};

/**
 * THE WAREHOUSE'S PARCEL PAGE — Gudang Pusat (its Admin) reads 801's same three tags in a section of their own, and
 * tags the parcel too: the put-on names the WAREHOUSE as the side (team 11).
 */
export const TheWarehouseTagsToo: Story = {
  name: "Warehouse — the parcel page's tags, their own section",
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
  render: () => <PickAt801 />,
  play: async ({ canvasElement }) => {
    const { canvas, section } = await box(canvasElement);
    const found = canvas.getByTestId("custom-shipment-tags-box");
    await expect(canvas.getByTestId("custom-shipment-detail-tags").contains(found)).toBe(true);
    await expect(canvas.getByTestId("custom-shipment-detail-delivery").contains(found)).toBe(false);
    await expect(chipIds(canvasElement)).toEqual([
      `custom-shipment-tag-${TAG.bungkusUlang}`,
      `custom-shipment-tag-${TAG.fragile}`,
      `custom-shipment-tag-${TAG.sampelVip}`,
    ]);
    await expect(section.queryByTestId("custom-shipment-tag-manage")).toBeNull();

    await typeTag(canvas, "retur");
    await userEvent.click(screen.getByTestId(`custom-shipment-tag-add-option-${TAG.returSupplier}`));
    await expect(await section.findByTestId(`custom-shipment-tag-${TAG.returSupplier}`)).toHaveTextContent("Retur Supplier");
    await expect(customShipmentTagScenario.calls).toEqual([
      { rpc: "CustomShipmentTagAdd", teamId: 11n, parcelId: 801n, tagId: TAG.returSupplier },
    ]);
  },
};

/**
 * THE ADMIN'S VIEW — Root, in Toko Melati, on 802: the system tag carries a ×, the line says what an admin may do, *Kelola
 * tag* is there; a new name offers *Buat tag sistem "…"* beside the custom one — made, it goes on locked; the admin's ×
 * takes a system tag off. Both writes name the parcel's side the admin is in (team 12).
 */
export const TheAdminsView: Story = {
  name: "Admin — make a system tag, take one off",
  beforeEach: asRoot,
  render: () => <At802 />,
  play: async ({ canvasElement }) => {
    const { canvas, section } = await box(canvasElement);
    await expect(section.getByTestId(`custom-shipment-tag-${TAG.cekGudang}-remove`)).toBeVisible();
    await expect(section.getByTestId("custom-shipment-tags-hint")).toHaveTextContent("As an admin");
    await expect(section.getByTestId("custom-shipment-tag-manage")).toHaveTextContent("Manage tags");

    await typeTag(canvas, "Cek Ulang");
    await expect(screen.getByTestId("custom-shipment-tag-add-create-custom")).toHaveTextContent("Create tag “Cek Ulang”");
    await expect(screen.getByTestId("custom-shipment-tag-add-create-system")).toHaveTextContent("Create system tag “Cek Ulang”");
    await userEvent.click(screen.getByTestId("custom-shipment-tag-add-create-system"));
    await expect(await section.findByTestId(`custom-shipment-tag-${NEXT_TAG_ID}`)).toHaveAttribute("data-tag-type", "system");
    await expect(section.getByTestId(`custom-shipment-tag-${NEXT_TAG_ID}-lock`)).toBeInTheDocument();

    await userEvent.click(section.getByTestId(`custom-shipment-tag-${TAG.cekGudang}-remove`));
    await waitFor(() => expect(section.queryByTestId(`custom-shipment-tag-${TAG.cekGudang}`)).toBeNull());
    await expect(customShipmentTagScenario.calls).toEqual([
      { rpc: "CustomShipmentTagSystemCreate", name: "Cek Ulang" },
      { rpc: "CustomShipmentSystemTagAdd", teamId: 12n, parcelId: 802n, tagId: NEXT_TAG_ID },
      { rpc: "CustomShipmentSystemTagRemove", teamId: 12n, parcelId: 802n, tagId: TAG.cekGudang },
    ]);
  },
};

/** The admins' dialog opened from the box — *Manage custom shipment tags*, every team's tags with their parcel counts. */
async function openManage(canvasElement: HTMLElement) {
  const { section } = await box(canvasElement);
  await userEvent.click(section.getByTestId("custom-shipment-tag-manage"));
  const dialog = await screen.findByTestId("custom-shipment-tag-manage-dialog", {}, { timeout: 3000 });
  // The dialog hides the rest of the page from a screen reader a frame after it opens (zag's ariaHidden, deferred a
  // frame), and leaves alone what it hid before. A delete's confirm opened before that frame — quicker than any person,
  // on a loaded PC where frames come late — is hidden with the page for as long as this dialog stays open, and
  // `findByRole("alertdialog")` never finds it (#413). Visible, the focus in and its layer armed (layerHears) is past it.
  await layerHears(dialog);
  return { section, dialog: within(dialog) };
}

/**
 * KELOLA TAG KIRIM PAKET, OPEN — every team's parcel tags (Toko Kenanga's *Kirim Pagi* too), the system's first, each with
 * how many parcels carry it, every team's; each row its rename and delete.
 */
export const TheManageDialog: Story = {
  name: "Admin — Manage tags, open",
  beforeEach: asRoot,
  play: async ({ canvasElement }) => {
    const { dialog } = await openManage(canvasElement);
    await expect(dialog.getByText("Manage custom shipment tags")).toBeVisible();
    const rows = [...document.querySelectorAll("[data-testid^='custom-shipment-tag-manage-row-']")].map((el) =>
      el.getAttribute("data-testid")!.replace("custom-shipment-tag-manage-row-", ""),
    );
    await expect(rows).toEqual([TAG.cekGudang, TAG.bungkusUlang, TAG.fragile, TAG.kirimPagi, TAG.returSupplier, TAG.sampelVip].map(String));
    await waitFor(() => expect(dialog.getByTestId(`custom-shipment-tag-manage-usage-${TAG.sampelVip}`)).toHaveTextContent("2 parcels"));
    await expect(dialog.getByTestId(`custom-shipment-tag-manage-usage-${TAG.cekGudang}`)).toHaveTextContent("1 parcel");
    await expect(dialog.getByTestId(`custom-shipment-tag-manage-rename-${TAG.kirimPagi}`)).toBeVisible();
    await expect(dialog.getByTestId(`custom-shipment-tag-manage-delete-${TAG.kirimPagi}`)).toBeVisible();
  },
};

/**
 * THE ADMIN RENAMES — a name another parcel tag has (any case) is refused in place, from the list on screen ("fragile")
 * and by the SERVER's AlreadyExists when the list on screen has not caught up (*Cepat*, made elsewhere after the page
 * read the list); a free name renames, and the chip on this parcel follows.
 */
export const TheAdminRenamesATag: Story = {
  name: "Admin — Manage tags: rename, a taken name refused",
  beforeEach: asRoot,
  play: async ({ canvasElement }) => {
    const { section, dialog } = await openManage(canvasElement);

    await userEvent.click(dialog.getByTestId(`custom-shipment-tag-manage-rename-${TAG.sampelVip}`));
    const input = dialog.getByTestId("custom-shipment-tag-manage-name-input");
    await userEvent.clear(input);
    await userEvent.type(input, "fragile", { delay: 30 });
    await userEvent.click(dialog.getByTestId("custom-shipment-tag-manage-save"));
    await expect(dialog.getByTestId("custom-shipment-tag-manage-taken")).toHaveTextContent("Another custom shipment tag already has this name.");
    await expect(customShipmentTagScenario.calls).toEqual([]);

    // Another admin makes *Cepat* now — this page's list does not have it yet; the server refuses the rename onto it.
    createTag("Cepat", CustomShipmentTagType.CUSTOM);
    customShipmentTagScenario.calls = [];
    await userEvent.clear(input);
    await userEvent.type(input, "cepat", { delay: 30 });
    await userEvent.click(dialog.getByTestId("custom-shipment-tag-manage-save"));
    await waitFor(() => expect(dialog.getByTestId("custom-shipment-tag-manage-taken")).toBeVisible());
    await expect(customShipmentTagScenario.calls).toEqual([{ rpc: "CustomShipmentTagRename", tagId: TAG.sampelVip, name: "cepat" }]);

    await userEvent.clear(input);
    await userEvent.type(input, "Sampel Prioritas", { delay: 30 });
    await userEvent.click(dialog.getByTestId("custom-shipment-tag-manage-save"));
    await waitFor(() => expect(dialog.queryByTestId("custom-shipment-tag-manage-name-input")).toBeNull());
    await waitFor(() => expect(section.getByTestId(`custom-shipment-tag-${TAG.sampelVip}`)).toHaveTextContent("Sampel Prioritas"));
  },
};

/** THE ADMIN DELETES — the confirm says how many parcels it comes off, every team's; confirmed, it leaves the list and 801. */
export const TheAdminDeletesATag: Story = {
  name: "Admin — Manage tags: delete (it comes off every parcel)",
  beforeEach: asRoot,
  play: async ({ canvasElement }) => {
    clearToasts();
    const { section, dialog } = await openManage(canvasElement);
    await waitFor(() => expect(dialog.getByTestId(`custom-shipment-tag-manage-usage-${TAG.bungkusUlang}`)).toHaveTextContent("2 parcels"));

    await userEvent.click(dialog.getByTestId(`custom-shipment-tag-manage-delete-${TAG.bungkusUlang}`));
    const confirm = await screen.findByRole("alertdialog", {}, { timeout: 3000 });
    await expect(confirm).toHaveTextContent("Delete tag “Bungkus Ulang”?");
    await expect(confirm).toHaveTextContent("It comes off the 2 parcels that carry it, for every team.");
    await layerHears(confirm);
    await userEvent.click(within(confirm).getByTestId("confirm-action"));

    await waitFor(() => expect(dialog.queryByTestId(`custom-shipment-tag-manage-row-${TAG.bungkusUlang}`)).toBeNull());
    await waitFor(() => expect(section.queryByTestId(`custom-shipment-tag-${TAG.bungkusUlang}`)).toBeNull());
    await expect(customShipmentTagScenario.calls).toEqual([{ rpc: "CustomShipmentTagDelete", tagId: TAG.bungkusUlang }]);
  },
};

/** THE ADMIN TEAM MONITORING Toko Melati — it reads the tags and changes none: no add box, no ×, no Kelola tag. */
export const AMonitorOnlyReads: Story = {
  name: "Monitor — reads, changes nothing",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(12n)();
  },
  play: async ({ canvasElement }) => {
    const { section } = await box(canvasElement);
    await expect(section.getByTestId(`custom-shipment-tag-${TAG.sampelVip}`)).toBeVisible();
    await expect(section.queryByTestId(`custom-shipment-tag-${TAG.sampelVip}-remove`)).toBeNull();
    await expect(section.queryByTestId("custom-shipment-tag-add")).toBeNull();
    await expect(section.queryByTestId("custom-shipment-tag-manage")).toBeNull();
  },
};

/** ON A PHONE — the box in the parcel card, its add box the full width; nothing runs off the screen. */
export const OnAPhone: Story = {
  name: "Phone — the box in the parcel card",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const { canvas, section } = await box(canvasElement);
    await expect(window.innerWidth).toBe(390);
    await expect(section.getByTestId(`custom-shipment-tag-${TAG.fragile}`)).toBeVisible();
    const add = section.getByTestId("custom-shipment-tag-add");
    await expect(Math.abs(add.getBoundingClientRect().width - canvas.getByTestId("custom-shipment-detail-tags").getBoundingClientRect().width)).toBeLessThan(2);
    await fitsTheScreen(canvasElement);
  },
};
