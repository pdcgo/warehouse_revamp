import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { restockNotesForStory } from "../../../../.storybook/restockStub";
import { PHONE, TAG, TAG_VIEWPORTS, restockTagScenario } from "../../../../.storybook/restockTagKit";
import { asPlatformOnly } from "../../../../.storybook/sessionScenario";
import { atThePhonesFoot } from "../../../components/chrome/phoneFootStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { At501, At502, At503, WAREHOUSE_DETAIL_META, actionsIn, loaded } from "./kit";

// RESTOCK WAREHOUSE DETAIL — A PHONE'S TABS (the-phones-warehouse-restock-is-in-tabs): what each tab but Produk draws
// differently on a phone. Produk is the page's own Mobile story; the tabs themselves are there and in Layout.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Detail/PhoneTabs",
  ...WAREHOUSE_DETAIL_META,
  component: At503,
  parameters: { ...WAREHOUSE_DETAIL_META.parameters, viewport: { options: TAG_VIEWPORTS } },
  render: () => <At503 />,
  globals: PHONE,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function openTab(canvasElement: HTMLElement, key: string) {
  const canvas = await loaded(canvasElement);
  await userEvent.click(canvas.getByTestId(`restock-detail-tab-${key}`));
  return canvas.getByRole("tabpanel");
}

/** In a card of its own, the page's gutter around it, its words inside the border (a-phone-detail-pages-sections-are-not-cards). */
async function inACard(card: HTMLElement) {
  await expect(getComputedStyle(card).borderTopWidth).toBe("1px");
  await expect(Math.round(card.getBoundingClientRect().width)).toBe(window.innerWidth - 24);
}

/** Full width, a thumb's size, and at the foot of the screen — 12px of ground under it. */
async function atTheFoot(button: HTMLElement) {
  await atThePhonesFoot(button);
  await expect(Math.round(button.getBoundingClientRect().width)).toBe(window.innerWidth - 24);
  // …without making a short tab scroll.
  await expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(window.innerHeight);
}

// THE ACTS AT THE FOOT, ON PRODUK ONLY (a-phone-pages-main-act-is-the-big-button-at-the-foot) — a restock at the door:
// Terima the big button, Cetak its icon beside it; no act in the title's row, and none on another tab.
export const TheActsAreAtTheFoot: Story = {
  name: "Products · arrived, Accept big and Print its icon",
  render: () => <At502 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const accept = canvas.getByTestId("restock-action-accept-502");
    await atThePhonesFoot(accept);
    await expect(accept).toHaveTextContent("Accept");
    const print = canvas.getByTestId("restock-action-labels-502");
    await expect(print).toHaveAccessibleName("Print");
    await expect(print).not.toHaveTextContent("Print");
    await expect(print.getBoundingClientRect().right).toBeLessThan(accept.getBoundingClientRect().left);
    await expect(canvas.getByTestId("restock-detail-foot")).toContainElement(print);
    await expect(actionsIn(canvasElement)).toHaveLength(2);

    await openTab(canvasElement, "delivery");
    await expect(actionsIn(canvasElement)).toEqual([]);
  },
};

// STILL ON ITS WAY — the same foot, Tandai Tiba the icon.
export const TheActsOfAnOngoingOne: Story = {
  name: "Products · ongoing, Accept big and Set Arrived its icon",
  render: () => <At501 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await atThePhonesFoot(canvas.getByTestId("restock-action-accept-501"));
    await expect(canvas.getByTestId("restock-action-sign-501")).toHaveAccessibleName("Set Arrived");
    await expect(canvas.getByTestId("restock-action-sign-501")).not.toHaveTextContent("Set Arrived");
  },
};

// KIRIMAN IS A LIST (the-phones-delivery-facts-are-a-list) — a fact a row: its icon, its name, its value under the name.
export const TheDeliveryIsAListOfFacts: Story = {
  name: "Delivery · a list, each fact by its icon",
  play: async ({ canvasElement }) => {
    const panel = await openTab(canvasElement, "delivery");
    const list = within(panel).getByTestId("restock-detail-facts-list");

    for (const name of ["From", "Courier", "Courier COD", "Label photo", "Created", "Arrived"]) {
      const label = within(list).getByText(name);
      await expect(getComputedStyle(label).fontSize).toBe("13px");
      // The icon's square is on the label's left, level with its top.
      const square = label.parentElement!.previousElementSibling!;
      await expect(square.querySelector("svg")).not.toBeNull();
      await expect(square.getBoundingClientRect().right).toBeLessThanOrEqual(label.getBoundingClientRect().left);
    }

    const from = within(list).getByTestId("restock-detail-from");
    await expect(from).toHaveTextContent("Toko Melati");
    await expect(getComputedStyle(from).fontSize).toBe("14px");
    await expect(getComputedStyle(from).fontWeight).toBe("700");
    // Of the charge only the figure is bold; its note and who is billed are not.
    await expect(getComputedStyle(within(list).getByTestId("restock-detail-courier-charge")).fontWeight).toBe("700");
    await expect(getComputedStyle(within(list).getByTestId("restock-detail-courier-charge-owed")).fontWeight).toBe("400");
  },
};

// TAMBAH TAG AT THE FOOT, IN A SHEET (a-phone-adds-a-tag-in-a-sheet) — the tags in a card, no add box in it; the button
// opens a bottom sheet with the search and the tags this restock has not got, a tap puts one on and shuts the sheet.
export const AddTagOpensASheet: Story = {
  name: "Tags · Add Tag at the foot, in a sheet",
  play: async ({ canvasElement }) => {
    const panel = await openTab(canvasElement, "tags");
    await inACard(within(panel).getByTestId("restock-tags-card"));
    await expect(within(panel).queryByTestId("restock-tag-add-input")).toBeNull();
    // The floor crew manages no tags: Add Tag is the one button.
    await expect(within(panel).queryByTestId("restock-tag-manage")).toBeNull();
    const add = within(panel).getByTestId("restock-tag-add-open");
    await atTheFoot(add);

    await userEvent.click(add);
    const sheet = await screen.findByTestId("restock-tag-add-sheet");
    await waitFor(() => expect(within(sheet).getByTestId("restock-tag-add-options")).toBeVisible());
    // The keyboard waits for a tap on the search.
    await expect(within(sheet).getByTestId("restock-tag-add-search")).not.toHaveFocus();
    // Not the one it carries already, nor — before a word of it is typed — one that is not theirs to put on.
    await expect(within(sheet).queryByTestId(`restock-tag-add-option-${TAG.retur}`)).toBeNull();
    await expect(within(sheet).queryByTestId(`restock-tag-add-option-${TAG.audit}`)).toBeNull();
    const prioritas = within(sheet).getByTestId(`restock-tag-add-option-${TAG.prioritas}`);
    await expect(prioritas.offsetHeight).toBeGreaterThanOrEqual(44);

    await userEvent.click(prioritas);
    await waitFor(() => expect(screen.queryByTestId("restock-tag-add-sheet")).toBeNull());
    await expect(within(panel).getByTestId(`restock-tag-${TAG.prioritas}`)).toBeVisible();
    await expect(restockTagScenario.calls).toEqual([
      { rpc: "RestockRequestTagAdd", teamId: 11n, requestId: 503n, tagId: TAG.prioritas },
    ]);
  },
};

// THE SAME SHEET MAKES A TAG, and greys what the reader may not put on — the add box's own rules (RestockTagAdder), the
// sheet one height whatever is typed.
export const TheSheetMakesATag: Story = {
  name: "Tags · the sheet makes a tag",
  play: async ({ canvasElement }) => {
    const panel = await openTab(canvasElement, "tags");
    await userEvent.click(within(panel).getByTestId("restock-tag-add-open"));
    const sheet = await screen.findByTestId("restock-tag-add-sheet");
    await waitFor(() => expect(within(sheet).getByTestId("restock-tag-add-options")).toBeVisible());
    const height = sheet.offsetHeight;
    const search = within(sheet).getByTestId("restock-tag-add-search");

    await userEvent.type(search, "audit gudang", { delay: null });
    const audit = await within(sheet).findByTestId(`restock-tag-add-option-${TAG.audit}`);
    await expect(audit).toBeDisabled();
    await expect(audit).toHaveTextContent("Admin only");
    await expect(within(sheet).queryByTestId("restock-tag-add-create-custom")).toBeNull();

    await userEvent.clear(search);
    await userEvent.type(search, "Rak Penuh", { delay: null });
    const create = await within(sheet).findByTestId("restock-tag-add-create-custom");
    await expect(sheet.offsetHeight).toBe(height);
    await userEvent.click(create);

    await waitFor(() => expect(screen.queryByTestId("restock-tag-add-sheet")).toBeNull());
    await expect(within(panel).getByText("Rak Penuh")).toBeVisible();
    await expect(restockTagScenario.calls).toEqual([
      { rpc: "RestockTagCreate", name: "Rak Penuh" },
      { rpc: "RestockRequestTagAdd", teamId: 11n, requestId: 503n, tagId: 16n },
    ]);
  },
};

// KELOLA TAG AT THE FOOT (a-phones-tab-button-sits-at-the-foot) — Root's button, across the screen over the tab bar, Tambah
// Tag right over it.
// Nothing is opened here, so both are seen.
export const ManageTagsSitsAtTheFoot: Story = {
  name: "Tags · an admin's two buttons at the foot",
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [])();
    asTeam(11n)();
  },
  play: async ({ canvasElement }) => {
    const panel = await openTab(canvasElement, "tags");
    const manage = await within(panel).findByTestId("restock-tag-manage");
    await atTheFoot(manage);
    const add = within(panel).getByTestId("restock-tag-add-open");
    await expect(Math.round(manage.getBoundingClientRect().top - add.getBoundingClientRect().bottom)).toBe(8);
  },
};

// KELOLA TAG OPENS A SHEET TOO — at the screen's foot and its full width, as Tambah Tag's; a rename in it keeps its place.
export const ManageTagsOpensASheet: Story = {
  ...ManageTagsSitsAtTheFoot,
  name: "Tags · Manage Tags, in a sheet",
  play: async ({ canvasElement }) => {
    const panel = await openTab(canvasElement, "tags");
    await userEvent.click(await within(panel).findByTestId("restock-tag-manage"));
    const sheet = await screen.findByTestId("restock-tag-manage-dialog");
    await waitFor(() => expect(Math.round(sheet.getBoundingClientRect().bottom)).toBe(window.innerHeight));
    await expect(sheet.offsetWidth).toBe(window.innerWidth);
    await expect(sheet.getBoundingClientRect().top).toBeGreaterThan(60);
    const height = sheet.offsetHeight;
    await userEvent.click(within(sheet).getByTestId(`restock-tag-manage-rename-${TAG.lebaran}`));
    await expect(within(sheet).getByTestId("restock-tag-manage-name-input")).toHaveValue("Lebaran 2026");
    await expect(sheet.offsetHeight).toBe(height);
    await expect(sheet.scrollWidth).toBeLessThanOrEqual(sheet.clientWidth);
    await userEvent.click(within(sheet).getByTestId("restock-tag-manage-cancel"));

    // A delete still asks first, over the sheet.
    await userEvent.click(within(sheet).getByTestId(`restock-tag-manage-delete-${TAG.lebaran}`));
    const ask = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(ask).toBeVisible());
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("confirm-action")).toBeNull());
    await expect(sheet).toBeVisible();
  },
};

// TAMBAH CATATAN AT THE FOOT, the notes over it — it opens the sheet as before.
export const AddNoteSitsAtTheFoot: Story = {
  name: "Notes · Add Note at the foot",
  play: async ({ canvasElement }) => {
    const panel = await openTab(canvasElement, "note");
    await within(panel).findByTestId("restock-note-list");
    // The notes are in a card; the button is not.
    const card = within(panel).getByTestId("restock-note-card");
    await inACard(card);
    const add = within(panel).getByTestId("restock-note-add-open");
    await expect(card.contains(add)).toBe(false);
    await atTheFoot(add);

    await userEvent.click(add);
    await waitFor(() => expect(screen.getByTestId("restock-note-add-sheet")).toBeVisible());
  },
};

// WHILE THE NOTES RUN PAST THE SCREEN THE BUTTON STAYS AT ITS FOOT (a-foot-button-takes-the-tab-bars-place) — and at the
// end of the scroll the last note is clear of it.
export const ManyNotesKeepTheButton: Story = {
  name: "Notes · many, the button stays at the foot",
  beforeEach: () =>
    restockNotesForStory(
      503n,
      [1n, 2n, 3n, 4n, 5n].map((n) => ({
        side: "selling" as const,
        note: `Catatan ${n}: ${"kardus penyok di sudut, isi aman. ".repeat(5)}`,
        by: 7n,
        at: 1_790_000_000n + n * 3600n,
      })),
    ),
  play: async ({ canvasElement }) => {
    const panel = await openTab(canvasElement, "note");
    const list = await within(panel).findByTestId("restock-note-list");
    await waitFor(() => expect(list.getBoundingClientRect().bottom).toBeGreaterThan(window.innerHeight));

    const add = within(panel).getByTestId("restock-note-add-open");
    await atThePhonesFoot(add);

    window.scrollTo(0, document.documentElement.scrollHeight);
    await waitFor(() => expect(list.getBoundingClientRect().bottom).toBeLessThanOrEqual(add.getBoundingClientRect().top));
  },
};

// NO NOTE YET — said with its icon and what a note is for (an-empty-list-shows-a-hint), the button still at the foot.
export const NoNotesYet: Story = {
  name: "Notes · none yet",
  render: () => <At502 />,
  play: async ({ canvasElement }) => {
    const panel = await openTab(canvasElement, "note");
    const empty = await within(panel).findByTestId("restock-note-empty");

    await expect(empty).toHaveTextContent("No notes yet.");
    await expect(empty).toHaveTextContent("The selling team and the warehouse both read it.");
    await expect(empty.querySelector("svg")).not.toBeNull();
    await atTheFoot(within(panel).getByTestId("restock-note-add-open"));
  },
};

// RIWAYAT IN A CARD — as Tag and Catatan; Kiriman's list, like Produk, lies on the page.
export const TheTrailIsInACard: Story = {
  name: "Timeline · in a card",
  play: async ({ canvasElement }) => {
    const panel = await openTab(canvasElement, "timeline");
    await inACard(within(panel).getByTestId("restock-detail-timeline-card"));

    const delivery = await openTab(canvasElement, "delivery");
    await expect(getComputedStyle(delivery).borderTopWidth).toBe("0px");
    await expect(Math.round(within(delivery).getByTestId("restock-detail-facts-list").getBoundingClientRect().width)).toBe(
      window.innerWidth - 24,
    );
  },
};

// THE BOX CARDS' SHARE IS SHORT ON A PHONE, AND NEVER CUT — *96,7% of 30*, on the narrowest phone too; a desktop says the
// 30 are what was ordered (the-restock-pages-box-cards-say-their-share).
export const TheShareIsShortAndWhole: Story = {
  name: "Products · the cards' share, whole",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const [key, words] of [
      ["received", "96,7% of 30"],
      ["good", "90% of 30"],
      ["broken", "6,7% of 30"],
      ["missing", "3,3% of 30"],
    ] as const) {
      const line = within(canvas.getByTestId(`restock-detail-stat-${key}`)).getByText(words);
      await expect(line.scrollHeight).toBeLessThanOrEqual(line.clientHeight + 1);
      await expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth);
    }
  },
};

// THE SUMMARY IS SMALL ON A PHONE (a-phones-text-is-a-size-up) — the figures 16px, still Lato Black, their names and lines
// 12; the lead stands over two rows at the left, its figure larger (an-odd-strip-stands-its-lead-tall).
export const TheSummaryIsSmall: Story = {
  name: "Products · the summary, small",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const cardOf = (key: string) => canvas.getByTestId(`restock-detail-stat-${key}`);
    const figureOf = (key: string) => getComputedStyle(within(cardOf(key)).getByTestId(`restock-detail-stat-${key}-value`));
    for (const key of ["received", "good", "broken", "missing"]) {
      await expect([figureOf(key).fontSize, figureOf(key).fontWeight]).toEqual(["16px", "900"]);
      await expect(cardOf(key).offsetHeight).toBeLessThanOrEqual(80);
    }
    await expect(parseFloat(figureOf("products").fontSize)).toBeGreaterThan(24);
    await expect(cardOf("products").getBoundingClientRect().right).toBeLessThan(cardOf("received").getBoundingClientRect().left);
    await expect(cardOf("products").getBoundingClientRect().bottom).toBeGreaterThan(cardOf("good").getBoundingClientRect().top);
    await expect(getComputedStyle(within(canvas.getByTestId("restock-detail-stat-good")).getByText("90% of 30")).fontSize).toBe("12px");
  },
};

// NOTHING UNDER 13px IN ANY TAB, and nothing over 14 but the title (a-phones-text-is-a-size-up) — the summary's
// cards are their own, above, and a step's date and person are a step smaller still: 12.
export const TheTextIsNeitherSmallNorLarge: Story = {
  name: "Every tab · text 13 to 14px",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const key of ["products", "delivery", "tags", "note", "timeline"]) {
      const panel = await openTab(canvasElement, key);
      if (key === "note") await within(panel).findByTestId("restock-note-list");
      const off = [...canvas.getByTestId("restock-detail-page").querySelectorAll<HTMLElement>("*")]
        .filter((el) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()))
        .filter((el) => !el.closest("[aria-hidden='true'], h1, h2, [data-testid='restock-detail-stats'], [data-testid='restock-detail-title'], [data-testid$='-head']"))
        .filter((el) => {
          const px = parseFloat(getComputedStyle(el).fontSize);
          return px < 13 || px > 14;
        })
        .map((el) => `${key}: ${getComputedStyle(el).fontSize} ${el.textContent}`);
      await expect(off).toEqual([]);

      const heads = [...panel.querySelectorAll<HTMLElement>("[data-testid$='-head']")];
      await expect(heads.length > 0).toBe(key === "note" || key === "timeline");
      for (const head of heads) {
        for (const part of head.querySelectorAll<HTMLElement>("[data-testid$='-at'], [data-testid$='-by'] > *")) {
          await expect(getComputedStyle(part).fontSize).toBe("12px");
        }
      }
    }
  },
};
