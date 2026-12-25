import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../.storybook/heldClock";
import { customShipmentListTerms, customShipmentScenario } from "../../../.storybook/customShipmentScenario";
import { customShipmentClient } from "../../api/clients";
import { pickRowMenuItem, rightClickRow, rowMenuOrder } from "../../components/chrome/rowMenuStory";
import { PHONE, SELLING_META, sellingAt } from "../../features/customShipment/storyKit";
import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { formatUnixDateTime } from "../../lib/datetime";
import { searchMarks } from "../../components/chrome/searchMarkStory";
import { aWordIsOneRead } from "../../components/chrome/settledSearchStory";
import { userEvent } from "../../lib/userEventStory";

// KIRIM PAKET — the selling team's list of its custom shipments (docs/business/custom_shipments/context_decision.md,
// the-custom-shipments-prototype-is-accepted), live: CustomShipmentList through the stub transport
// (.storybook/customShipmentStub.ts), paged and filtered by the server.
//
// Toko Melati (12) sees its seven: 801 requested · 802 picked · 803 a reship requested · 804 handed over · 805 a reship
// handed over · 806 cancelled · 808 picked — never Toko Kenanga's 807.

const Routed = sellingAt("/inventories/custom-shipments");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/List",
  component: Routed,
  ...SELLING_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("custom-shipment-row-801", {}, { timeout: 4000 });
  return canvas;
}

const rowIds = (canvasElement: HTMLElement) =>
  Array.from(within(canvasElement).getByTestId("custom-shipments-table").querySelectorAll("[data-testid^='custom-shipment-row-']")).map(
    (row) => row.getAttribute("data-testid")!.replace("custom-shipment-row-", ""),
  );

const lastListRequest = () => customShipmentScenario.calls.filter((c) => c.rpc === "CustomShipmentList").at(-1)?.req;

// THE TEAM'S OWN PARCELS, newest first — the kind on each, who it goes to, from which warehouse, the step it is at, what
// is in it, how it travels and who pays, and the sample's value (the team sees what its samples are worth). The list is
// the server's page: asked as the team, page 1 of 20.
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(rowIds(canvasElement)).toEqual(["808", "806", "805", "804", "803", "802", "801"]);
    await expect(canvas.queryByTestId("custom-shipment-row-807")).toBeNull();
    await expect(lastListRequest()).toMatchObject({ teamId: 12n, page: { page: 1, limit: 20 } });

    const sample = within(canvas.getByTestId("custom-shipment-row-801"));
    await expect(sample.getByTestId("custom-shipment-kind-sample")).toBeVisible();
    await expect(sample.getByTestId("custom-shipment-status-requested")).toBeVisible();
    await expect(sample.getByTestId("custom-shipment-recipient-801")).toHaveTextContent("Rina Kusuma");
    await waitFor(() => expect(sample.getByTestId("custom-shipment-other-801")).toHaveTextContent("Gudang Pusat"));
    await expect(sample.getByTestId("custom-shipment-pay-801")).toHaveTextContent("Not yet entered");
    await expect(sample.getByTestId("custom-shipment-pay-801")).toHaveTextContent("Paid by the warehouse");
    await expect(sample.getByTestId("custom-shipment-value-801")).toHaveTextContent("195.000");

    // A reship's value is none of the stock's — it took nothing from a rack.
    const reship = within(canvas.getByTestId("custom-shipment-row-803"));
    await expect(reship.getByTestId("custom-shipment-kind-reship")).toBeVisible();
    await expect(reship.getByTestId("custom-shipment-value-803")).toHaveTextContent("—");

    // The team's own ongkir, and the one the warehouse paid at the handover.
    await expect(canvas.getByTestId("custom-shipment-pay-802")).toHaveTextContent(/18\.000.*Paid by the team/);
    await expect(canvas.getByTestId("custom-shipment-pay-804")).toHaveTextContent(/12\.000.*Paid by the warehouse/);
    await expect(canvas.getByTestId("custom-shipment-pager")).toBeVisible();
  },
};

// A PHONE READS EACH PARCEL AS A CARD (every-page-has-a-mobile-story): the page names itself with Paket Baru as its ＋, the
// statuses are pills, the card draws no ⋯ — a hold opens its acts, and a line over the cards says so — and nothing runs
// past the screen's edge.
export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await expect(canvas.getByTestId("custom-shipments-table")).toHaveAttribute("data-layout", "phone");
    await expect(canvasElement.querySelector("table")).toBeNull();
    await expect(canvas.getByRole("heading", { name: "Custom Shipments" })).toBeVisible();
    await expect(canvas.getByTestId("open-create-custom-shipment")).toHaveAccessibleName("New Parcel");
    await expect(canvas.queryByTestId("custom-shipment-actions-802")).toBeNull();
    await expect(canvas.getByTestId("custom-shipments-hold-hint")).toHaveTextContent("hold it for actions");
    await fitsTheScreen(canvasElement);
  },
};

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

// THE STATUS TABS cut the list to one step ON THE SERVER, and say so in the URL (a-lists-filters-live-in-the-url).
export const ATabNarrowsToItsStatus: Story = {
  name: "A tab narrows to its status",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-tab-picked"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["808", "802"]));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("status=picked"));
    await expect(lastListRequest()).toMatchObject({ filter: { status: 2 } });

    await userEvent.click(canvas.getByTestId("custom-shipment-tab-cancelled"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["806"]));
  },
};

// THE KIND is one filter in the strip — Kirim balik ke supplier leaves the two reships.
export const TheKindFilterNarrows: Story = {
  name: "The kind filter narrows",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-kind"));
    const option = await within(canvasElement).findByTestId("custom-shipment-kind-option-reship");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["805", "803"]));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("kind=reship"));
    await expect(lastListRequest()).toMatchObject({ filter: { kind: 2 } });
  },
};

// THE SEARCH IS THE SERVER'S, sent once typing pauses — the whole term in one request (pasted here as a person's quick
// typing would land), never one request per letter.
export const TheSearchSendsTheWholeTerm: Story = {
  name: "The search sends the whole term",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-search"));
    await userEvent.paste("Dimas");

    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["808"]));
    await expect(customShipmentListTerms().filter((q) => q !== "")).toEqual(["Dimas"]);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("q=Dimas"));
  },
};

// NO LETTER MINIMUM (a-product-picker-needs-no-two-letters' spirit): ONE letter is asked of the server as typed — here
// nothing matches it, so the list says so and offers to clear the search.
export const OneLetterIsSearchedToo: Story = {
  name: "One letter is searched too",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-search"));
    await userEvent.paste("x");

    await waitFor(() => expect(customShipmentListTerms()).toContain("x"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipments-empty")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("custom-shipments-empty-clear"));
    await waitFor(() => expect(rowIds(canvasElement)).toHaveLength(7));
  },
};

// THE ROW'S ⋯ OFFERS WHAT THE STEP ALLOWS (sellingActions), after Ubah Tag: a requested parcel — Edit Shipping Cost, whoever
// pays, then Cancel, last after a rule; a picked one — Edit Shipping Cost (no cancel once the goods are in the basket); a
// handed-over one — Ubah Tag alone.
export const EachRowOffersWhatItsStepAllows: Story = {
  name: "Each row offers what its step allows",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const order = async (id: string) => {
      const { menu } = await rightClickRow(canvas.getByTestId(`custom-shipment-row-${id}`), `custom-shipment-row-menu-${id}`);
      const ids = rowMenuOrder(menu);
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByTestId(`custom-shipment-row-menu-${id}`)).toBeNull());
      return ids;
    };

    await expect(await order("801")).toEqual([
      "custom-shipment-row-menu-801-title",
      "custom-shipment-action-edit-tags-801",
      "custom-shipment-action-edit-cost-801",
      "custom-shipment-row-menu-801-rule",
      "custom-shipment-action-cancel-801",
    ]);
    await expect(await order("802")).toEqual([
      "custom-shipment-row-menu-802-title",
      "custom-shipment-action-edit-tags-802",
      "custom-shipment-action-edit-cost-802",
    ]);
    await expect(await order("804")).toEqual(["custom-shipment-row-menu-804-title", "custom-shipment-action-edit-tags-804"]);
  },
};

// A CANCEL FROM THE ROW'S MENU — the server's write, and the list re-reads: 801 moves to Cancelled where it stands.
export const ARowCancelsFromItsMenu: Story = {
  name: "A row cancels from its menu",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const { menu } = await rightClickRow(canvas.getByTestId("custom-shipment-row-801"), "custom-shipment-row-menu-801");
    await pickRowMenuItem(menu, "custom-shipment-action-cancel-801");
    await userEvent.click(await screen.findByTestId("confirm-action"));

    await waitFor(() =>
      expect(within(canvas.getByTestId("custom-shipment-row-801")).getByTestId("custom-shipment-status-cancelled")).toBeVisible(),
    );
    await expect(customShipmentScenario.calls.filter((c) => c.rpc === "CustomShipmentCancel").map((c) => c.req)).toEqual([
      expect.objectContaining({ teamId: 12n, id: 801n }),
    ]);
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

// A TYPED WORD IS ONE READ, AND ITS KEYS DRAW THE SEARCH BOX ALONE (#501,
// the-list-searches-settle-in-their-box-warehouse-first): the box holds the word while it is typed (SettledSearch) and
// hands the list the word once typing pauses — no key draws the strip, so none draws the page or a row, and no prefix
// of the word is ever asked.
export const ATypedWordIsOneRead: Story = {
  name: "A typed word is one read",
  play: async ({ canvasElement }) => {
    await aWordIsOneRead(canvasElement, {
      search: "custom-shipment-search",
      strip: "custom-shipment-filters",
      word: "pick",
      reads: [[customShipmentClient, "customShipmentList"]],
    });
  },
};

// THE SEARCH MARKS WHAT IT FOUND (a-search-marks-what-it-found) — in the recipient's name, in the product's, and the parcel's
// own number only when it is the whole term, as the server matches it.
export const TheSearchMarksWhatItFound: Story = {
  name: "The search marks what it found",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const search = "custom-shipment-search";

    await searchMarks(canvasElement, { search, term: "rina", row: "custom-shipment-row-801", marks: ["Rina"] });
    await searchMarks(canvasElement, { search, term: "#801", row: "custom-shipment-row-801", marks: ["#801"] });
  },
};
