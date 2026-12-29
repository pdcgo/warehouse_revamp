import type { Meta, StoryObj } from "@storybook/react-vite";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@chakra-ui/react";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { resetRestockStub, restockAsCreatedBatchForStory, restockNotesOf, restockWire } from "../../../../.storybook/restockStub";
import { restockWriteScenario } from "../../../../.storybook/restockWriteScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { RestockKind, RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import i18n from "../../../i18n/config";
import { restockClient } from "../../../api/clients";
import { userEvent } from "../../../lib/userEventStory";
import { RestockFormPage } from "../index";
import {
  ARRIVED,
  BERAS,
  CAHAYA,
  CAHAYA_STORE,
  EditAccepted,
  EditArrived,
  EditOngoing,
  FORM_META,
  loaded,
  ONGOING,
  pickProducts,
} from "./kit";

// RESTOCK FORM — an edit, by status and by team — on a phone, by another team, arrived (the lines stay open, a line
// may be added with a note), and accepted (not editable).
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Restock/Form/Edit",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * 502 holds BOTH of the products on team 12's restocks, so its picker has nothing new to add. For the add-a-line
 * rule, this beforeEach takes Beras off 502 for one story — so it can come back as a product found in the box — and
 * puts it back after.
 */
function arrivedWithoutBeras() {
  const saved = ARRIVED.items;
  ARRIVED.items = saved.filter((l) => l.productId !== BERAS);
  resetRestockStub();

  return () => {
    ARRIVED.items = saved;
    resetRestockStub();
  };
}

// …and an ongoing restock on a phone, its lines filled.
export const MobileEdit: Story = {
  name: "Phone · an edit",
  globals: { viewport: { value: "mobile1" } },
  render: () => <EditOngoing />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");

    await expect(canvas.getByTestId("restock-line-0")).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// The warehouse can READ the restock, so its detail call succeeds — but only the raising team edits it.
export const NotTheRaisingTeam: Story = {
  name: "Not the raising team",
  render: () => <EditOngoing />,
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-not-editable");

    await expect(canvas.getByTestId("restock-not-editable-reason")).toHaveTextContent("Only the team that raised");
    await expect(canvas.queryByTestId("submit-restock")).toBeNull();
  },
};

// the-lines-stay-editable-until-accepted: while ARRIVED the payment and the parcel are closed — and say why — while
// each line's count, total and note stay open, and no stored line can be removed or re-connected.
export const ArrivedClosesTheHeaderAndKeepsTheLines: Story = {
  name: "Arrived · lines only",
  render: () => <EditArrived />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");

    await expect(canvas.getByTestId("restock-arrived-banner")).toBeVisible();
    await expect(canvas.getByTestId(`restock-status-${RestockRequestStatus.ARRIVED}`)).toBeInTheDocument();
    await expect(canvas.getByTestId("restock-header-locked")).toBeVisible();

    await expect(canvas.getByTestId("restock-finance-account")).toBeDisabled();
    await expect(canvas.getByTestId("restock-invoice-ref")).toBeDisabled();
    await expect(canvas.getByTestId("restock-receipt")).toBeDisabled();
    await expect(canvas.getByTestId("restock-shipping-cost")).toBeDisabled();
    // The restock's note is not in an edit at all (a-restocks-notes-are-a-timeline-added-to-never-edited).
    await expect(canvas.queryByTestId("restock-note")).toBeNull();
    await expect(within(canvas.getByTestId("restock-courier")).getByRole("combobox")).toBeDisabled();
    // The resi's photo is a drop box now — shut too (FileDropField).
    await expect(canvas.getByTestId("restock-receipt-drop")).toHaveAttribute("data-disabled");

    // The lines stay open …
    await expect(canvas.getByTestId("restock-qty-0")).toBeEnabled();
    await expect(canvas.getByTestId("restock-total-price-0")).toBeEnabled();
    await expect(canvas.getByTestId("restock-line-0-note")).toBeEnabled();
    await expect(canvas.getByTestId("restock-line-0-note")).toHaveValue("extra stock — 2 bonus dari supplier");

    // … but none can be removed, and none re-connected (lines-can-be-added-not-removed-while-arrived).
    await expect(canvas.queryByTestId("restock-remove-0")).toBeNull();
    await expect(canvas.queryByTestId("restock-remove-1")).toBeNull();
    await expect(canvas.queryByTestId("restock-line-0-picker-trigger")).toBeNull();
    await expect(canvas.queryByTestId("restock-line-0-supplier-clear")).toBeNull();

    // No supplier for all while the box is at the door — the stored lines' suppliers are closed
    // (the-supplier-leads-the-produk-card).
    await expect(canvas.queryByTestId("restock-all-supplier")).toBeNull();
  },
};

// lines-can-be-added-not-removed-while-arrived: a product found in the box can be ADDED — with a note — and that new
// line, never saved, can still be dropped; the stored one cannot. a-line-added-after-arrival-names-its-supplier: the
// added line may connect where it was bought, while the stored line's supplier stays closed.
export const ArrivedAddsALineOnlyWithANote: Story = {
  name: "Arrived · add with a note",
  render: () => <EditArrived />,
  beforeEach: arrivedWithoutBeras,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");
    await canvas.findByTestId("restock-line-0");

    await pickProducts(canvas, [BERAS]);

    const added = await canvas.findByTestId("restock-line-1");
    await expect(within(added).getByTestId("restock-line-1-added")).toBeInTheDocument();
    await expect(canvas.queryByTestId("restock-remove-0")).toBeNull();
    await expect(canvas.getByTestId("restock-remove-1")).toBeInTheDocument();

    // The added line can say where it came from; the stored one cannot be re-connected.
    await expect(canvas.queryByTestId("restock-line-0-picker-trigger")).toBeNull();
    await userEvent.click(canvas.getByTestId("restock-line-1-picker-trigger"));
    const dialog = within(await screen.findByTestId("restock-line-1-picker-dialog"));
    await fillIn(dialog.getByTestId("restock-line-1-picker-search"), "Cahaya");
    await userEvent.click(await dialog.findByTestId(`restock-line-1-picker-supplier-${CAHAYA.id}`, {}, { timeout: 4000 }));
    await userEvent.click(await dialog.findByTestId(`restock-line-1-picker-store-${CAHAYA_STORE}`, {}, { timeout: 4000 }));
    await userEvent.click(dialog.getByTestId("restock-line-1-picker-confirm"));
    await waitFor(() => expect(canvas.getByTestId("restock-line-1-supplier-shown")).toHaveTextContent("Cahaya Abadi"));

    // Its total, which every product carries (the-count-and-total-are-required) …
    await fillIn(canvas.getByTestId("restock-total-price-1"), "65000");

    // … but no note, no save.
    await expect(canvas.getByTestId("submit-restock")).toBeDisabled();
    await waitFor(() => expect(canvas.getByTestId("restock-form-missing-newLineNote")).toBeInTheDocument());

    await fillIn(canvas.getByTestId("restock-line-1-note"), "ada di dalam paket");

    await waitFor(() => expect(canvas.getByTestId("submit-restock")).toBeEnabled());
    await userEvent.click(canvas.getByTestId("submit-restock"));
    // Reached by a link (no screen opened it), so the save lands on the list (a-form-returns-where-it-was-opened).
    await canvas.findByTestId("at-restock-list", {}, { timeout: 4000 });
  },
};

// a-restock-is-edited-only-while-ongoing: an accepted restock opens as "cannot be edited", not as a form the server
// would refuse.
export const AnAcceptedRestockIsNotEditable: Story = {
  name: "Accepted · not editable",
  render: () => <EditAccepted />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-not-editable");

    await expect(canvas.getByTestId(`restock-status-${RestockRequestStatus.ACCEPTED}`)).toBeInTheDocument();
    await expect(canvas.queryByTestId("submit-restock")).toBeNull();

    // Reached by a link, so back is the list (a-form-returns-where-it-was-opened).
    await userEvent.click(canvas.getByTestId("restock-not-editable-back"));
    await canvas.findByTestId("at-restock-list");
  },
};

// ── A re-read under the open form (#122) ────────────────────────────────────────────────────────

// A story-only control standing in for "something made the restock stale" — another write invalidates `restock`, and
// the restock answers again under the open form.
function StoryReread() {
  const client = useQueryClient();

  return (
    <Button size="xs" mt="4" data-testid="story-reread" onClick={() => void client.invalidateQueries({ queryKey: ["restock"] })}>
      Read the restock again
    </Button>
  );
}

const EditOngoingWithReread = routedPage(
  [
    {
      path: "/inventories/restock/:requestId/edit",
      element: (
        <>
          <RestockFormPage key="edit" />
          <StoryReread />
        </>
      ),
    },
    marker("/inventories/restock/:requestId", "at-restock-detail"),
    marker("/inventories/restock", "at-restock-list"),
  ],
  `/inventories/restock/${ONGOING.id}/edit`,
);

let detailAnswers = 0;

/**
 * A RE-READ NEVER OVERWRITES WHAT IS BEING TYPED — the draft is seeded ONCE per restock. The restock answers again,
 * changed meanwhile (its order id and note rewritten elsewhere), and the order id being typed stays exactly as typed.
 */
export const ARereadKeepsWhatWasTyped: Story = {
  name: "A re-read of the restock keeps what was typed",
  beforeEach: () => {
    detailAnswers = 0;
    const real = restockClient.restockRequestDetail.bind(restockClient);
    const spy = spyOn(restockClient, "restockRequestDetail").mockImplementation(async (req, options) => {
      const res = await real(req, options);
      detailAnswers += 1;
      if (detailAnswers === 1 || !res.request) return res;

      return { ...res, request: { ...res.request, note: "Rewritten elsewhere", invoiceRefId: "INV-ELSEWHERE" } };
    });

    return () => spy.mockRestore();
  },
  render: () => <EditOngoingWithReread />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");
    await waitFor(() => expect(canvas.getByTestId("restock-line-0")).toBeVisible(), { timeout: 5000 });

    const invoice = canvas.getByTestId("restock-invoice-ref");
    await userEvent.clear(invoice);
    await userEvent.type(invoice, "INV-77", { delay: 30 });

    await userEvent.click(canvas.getByTestId("story-reread"));
    await waitFor(() => expect(detailAnswers).toBe(2));
    // The answer is in: give it a render to land on the form.
    await new Promise((resolve) => setTimeout(resolve, 200));

    await expect(canvas.getByTestId("restock-invoice-ref")).toHaveValue("INV-77");
  },
};

// THE NOTE LEFT THE EDIT FORM (a-restocks-notes-are-a-timeline-added-to-never-edited) — an edit shows no restock-level
// Catatan and its save SENDS NO NOTE (backlog #218: the request has none): a note is added on the restock's timeline,
// never rewritten by an edit, so the timeline reads as it did. The line notes stay.
export const AnEditSendsNoNote: Story = {
  name: "The note is not edited here",
  render: () => <EditOngoing />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");
    await waitFor(() => expect(canvas.getByTestId("restock-line-0")).toBeVisible(), { timeout: 5000 });

    await expect(canvas.queryByTestId("restock-note")).toBeNull();
    await expect(canvas.queryByTestId("restock-note-count")).toBeNull();
    // A line with no note keeps it behind Tambah Catatan.
    await expect(canvas.getByTestId("restock-line-0-note-open")).toBeVisible();

    const invoice = canvas.getByTestId("restock-invoice-ref");
    await userEvent.clear(invoice);
    await userEvent.type(invoice, "INV-88", { delay: 20 });
    const from = restockWriteScenario.writes.length;
    await waitFor(() => expect(canvas.getByTestId("submit-restock")).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("submit-restock"));

    await waitFor(() =>
      expect(restockWriteScenario.writes.slice(from)).toEqual([
        { rpc: "RestockRequestUpdate", teamId: 12n, requestId: ONGOING.id },
      ]),
    );
    await expect(restockNotesOf(ONGOING.id).map((n) => n.note)).toEqual(["Untuk promo 10.10"]);
    await expect(restockWire(ONGOING.id).invoiceRefId).toBe("INV-88");
  },
};

// A CREATED BATCH'S EDIT (the-selling-owner-creates-a-batch — ⚠ the decision's reading: its lines stay editable by the
// Owner and up until Terima, as the-lines-stay-editable-until-accepted). The SAME edit route opens the trimmed form when
// the restock's kind is CREATE_BATCH: *Ubah Buat Batch* over its subtitle, each line at its stored UNIT price
// (`price_unit`), no *Pembayaran dan Paket*, the arrived rules (no line removed) in its own words; *Simpan* sends each
// line's unit price back — the header exactly as stored (no account, no parcel).
export const ACreatedBatchEditsItsUnitPrices: Story = {
  name: "Created batch · unit-price lines",
  render: () => <EditArrived />,
  beforeEach: () => restockAsCreatedBatchForStory(ARRIVED.id),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");

    await expect(canvas.getByRole("heading", { name: i18n.t("restock.createBatch.editTitle") })).toBeVisible();
    await expect(canvas.getByTestId("create-batch-subtitle")).toBeVisible();
    await expect(canvas.getByTestId("restock-arrived-banner")).toHaveTextContent(i18n.t("restock.createBatch.editBanner"));
    await expect(canvas.getByTestId("restock-lines-locked-hint")).toHaveTextContent(i18n.t("restock.createBatch.linesHint"));
    // No payment and no parcel to show, closed or not.
    for (const gone of ["restock-finance-account", "restock-invoice-ref", "restock-receipt", "restock-shipping-cost", "restock-header-locked"]) {
      await expect(canvas.queryByTestId(gone)).toBeNull();
    }
    // Beras, 5 × Rp 65.000: the unit price, never the total.
    await expect(canvas.queryByTestId("restock-total-price-1")).toBeNull();
    await expect(canvas.getByTestId("restock-unit-price-1")).toHaveValue("65.000");
    await expect(canvas.queryByTestId("restock-remove-1")).toBeNull();

    await fillIn(canvas.getByTestId("restock-unit-price-1"), "70000");
    const submit = canvas.getByTestId("submit-restock");
    await expect(submit).toHaveTextContent(i18n.t("restock.form.saveChanges"));
    await waitFor(() => expect(submit).toBeEnabled(), { timeout: 4000 });
    await userEvent.click(submit);

    await canvas.findByTestId("at-restock-list", {}, { timeout: 4000 });
    const stored = restockWire(ARRIVED.id);
    await expect(stored.kind).toBe(RestockKind.CREATE_BATCH);
    await expect(stored.financeAccountId).toBe(0n);
    await expect([stored.items[1]!.priceUnit, stored.items[1]!.total]).toEqual([70000, 350000]);
    // The line not touched goes back at its stored unit price, exactly.
    await expect(stored.items[0]!.priceUnit).toBe(400000 / 12);
  },
};
