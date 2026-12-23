import { useMemo } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { expect, screen, waitFor, within } from "storybook/test";

import { draftAddresses, regionMatchFor } from "../../../../.storybook/fixtures";
import { asTeam } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { ORDER_CREATE_META, RoutedFromDraft, RoutedFromDraft202, asMelatiWithMaps, routes } from "./kit";

// ORDER CREATE — the draft's address: pre-filled when it matches one place, still editable, empty when it matches none,
// three levels picked when the draft has no desa, and all four when its kode pos names one desa of that kecamatan.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Orders/Form/Address",
  ...ORDER_CREATE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The draft's address (the-cs-edits-the-whole-address-before-create) ─────────────────────────────────────────────

const levelInput = (canvasElement: HTMLElement, level: string) =>
  within(within(canvasElement).getByTestId(`address-${level}`)).getByRole("combobox");

// PRE-FILLED WHEN CERTAIN: draft 201's four names ("JAWA BARAT", Kota Bandung, Sukajadi, Sukawarna) match exactly one
// place, so the dropdowns open on it — in the region list's own spelling — with the draft's postcode and street. The
// draft's address stays beside them as the marketplace's text, in the hint's sand.
export const ADraftAddressThatMatchesOnePlaceOpensPrefilled: Story = {
  name: "One match, prefilled",
  render: () => <RoutedFromDraft />,
  beforeEach: asTeam(12n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(levelInput(canvasElement, "desa")).toHaveValue("Sukawarna"), { timeout: 4000 });
    await expect(levelInput(canvasElement, "provinsi")).toHaveValue("Jawa Barat");
    await expect(levelInput(canvasElement, "kabupaten")).toHaveValue("Kota Bandung");
    await expect(levelInput(canvasElement, "kecamatan")).toHaveValue("Sukajadi");
    await expect(within(canvas.getByTestId("address-kodepos")).getByRole("combobox")).toHaveValue("40162");
    await expect(canvas.getByTestId("address-line")).toHaveValue("Jl. Sukajadi No. 45");

    const text = canvas.getByTestId("draft-address-text");
    await expect(text).toHaveTextContent("Address from the marketplace");
    await expect(canvas.getByTestId("draft-address-text-street")).toHaveTextContent("Jl. Sukajadi No. 45");
    await expect(canvas.getByTestId("draft-address-text-place")).toHaveTextContent(
      "Sukawarna, Sukajadi, Kota Bandung, JAWA BARAT 40162",
    );
    await expect(getComputedStyle(text).backgroundColor).toBe("rgb(251, 247, 239)");
    // Text, not a field.
    await expect(within(text).queryAllByRole("textbox")).toHaveLength(0);
  },
};

// …AND STILL EDITABLE: the pre-fill is where the form starts, never a lock. Another desa of the same kecamatan is picked
// over Sukawarna, and the draft's text beside it is unchanged.
export const APrefilledAddressStaysEditable: Story = {
  name: "Prefilled, still editable",
  render: () => <RoutedFromDraft />,
  beforeEach: asTeam(12n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(levelInput(canvasElement, "desa")).toHaveValue("Sukawarna"), { timeout: 4000 });

    await userEvent.click(levelInput(canvasElement, "desa"));
    const other = await screen.findByTestId("address-desa-option-3273011002");
    await waitFor(() => expect(other).toBeVisible());
    await userEvent.click(other);

    await waitFor(() => expect(levelInput(canvasElement, "desa")).toHaveValue("Sukagalih"));
    await expect(within(canvas.getByTestId("address-kodepos")).getByRole("combobox")).toHaveValue("40163");
    await expect(canvas.getByTestId("draft-address-text-place")).toHaveTextContent("Sukawarna");
  },
};

// ELSE EMPTY: draft 202's "Kab. Bandung" over Cicendo matches no place (Cicendo is Kota Bandung's — the prefix
// disagrees), so the four dropdowns open empty while the postcode and the street are seeded; the person reads the
// marketplace's text and picks, from the provinsi down.
export const ADraftAddressWithNoMatchOpensEmpty: Story = {
  name: "No match, empty",
  render: () => <RoutedFromDraft202 />,
  beforeEach: asMelatiWithMaps,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("draft-address-text-place")).toHaveTextContent(
      "Pajajaran, Cicendo, Kab. Bandung, Jawa Barat 40173",
    ), { timeout: 4000 });
    for (const level of ["provinsi", "kabupaten", "kecamatan", "desa"]) {
      await expect(levelInput(canvasElement, level)).toHaveValue("");
    }
    await expect(within(canvas.getByTestId("address-kodepos")).getByRole("combobox")).toHaveValue("40173");
    await expect(canvas.getByTestId("address-line")).toHaveValue("Jl. Pajajaran No. 12");

    await userEvent.click(levelInput(canvasElement, "provinsi"));
    const jabar = await screen.findByTestId("address-provinsi-option-32");
    await waitFor(() => expect(jabar).toBeVisible());
    await userEvent.click(jabar);
    await waitFor(() => expect(levelInput(canvasElement, "provinsi")).toHaveValue("Jawa Barat"));
    await expect(levelInput(canvasElement, "kabupaten")).toBeEnabled();
  },
};

// ── A draft with no desa (A draft with no desa pre-fills its three certain levels) ─────────────────────────────────────

// Draft 204 — Jawa Barat › Kota Bandung › Cicendo and NO desa, as a Shopee draft reads (its address string has none),
// and no postcode.
function RoutedFromDraft204() {
  const router = useMemo(() => createMemoryRouter(routes, { initialEntries: ["/order-create?draft=204"] }), []);

  return <RouterProvider router={router} />;
}

const kodePosInput = (canvasElement: HTMLElement) =>
  within(within(canvasElement).getByTestId("address-kodepos")).getByRole("combobox");

// THREE LEVELS PICKED, THE DESA TO PICK: the draft's three names match ONE kecamatan, so provinsi, kabupaten and
// kecamatan open picked in the region list's spelling, and the desa opens EMPTY — its dropdown on Cicendo's own desa,
// where even its only one, Pajajaran, is the person's to pick. No postcode comes from the region list: the draft had
// none, and the field stays empty until the desa is picked.
export const ADraftWithNoDesaOpensThreeLevelsPicked: Story = {
  name: "No desa, three levels picked (en)",
  render: () => <RoutedFromDraft204 />,
  beforeEach: asTeam(12n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(levelInput(canvasElement, "kecamatan")).toHaveValue("Cicendo"), { timeout: 4000 });
    await expect(levelInput(canvasElement, "provinsi")).toHaveValue("Jawa Barat");
    await expect(levelInput(canvasElement, "kabupaten")).toHaveValue("Kota Bandung");
    await expect(levelInput(canvasElement, "desa")).toHaveValue("");
    await expect(levelInput(canvasElement, "desa")).toBeEnabled();
    await expect(levelInput(canvasElement, "desa")).toHaveAttribute("placeholder", "Select a village");
    await expect(kodePosInput(canvasElement)).toHaveValue("");
    await expect(canvas.getByTestId("address-line")).toHaveValue("Jl. Cicendo No. 8");
    await expect(canvas.getByTestId("draft-address-text-place")).toHaveTextContent("Cicendo, Kota Bandung, Jawa Barat");

    // The desa dropdown lists that kecamatan's desa and no other's — and picking one finishes the address.
    await userEvent.click(levelInput(canvasElement, "desa"));
    await waitFor(() => expect(screen.getByTestId("address-desa-option-3273021002")).toBeVisible(), { timeout: 5000 });
    await expect(screen.queryByTestId("address-desa-option-3273011001")).toBeNull();
    await userEvent.click(screen.getByTestId("address-desa-option-3273021002"));

    await waitFor(() => expect(levelInput(canvasElement, "desa")).toHaveValue("Pajajaran"));
    await expect(kodePosInput(canvasElement)).toHaveValue("40173");
    await expect(levelInput(canvasElement, "kecamatan")).toHaveValue("Cicendo");
  },
};

// …IN BAHASA INDONESIA: the same start — three levels picked, the desa empty under its own placeholder, the
// marketplace's text titled in Indonesian.
export const ADraftWithNoDesaOpensThreeLevelsPickedId: Story = {
  name: "No desa, three levels picked (id)",
  render: () => <RoutedFromDraft204 />,
  beforeEach: asTeam(12n),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(levelInput(canvasElement, "kecamatan")).toHaveValue("Cicendo"), { timeout: 4000 });
    await expect(levelInput(canvasElement, "provinsi")).toHaveValue("Jawa Barat");
    await expect(levelInput(canvasElement, "kabupaten")).toHaveValue("Kota Bandung");
    await expect(levelInput(canvasElement, "desa")).toHaveValue("");
    await expect(levelInput(canvasElement, "desa")).toHaveAttribute("placeholder", "Pilih desa atau kelurahan");
    await expect(kodePosInput(canvasElement)).toHaveValue("");
    await expect(canvas.getByTestId("draft-address-text")).toHaveTextContent("Alamat dari marketplace");

    await userEvent.click(levelInput(canvasElement, "desa"));
    await waitFor(() => expect(screen.getByTestId("address-desa-option-3273021002")).toBeVisible(), { timeout: 5000 });
    await expect(levelInput(canvasElement, "desa")).toHaveValue("");
  },
};

// ── A draft with no desa whose kode pos names one (The kode pos picks the desa when it names exactly one in the matched
// kecamatan) ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// Draft 206 — Jawa Barat › Kota Bandung › Sukajadi, NO desa (a Shopee draft), and the postcode 40163.
function RoutedFromDraft206() {
  const router = useMemo(() => createMemoryRouter(routes, { initialEntries: ["/order-create?draft=206"] }), []);

  return <RouterProvider router={router} />;
}

// THE KODE POS PICKS THE DESA: the three names match ONE kecamatan, Sukajadi, and exactly one of its desa carries the
// draft's 40163 — Sukagalih (Sukawarna carries 40162) — so the form opens with ALL FOUR levels picked, as a four-name
// match does, the postcode and street the draft's. The marketplace's text beside it still has no desa. The pick stays
// editable: Sukajadi's other desa is there to choose.
export const ADraftsKodePosPicksTheDesa: Story = {
  name: "No desa, the kode pos picks it (en)",
  render: () => <RoutedFromDraft206 />,
  beforeEach: asTeam(12n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(levelInput(canvasElement, "desa")).toHaveValue("Sukagalih"), { timeout: 4000 });
    await expect(levelInput(canvasElement, "provinsi")).toHaveValue("Jawa Barat");
    await expect(levelInput(canvasElement, "kabupaten")).toHaveValue("Kota Bandung");
    await expect(levelInput(canvasElement, "kecamatan")).toHaveValue("Sukajadi");
    await expect(kodePosInput(canvasElement)).toHaveValue("40163");
    await expect(canvas.getByTestId("address-line")).toHaveValue("Jl. Sukagalih No. 21");
    await expect(canvas.getByTestId("draft-address-text")).toHaveTextContent("Address from the marketplace");
    await expect(canvas.getByTestId("draft-address-text-place")).toHaveTextContent("Sukajadi, Kota Bandung, Jawa Barat 40163");
    await expect(canvas.getByTestId("draft-address-text-place")).not.toHaveTextContent("Sukagalih");

    await userEvent.click(levelInput(canvasElement, "desa"));
    await waitFor(() => expect(screen.getByTestId("address-desa-option-3273011001")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("address-desa-option-3273011001"));

    await waitFor(() => expect(levelInput(canvasElement, "desa")).toHaveValue("Sukawarna"));
    await expect(kodePosInput(canvasElement)).toHaveValue("40162");
    await expect(levelInput(canvasElement, "kecamatan")).toHaveValue("Sukajadi");

    // The stub answers as region_service does: a kode pos only ANOTHER kecamatan's desa carries never moves the match —
    // draft 204's Cicendo with Sukajadi's 40163 stays three levels, no desa.
    const elsewhere = regionMatchFor({ ...draftAddresses["204"]!, kodePos: "40163" });
    await expect(elsewhere?.kecamatanCode).toBe("327302");
    await expect(elsewhere?.desaCode).toBe("");
  },
};

// …IN BAHASA INDONESIA: the same start — all four levels picked from the postcode, the marketplace's text titled in
// Indonesian.
export const ADraftsKodePosPicksTheDesaId: Story = {
  name: "No desa, the kode pos picks it (id)",
  render: () => <RoutedFromDraft206 />,
  beforeEach: asTeam(12n),
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(levelInput(canvasElement, "desa")).toHaveValue("Sukagalih"), { timeout: 4000 });
    await expect(levelInput(canvasElement, "provinsi")).toHaveValue("Jawa Barat");
    await expect(levelInput(canvasElement, "kabupaten")).toHaveValue("Kota Bandung");
    await expect(levelInput(canvasElement, "kecamatan")).toHaveValue("Sukajadi");
    await expect(kodePosInput(canvasElement)).toHaveValue("40163");
    await expect(canvas.getByTestId("draft-address-text")).toHaveTextContent("Alamat dari marketplace");
  },
};
