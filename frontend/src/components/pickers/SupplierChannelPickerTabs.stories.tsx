import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { channelFixture, manySuppliers, supplierFixture } from "../../../.storybook/supplierFixtures";
import { addSupplierRows, noSuppliersForStory } from "../../../.storybook/supplierStub";
import { userEvent } from "../../lib/userEventStory";
import { SupplierChannelPicker, description } from "./SupplierChannelPicker";

// the-supplier-popup-has-my-supplier-and-other-supplier-tabs (docs/business/inventory/restock_decision.md): the popup's
// list in two tabs — My Supplier (SupplierList OWN) and Other Supplier (OTHER_TEAMS, every team but the caller's). The
// stub answers each scope as the server does (supplierStub.ts). Team 12 (Toko Melati) keeps four live suppliers; teams
// 13 and 15 keep eight between them.

const SUMBER = supplierFixture("PT Sumber Makmur"); // team 12's
const CAHAYA = supplierFixture("CV Cahaya Abadi"); // team 12's — one store
const BANYAK = supplierFixture("PT Banyak Toko"); // team 12's newest — first on My Supplier
const MAKMUR_JAYA = supplierFixture("UD Makmur Jaya"); // team 13's
const BATIK = supplierFixture("Batik Pekalongan Asli"); // team 15's newest — first on Other Supplier

const CAHAYA_STORE = 321n;
const MAKMUR_JAYA_STORE = channelFixture(341n);

const ID = "supplier-channel-picker";

const meta = {
  title: "Components/Pickers/SupplierChannelPickerTabs",
  component: SupplierChannelPicker,
  parameters: { docs: { description: { component: description } } },
  args: { teamId: 12n, onChange: fn() },
} satisfies Meta<typeof SupplierChannelPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openPicker(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByTestId(`${ID}-trigger`));
  const dialog = await screen.findByTestId(`${ID}-dialog`);
  await waitFor(() => expect(dialog).toBeVisible());

  return within(dialog);
}

type Dialog = ReturnType<typeof within>;

/** The debounced search, pasted whole. */
async function search(dialog: Dialog, term: string) {
  const box = dialog.getByTestId(`${ID}-search`);
  await userEvent.click(box);
  await userEvent.paste(term);
}

async function expectTab(dialog: Dialog, tab: "mine" | "others") {
  const other = tab === "mine" ? "others" : "mine";
  await waitFor(() => expect(dialog.getByTestId(`${ID}-tab-${tab}`)).toHaveAttribute("aria-selected", "true"), {
    timeout: 4000,
  });
  await expect(dialog.getByTestId(`${ID}-tab-${other}`)).toHaveAttribute("aria-selected", "false");
}

async function expectCounts(dialog: Dialog, mine: number, others: number) {
  await waitFor(
    () => {
      expect(dialog.getByTestId(`${ID}-tab-mine-count`)).toHaveTextContent(new RegExp(`^${mine}$`));
      expect(dialog.getByTestId(`${ID}-tab-others-count`)).toHaveTextContent(new RegExp(`^${others}$`));
    },
    { timeout: 4000 },
  );
}

/** The supplier rows on screen, by id. */
const rowIds = (dialog: Dialog) =>
  dialog
    .queryAllByTestId(new RegExp(`^${ID}-supplier-\\d+$`))
    .map((el: HTMLElement) => el.getAttribute("data-testid")!.replace(`${ID}-supplier-`, ""));

// NONE PICKED, THE TEAM KEEPS SUPPLIERS → MY SUPPLIER: only its own rows, each tab with its count, and no "Your team"
// badge — the tab says whose they are.
export const OpensOnMySupplier: Story = {
  name: "Opens on My Supplier",
  play: async ({ canvasElement }) => {
    const dialog = await openPicker(canvasElement);

    await expectTab(dialog, "mine");
    await dialog.findByTestId(`${ID}-supplier-${BANYAK.id}`, {}, { timeout: 4000 });
    await expect(rowIds(dialog).sort()).toEqual(["31", "32", "33", "35"]);
    await expectCounts(dialog, 4, 8);
    await expect(dialog.getByTestId(`${ID}-suppliers`)).not.toHaveTextContent("Your team");
    await expect(dialog.getByTestId(`${ID}-search`)).toHaveAttribute("placeholder", "Search your team's suppliers");
  },
};

// …and Other Supplier: every OTHER team's, never team 12's own; the search box names the tab.
export const OtherSupplierListsEveryOtherTeam: Story = {
  name: "Other Supplier · every other team's",
  play: async ({ canvasElement }) => {
    const dialog = await openPicker(canvasElement);
    await expectTab(dialog, "mine");

    await userEvent.click(dialog.getByTestId(`${ID}-tab-others`));
    await expectTab(dialog, "others");
    await dialog.findByTestId(`${ID}-supplier-${BATIK.id}`, {}, { timeout: 4000 });
    await expect(rowIds(dialog).sort()).toEqual(["34", "36", "37", "901", "902", "903", "904", "905"]);
    // Each row still names the team that keeps it, and no badge.
    await expect(dialog.getByTestId(`${ID}-supplier-${MAKMUR_JAYA.id}`)).toHaveTextContent("Toko Kenanga");
    await expect(dialog.getByTestId(`${ID}-suppliers`)).not.toHaveTextContent("Your team");
    await expect(dialog.getByTestId(`${ID}-search`)).toHaveAttribute("placeholder", "Search other teams' suppliers");
  },
};

// NONE OF ITS OWN (restock given 30) → it opens on Other Supplier, other teams' listed and no helper there; My Supplier
// says the team has none and links to Create Supplier (the-my-supplier-tab-links-to-create-supplier-when-empty).
export const OpensOnOtherSupplierWhenTheTeamHasNone: Story = {
  name: "None of its own · opens on Other Supplier",
  args: { createSupplierHref: "/inventories/suppliers" },
  beforeEach: () => noSuppliersForStory(12n),
  play: async ({ canvasElement }) => {
    const dialog = await openPicker(canvasElement);

    await expectTab(dialog, "others");
    await dialog.findByTestId(`${ID}-supplier-${BATIK.id}`, {}, { timeout: 4000 });
    await expectCounts(dialog, 0, 8);
    await expect(dialog.queryByTestId(`${ID}-create-supplier`)).toBeNull();

    await userEvent.click(dialog.getByTestId(`${ID}-tab-mine`));
    await waitFor(() => expect(dialog.getByTestId(`${ID}-empty`)).toHaveTextContent("Your team has no supplier yet."), {
      timeout: 4000,
    });
    await expect(dialog.getByTestId(`${ID}-create-supplier`)).toHaveAttribute("href", "/inventories/suppliers");
  },
};

// A LINE NAMING ANOTHER TEAM'S SUPPLIER opens on Other Supplier, the supplier and its store chosen.
export const OpensOnTheSeededSuppliersTab: Story = {
  name: "Seeded · another team's → Other Supplier",
  args: { value: { supplierId: MAKMUR_JAYA.id, supplierChannelId: MAKMUR_JAYA_STORE.id } },
  play: async ({ canvasElement }) => {
    const dialog = await openPicker(canvasElement);

    await expectTab(dialog, "others");
    await waitFor(() => expect(dialog.getByTestId(`${ID}-picked`)).toHaveTextContent(MAKMUR_JAYA.name), { timeout: 4000 });
    const row = await dialog.findByTestId(`${ID}-supplier-${MAKMUR_JAYA.id}`, {}, { timeout: 4000 });
    await expect(within(row).getByRole("radio")).toBeChecked();
    const store = await dialog.findByTestId(`${ID}-store-${MAKMUR_JAYA_STORE.id}`);
    await expect(within(store).getByRole("radio")).toBeChecked();
  },
};

// THE COUNTS ARE THE CURRENT SEARCH'S, the term stays when the tab changes, and each tab lists its half of the match.
export const CountsFollowTheSearch: Story = {
  name: "Search · counts follow it, kept across tabs",
  play: async ({ canvasElement }) => {
    const dialog = await openPicker(canvasElement);
    await expectCounts(dialog, 4, 8);

    await search(dialog, "Makmur");
    await expectCounts(dialog, 1, 1);
    await waitFor(() => expect(rowIds(dialog)).toEqual([String(SUMBER.id)]), { timeout: 4000 });

    await userEvent.click(dialog.getByTestId(`${ID}-tab-others`));
    await expectTab(dialog, "others");
    await expect(dialog.getByTestId(`${ID}-search`)).toHaveValue("Makmur");
    await waitFor(() => expect(rowIds(dialog)).toEqual([String(MAKMUR_JAYA.id)]), { timeout: 4000 });
    await expectCounts(dialog, 1, 1);

    // A search with no match in either tab: both 0, the existing no-match line.
    await userEvent.clear(dialog.getByTestId(`${ID}-search`));
    await search(dialog, "zzz");
    await expectCounts(dialog, 0, 0);
    await expect(dialog.getByTestId(`${ID}-empty`)).toHaveTextContent("No supplier matches this search.");
  },
};

// THE PICK SURVIVES A TAB CHANGE — the store column keeps it, Connect stays ready, and it is what Connect returns.
export const ThePickSurvivesATabSwitch: Story = {
  name: "Pick · kept across a tab change",
  play: async ({ args, canvasElement }) => {
    const dialog = await openPicker(canvasElement);
    await userEvent.click(await dialog.findByTestId(`${ID}-supplier-${CAHAYA.id}`, {}, { timeout: 4000 }));
    await userEvent.click(await dialog.findByTestId(`${ID}-store-${CAHAYA_STORE}`, {}, { timeout: 4000 }));
    await waitFor(() => expect(dialog.getByTestId(`${ID}-confirm`)).toBeEnabled());

    await userEvent.click(dialog.getByTestId(`${ID}-tab-others`));
    await dialog.findByTestId(`${ID}-supplier-${BATIK.id}`, {}, { timeout: 4000 });
    await expect(dialog.getByTestId(`${ID}-picked`)).toHaveTextContent(CAHAYA.name);
    await expect(within(dialog.getByTestId(`${ID}-store-${CAHAYA_STORE}`)).getByRole("radio")).toBeChecked();
    await expect(dialog.getByTestId(`${ID}-confirm`)).toBeEnabled();

    await userEvent.click(dialog.getByTestId(`${ID}-tab-mine`));
    const row = await dialog.findByTestId(`${ID}-supplier-${CAHAYA.id}`, {}, { timeout: 4000 });
    await expect(within(row).getByRole("radio")).toBeChecked();

    await userEvent.click(dialog.getByTestId(`${ID}-confirm`));
    await waitFor(() => expect(args.onChange).toHaveBeenCalledWith({ supplierId: CAHAYA.id, supplierChannelId: CAHAYA_STORE }));
  },
};

// A TAB CHANGE STARTS THAT TAB AT PAGE ONE — Other Supplier on page 2, over to My Supplier and back: page 1.
export const ATabChangeStartsAtPageOne: Story = {
  name: "Pages · a tab change starts at page one",
  beforeEach: () => addSupplierRows(manySuppliers(13n, 5)),
  play: async ({ canvasElement }) => {
    const dialog = await openPicker(canvasElement);
    await userEvent.click(dialog.getByTestId(`${ID}-tab-others`));
    await expectCounts(dialog, 4, 13);

    const first = await waitFor(() => {
      const ids = rowIds(dialog);
      expect(ids).toHaveLength(8);
      return ids;
    });
    await userEvent.click(await dialog.findByTestId(`${ID}-pager-next`));
    // The arrows alone: page 2 is the one ‹ goes back from.
    await waitFor(() => expect(dialog.getByTestId(`${ID}-pager-prev`)).toBeEnabled(), {
      timeout: 4000,
    });
    await waitFor(() => expect(rowIds(dialog)).toHaveLength(5), { timeout: 4000 });

    await userEvent.click(dialog.getByTestId(`${ID}-tab-mine`));
    await dialog.findByTestId(`${ID}-supplier-${BANYAK.id}`, {}, { timeout: 4000 });
    await userEvent.click(dialog.getByTestId(`${ID}-tab-others`));

    await waitFor(() => expect(dialog.getByTestId(`${ID}-pager-prev`)).toBeDisabled(), {
      timeout: 4000,
    });
    await waitFor(() => expect(rowIds(dialog)).toEqual(first), { timeout: 4000 });
  },
};
