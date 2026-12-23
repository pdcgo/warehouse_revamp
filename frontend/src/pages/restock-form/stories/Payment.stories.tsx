import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { restockFixture } from "../../../../.storybook/restockFixtures";
import { raiseTwinRestockForStory, restockWire } from "../../../../.storybook/restockStub";
import { fillIn } from "../../../components/inputs/fillInStory";
import { RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { userEvent } from "../../../lib/userEventStory";
import { ACCEPTED, ARRIVED, EditArrived, EditOngoing, FORM_META, ONGOING, loaded, ongoingFromOneSupplier } from "./kit";

// RESTOCK FORM — payment and parcel — its typed fields, and a resi or an Order ID already on another restock
// (a-reference-in-use-stops-the-restock-form): this team's in danger, another team's resi in warning.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Restock/Form/Payment",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// NOTHING IS LEFT UNBUILT on the form: every field is stored (00024, restock stage 1–3), the Order ID check is whole
// (the server refuses a repeat too, inventory 00048), and the resi's last gap — another team's restock holding it — is a
// warning now (a-reference-in-use-stops-the-restock-form, its 🔄 2026-12-09). So no mark and no summary strip: a mark
// coming back is a field that stopped being kept — this fails the day one does.
export const NothingIsMarkedAnyMore: Story = {
  name: "Nothing unbuilt",
  render: () => <EditOngoing />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");

    await canvas.findByTestId("restock-receipt");
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
    await expect(canvas.queryByTestId("not-implemented-receiptCheck")).toBeNull();
    await expect(canvas.queryAllByTestId(/^not-implemented-/)).toHaveLength(0);
  },
};

// IN DANGER UNDER THE FIELD, AND SIMPAN WAITS (owner: *"ada checker … untuk cek resi dan order id -> danger langsung di
// formnya"*, *"hasil checkernya jadi validasi juga"*) — 502's resi typed into 501, in lower case: the same parcel. Its
// number and status show in red under the field, and the line by Simpan names it. A resi nobody holds frees it again.
export const AResiInUseIsDangerAndStopsSave: Story = {
  name: "Resi in use",
  render: () => <EditOngoing />,
  beforeEach: ongoingFromOneSupplier,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");
    const button = canvas.getByTestId("submit-restock");
    const receipt = canvas.getByTestId("restock-receipt");

    await waitFor(() => expect(button).toBeEnabled(), { timeout: 4000 });

    await fillIn(receipt, ARRIVED.receipt.toLowerCase());
    const taken = await canvas.findByTestId("restock-receipt-check-taken", {}, { timeout: 4000 });
    await expect(taken).toHaveTextContent(`#${ARRIVED.id}`);
    await expect(within(taken).getByTestId(`restock-status-${RestockRequestStatus.ARRIVED}`)).toBeVisible();
    await expect(receipt).toHaveAttribute("aria-invalid", "true");
    await expect(canvas.getByTestId("restock-form-missing-receiptTaken")).toBeVisible();
    await expect(button).toBeDisabled();

    await fillIn(receipt, "JNE7000000001");
    await waitFor(() => expect(canvas.queryByTestId("restock-receipt-check-taken")).toBeNull(), { timeout: 4000 });
    await waitFor(() => expect(button).toBeEnabled(), { timeout: 4000 });
  },
};

// …and an Order ID the same way — 503's, whose restock was accepted: every status but cancelled holds it.
export const AnOrderIdInUseIsDangerToo: Story = {
  name: "Order ID in use",
  render: () => <EditOngoing />,
  beforeEach: ongoingFromOneSupplier,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");
    const button = canvas.getByTestId("submit-restock");

    await waitFor(() => expect(button).toBeEnabled(), { timeout: 4000 });

    await fillIn(canvas.getByTestId("restock-invoice-ref"), ACCEPTED.invoiceRefId);
    const taken = await canvas.findByTestId("restock-invoice-ref-check-taken", {}, { timeout: 4000 });
    await expect(taken).toHaveTextContent(`#${ACCEPTED.id}`);
    await expect(within(taken).getByTestId(`restock-status-${RestockRequestStatus.ACCEPTED}`)).toBeVisible();
    await expect(canvas.getByTestId("restock-form-missing-invoiceRefTaken")).toBeVisible();
    await expect(button).toBeDisabled();
  },
};

// NOT A DUPLICATE: the restock being edited does not hold its own resi and Order ID, and a CANCELLED restock holds
// nothing — 505's Order ID is free again. Simpan waits for the answer, then saves.
export const ACancelledRestockHoldsNothing: Story = {
  name: "Cancelled holds nothing",
  render: () => <EditOngoing />,
  beforeEach: ongoingFromOneSupplier,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");

    await waitFor(() => expect(canvas.getByTestId("restock-form-ready")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.queryByTestId("restock-receipt-check-taken")).toBeNull();
    await expect(canvas.queryByTestId("restock-invoice-ref-check-taken")).toBeNull();

    await fillIn(canvas.getByTestId("restock-invoice-ref"), restockFixture(505n).invoiceRefId);
    await canvas.findByTestId("restock-form-missing-invoiceRefChecking");
    await expect(canvas.getByTestId("submit-restock")).toBeDisabled();

    await waitFor(() => expect(canvas.getByTestId("restock-form-ready")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.queryByTestId("restock-invoice-ref-check-taken")).toBeNull();
    await expect(canvas.getByTestId("submit-restock")).toBeEnabled();
  },
};

// THE SERVER'S REFUSAL IS THE SAME DANGER: the form asked the list while the resi and the Order ID were free, then
// another restock of the team was saved with both — the twin save the screen's check cannot see. Simpan goes out, the
// server refuses it (AlreadyExists, naming the holder), and both fields turn to danger with the twin's number and status,
// exactly as when the check finds a holder itself; the form stays, nothing is saved, and the line by Simpan names the
// first of them. A value nobody holds frees its field again — the other stays in danger until it changes too.
export const TheServersRefusalIsDangerToo: Story = {
  name: "Server refuses a reference in use",
  render: () => <EditOngoing />,
  beforeEach: ongoingFromOneSupplier,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");
    const button = canvas.getByTestId("submit-restock");
    const receipt = canvas.getByTestId("restock-receipt");
    const orderId = canvas.getByTestId("restock-invoice-ref");

    await fillIn(receipt, "JNE7000000099");
    await fillIn(orderId, "INV/2026/11/7777");
    await waitFor(() => expect(canvas.getByTestId("restock-form-ready")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.queryByTestId("restock-receipt-check-taken")).toBeNull();

    // The twin lands between the check and the save — in another case, with spaces: still the same parcel.
    const twin = raiseTwinRestockForStory(12n, { receipt: " jne7000000099 ", invoiceRefId: "inv/2026/11/7777" });
    await userEvent.click(button);

    const takenResi = await canvas.findByTestId("restock-receipt-check-taken", {}, { timeout: 4000 });
    await expect(takenResi).toHaveTextContent(`#${twin}`);
    await expect(within(takenResi).getByTestId(`restock-status-${RestockRequestStatus.ONGOING}`)).toBeVisible();
    const takenOrderId = canvas.getByTestId("restock-invoice-ref-check-taken");
    await expect(takenOrderId).toHaveTextContent(`#${twin}`);
    await expect(receipt).toHaveAttribute("aria-invalid", "true");
    await expect(orderId).toHaveAttribute("aria-invalid", "true");
    // The line by Simpan names the first thing missing — the Order ID comes before the resi.
    await expect(canvas.getByTestId("restock-form-missing-invoiceRefTaken")).toBeVisible();
    await expect(button).toBeDisabled();
    // The field says it — no second, raw message under the form, and the form did not leave.
    await expect(canvas.queryByTestId("restock-create-error")).toBeNull();
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();

    await fillIn(orderId, "INV/2026/11/7778");
    await waitFor(() => expect(canvas.queryByTestId("restock-invoice-ref-check-taken")).toBeNull(), { timeout: 4000 });
    await expect(canvas.getByTestId("restock-receipt-check-taken")).toHaveTextContent(`#${twin}`);
    // Once the new Order ID is checked free, the resi is the first thing missing.
    await waitFor(() => expect(canvas.getByTestId("restock-form-missing-receiptTaken")).toBeVisible(), { timeout: 4000 });
    await expect(button).toBeDisabled();
  },
};

// ANOTHER TEAM'S RESI IS A WARNING, AND SAVING STILL WORKS (a-reference-in-use-stops-the-restock-form, its 🔄
// 2026-12-09 — owner *"B"*: warn but allow). 506 is Toko Kenanga's (team 13), on its way: its resi typed into 501, in lower
// case, shows under the field in warning — *This resi is already used by another team* — naming neither the team nor
// its restock. The field is not in danger, nothing is missing by Simpan, and the save goes through with that resi.
export const AnotherTeamsResiWarnsAndSaves: Story = {
  name: "Another team's resi · warns, saves",
  render: () => <EditOngoing />,
  beforeEach: ongoingFromOneSupplier,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");
    const button = canvas.getByTestId("submit-restock");
    const receipt = canvas.getByTestId("restock-receipt");
    const theirs = restockFixture(506n);

    await waitFor(() => expect(button).toBeEnabled(), { timeout: 4000 });

    await fillIn(receipt, theirs.receipt.toLowerCase());
    const warning = await canvas.findByTestId("restock-receipt-other-team", {}, { timeout: 4000 });
    await expect(warning).toHaveTextContent("This resi is already used by another team");
    // Neither the team nor its restock is named.
    await expect(warning).not.toHaveTextContent(`#${theirs.id}`);
    await expect(warning).not.toHaveTextContent(/Kenanga/);
    // A warning, not a danger: the field is not invalid, and nothing holds Simpan back.
    await expect(canvas.queryByTestId("restock-receipt-check-taken")).toBeNull();
    await expect(receipt).not.toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(canvas.getByTestId("restock-form-ready")).toBeVisible(), { timeout: 4000 });
    await expect(button).toBeEnabled();

    await userEvent.click(button);
    // Saved: the form leaves (back where it came from), and the restock carries the resi.
    await waitFor(() => expect(canvas.queryByTestId("restock-edit-page")).toBeNull(), { timeout: 4000 });
    await expect(restockWire(ONGOING.id).receipt).toBe(theirs.receipt.toLowerCase());
  },
};

// A resi no other team holds shows no warning — 501's own, and one nobody has. The line comes and goes with the value.
export const NoWarningWhileNoOtherTeamHoldsIt: Story = {
  name: "Another team's resi · gone when changed",
  render: () => <EditOngoing />,
  beforeEach: ongoingFromOneSupplier,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");
    const receipt = canvas.getByTestId("restock-receipt");

    await waitFor(() => expect(canvas.getByTestId("restock-form-ready")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.queryByTestId("restock-receipt-other-team")).toBeNull();

    await fillIn(receipt, restockFixture(506n).receipt);
    await canvas.findByTestId("restock-receipt-other-team", {}, { timeout: 4000 });

    await fillIn(receipt, "JNE7000000123");
    await waitFor(() => expect(canvas.queryByTestId("restock-receipt-other-team")).toBeNull(), { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId("restock-form-ready")).toBeVisible(), { timeout: 4000 });
  },
};

// BOTH AT ONCE: 502's resi (this team's, arrived) that a Toko Kenanga restock carries too — this team's holder is the
// danger it always was, with its number and status, and holds Simpan; the other team's is the warning beside it.
export const ThisTeamsDangerAndAnotherTeamsWarning: Story = {
  name: "Another team's resi · beside this team's danger",
  render: () => <EditOngoing />,
  beforeEach: ongoingFromOneSupplier,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");
    const button = canvas.getByTestId("submit-restock");
    const receipt = canvas.getByTestId("restock-receipt");

    raiseTwinRestockForStory(13n, { receipt: ARRIVED.receipt });
    await waitFor(() => expect(button).toBeEnabled(), { timeout: 4000 });

    await fillIn(receipt, ARRIVED.receipt);
    const taken = await canvas.findByTestId("restock-receipt-check-taken", {}, { timeout: 4000 });
    await expect(taken).toHaveTextContent(`#${ARRIVED.id}`);
    const warning = await canvas.findByTestId("restock-receipt-other-team", {}, { timeout: 4000 });
    await expect(warning).toHaveTextContent("This resi is already used by another team");
    await expect(receipt).toHaveAttribute("aria-invalid", "true");
    await expect(canvas.getByTestId("restock-form-missing-receiptTaken")).toBeVisible();
    await expect(button).toBeDisabled();
  },
};

// IN INDONESIAN: *Resi ini sudah dipakai tim lain*.
export const AnotherTeamsResiWarnsInIndonesian: Story = {
  name: "Another team's resi · Indonesian",
  globals: { locale: "id" },
  render: () => <EditOngoing />,
  beforeEach: ongoingFromOneSupplier,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");

    await fillIn(canvas.getByTestId("restock-receipt"), restockFixture(506n).receipt);
    const warning = await canvas.findByTestId("restock-receipt-other-team", {}, { timeout: 4000 });
    await expect(warning).toHaveTextContent("Resi ini sudah dipakai tim lain");
    await waitFor(() => expect(canvas.getByTestId("submit-restock")).toBeEnabled(), { timeout: 4000 });
  },
};

// ON A PHONE the warning wraps under the field, inside the screen — no sideways scroll — and Simpan still saves.
export const AnotherTeamsResiOnAPhone: Story = {
  name: "Another team's resi · phone",
  globals: { viewport: { value: "mobile1" } },
  render: () => <EditOngoing />,
  beforeEach: ongoingFromOneSupplier,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");
    const receipt = canvas.getByTestId("restock-receipt");

    await fillIn(receipt, restockFixture(506n).receipt);
    const warning = await canvas.findByTestId("restock-receipt-other-team", {}, { timeout: 4000 });
    await waitFor(() => expect(warning).toBeVisible());
    await expect(warning.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await waitFor(() => expect(canvas.getByTestId("submit-restock")).toBeEnabled(), { timeout: 4000 });
  },
};

// AN ARRIVED RESTOCK IS NOT ASKED: its resi is closed (the-lines-stay-editable-until-accepted), so no warning even when
// another team's restock carries the same resi.
export const AnArrivedRestockIsNotAskedAboutAnotherTeam: Story = {
  name: "Another team's resi · not asked once arrived",
  render: () => <EditArrived />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");

    raiseTwinRestockForStory(13n, { receipt: ARRIVED.receipt });
    await expect(canvas.getByTestId("restock-receipt")).toHaveValue(ARRIVED.receipt);
    // Past the debounce and the read it would have taken.
    await new Promise((r) => setTimeout(r, 900));
    await expect(canvas.queryByTestId("restock-receipt-other-team")).toBeNull();
  },
};

// THE ORDER ID, AN EXAMPLE IN EVERY TYPED FIELD, AND A LIMITED ONE'S COUNT — the store's reference reads Order ID
// (the-store-reference-is-the-order-id), its field and the tracking number show an example (every-form-field-shows-an-example),
// and each limited field says how much of its limit is used (a-limited-field-shows-its-count).
export const EveryFieldShowsAnExampleAndItsCount: Story = {
  name: "Examples and counts",
  render: () => <EditOngoing />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-edit-page");
    const orderId = canvas.getByTestId("restock-invoice-ref");

    await expect(canvas.getByText("Order ID")).toBeVisible();
    await expect(orderId).toHaveAttribute("placeholder", expect.stringMatching(/^Example: /));
    await expect(canvas.getByTestId("restock-receipt")).toHaveAttribute("placeholder", expect.stringMatching(/^Example: /));
    // A line's note opens from its Tambah Catatan.
    await userEvent.click(canvas.getByTestId("restock-line-0-note-open"));
    await expect(await canvas.findByTestId("restock-line-0-note")).toHaveAttribute("placeholder", expect.stringMatching(/^Example: /));

    await expect(canvas.getByTestId("restock-invoice-ref-count")).toHaveTextContent(`${ONGOING.invoiceRefId.length}/100`);
    await expect(canvas.getByTestId("restock-receipt-count")).toHaveTextContent(`${ONGOING.receipt.length}/100`);
    // The restock's note is Buat Restok's alone (a-restocks-notes-are-a-timeline-added-to-never-edited) — its example and
    // count are pinned on the create form (TheNoteSitsOverBuatRestok).
    await expect(canvas.queryByTestId("restock-note")).toBeNull();
    await expect(canvas.getByTestId("restock-line-0-note-count")).toHaveTextContent(/\/200$/);

    await userEvent.clear(orderId);
    await userEvent.type(orderId, "INV-7", { delay: 30 });
    await expect(canvas.getByTestId("restock-invoice-ref-count")).toHaveTextContent("5/100");
  },
};
