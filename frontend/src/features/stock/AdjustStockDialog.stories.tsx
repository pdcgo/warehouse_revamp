import { useState } from "react";
import { Button } from "@chakra-ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam } from "../../../.storybook/pageStory";
import { allProducts } from "../../../.storybook/productStub";
import { asRole } from "../../../.storybook/sessionScenario";
import { STOCK_WAREHOUSE } from "../../../.storybook/stockFixtures";
import { crowdStockRack, emptyStockRack, lastStockAdjust } from "../../../.storybook/stockStub";
import { holdUploads } from "../../../.storybook/uploadScenario";
import { comboboxListTakesAClick, comboboxPickSettled, layerHears } from "../../components/chrome/layerStory";
import { toastSays } from "../../components/feedback/toastStory";
import { cropToTheGreen, halvesPng } from "../../components/inputs/imageCropStory";
import { typeNumber } from "../../components/inputs/numberInputStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { AdjustmentType } from "../../gen/warehouse/stock/v1/adjustment_pb";
import { type AdjustFrom, AdjustStockDialog } from "./AdjustStockDialog";

// docs/business/stock_thoni/adjustment_flow.md, answered here by stockStub.ts. Gudang Pusat (11): SKU 700 is on A-01 (60
// good) and A-02 (38 good, 2 broken); 708 on B-01 (29 good) with 1 lost; 702 is on its way, never on a rack; B-02 is empty.

const product = (id: bigint) => allProducts().find((p) => p.id === id)!;
const code = (id: bigint) => product(id).productCode;
const KAOS = code(700n);
const BOTOL = code(708n);

const sku = (id: bigint): AdjustFrom => ({
  sku: {
    skuId: id, teamId: product(id).teamId, productCode: code(id), name: product(id).name, archived: false, ownerName: "",
    imageUrl: "", ready: 0n, ongoing: 0n, broken: 0n, lost: 0n,
  },
});
const rack = (id: bigint, name: string): AdjustFrom => ({ rack: { id, name } });

// The button stays: closed after recording, opening it again shows what is left.
function Opened({ from }: { from: AdjustFrom }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="open-adjust">
        Adjust
      </Button>
      {open && <AdjustStockDialog warehouseId={STOCK_WAREHOUSE} from={from} open onOpenChange={setOpen} />}
    </>
  );
}

const meta = {
  title: "Features/Stock/AdjustStockDialog",
  component: Opened,
  parameters: { signedIn: true },
  args: { from: rack(501n, "A-01") },
  beforeEach: () => {
    asTeam(STOCK_WAREHOUSE)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
} satisfies Meta<typeof Opened>;

export default meta;
type Story = StoryObj<typeof meta>;

async function dialog() {
  const el = await screen.findByTestId("adjust-stock-dialog", {}, { timeout: 4000 });
  await layerHears(el);
  return within(el);
}

const box = (c: string) => {
  const el = screen.getByTestId(`adjust-count-${c}`);
  return el.matches("input") ? el : within(el).getByRole("spinbutton");
};

async function pick(field: string, option: string) {
  await userEvent.click(within(screen.getByTestId(field)).getByRole("combobox"));
  const item = await screen.findByTestId(option);
  const list = item.closest<HTMLElement>('[role="listbox"]')!;
  await comboboxListTakesAClick(list);
  await userEvent.click(item);
  await comboboxPickSettled(list);
}

async function pickRack(field: string, name: string) {
  await waitFor(() => expect(screen.getByTestId(field)).toHaveAttribute("data-ready"));
  await pick(field, `${field}-option-${name}`);
}

/** Catat reads the record back; nothing is sent until that is confirmed. */
async function readBack(d: ReturnType<typeof within>) {
  await waitFor(() => expect(d.getByTestId("submit-adjust")).toBeEnabled());
  await userEvent.click(d.getByTestId("submit-adjust"));
  const asked = await screen.findByRole("alertdialog");
  await layerHears(asked);
  return within(asked);
}

async function send(d: ReturnType<typeof within>) {
  await userEvent.click((await readBack(d)).getByTestId("confirm-action"));
}

async function record(d: ReturnType<typeof within>, toast: string) {
  await send(d);
  await toastSays(toast);
  await waitFor(() => expect(screen.queryByTestId("adjust-stock-dialog")).toBeNull());
}

async function reopened(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByTestId("open-adjust"));
  return dialog();
}

/** From a rack it opens on Broken: what the rack holds, and where the broken goods are kept — the same rack. */
export const FromARack: Story = {
  name: "From a rack",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await expect(d.getByTestId(`adjust-held-${KAOS}`)).toHaveTextContent("60 good on the rack");
    await waitFor(() => expect(within(d.getByTestId("adjust-broken-rack")).getByRole("combobox")).toHaveValue("A-01"));
    await expect(d.getByTestId("submit-adjust")).toBeDisabled();
  },
};

export const FromARackMobile: Story = {
  name: "From a rack, mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** Broken goods stay on their rack unless another is picked. */
export const BrokenStaysOnItsRack: Story = {
  name: "Broken stays on its rack",
  play: async ({ canvasElement }) => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await typeNumber(box(KAOS), "3");
    await userEvent.type(d.getByTestId(`adjust-notes-${KAOS}`), "Sobek", { delay: 40 });
    await record(d, "3 units recorded broken on A-01");
    await expect(lastStockAdjust()).toMatchObject({
      type: AdjustmentType.BROKEN, rackId: 501n, brokenRackId: 501n, items: [{ skuId: 700n, count: 3n, notes: "Sobek" }],
    });

    const again = await reopened(canvasElement);
    await waitFor(() => expect(again.getByTestId(`adjust-held-${KAOS}`)).toHaveTextContent("57 good"));
  },
};

/** …or go straight to the rack the admin picks (rak-barang-rusak-bisa-dipilih-saat-dicatat). */
export const BrokenGoesToAnotherRack: Story = {
  name: "Broken goes to another rack",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await pickRack("adjust-broken-rack", "B-02");
    await typeNumber(box(KAOS), "1");
    await record(d, "1 unit recorded broken on A-01");
    await expect(lastStockAdjust()).toMatchObject({ rackId: 501n, brokenRackId: 505n });
  },
};

/** Switched away and back, the rack of the broken goods still reads its name — a blank one would hold the record back. */
export const SwitchedAwayAndBack: Story = {
  name: "Switched away and back",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await userEvent.click(d.getByTestId("adjust-kind-lost"));
    await waitFor(() => expect(d.queryByTestId("adjust-broken-rack")).toBeNull());
    await userEvent.click(d.getByTestId("adjust-kind-broken"));
    const field = await d.findByTestId("adjust-broken-rack");
    await waitFor(() => expect(within(field).getByRole("combobox")).toHaveValue("A-01"));
    // It always has a rack, so there is nothing to clear.
    await expect(within(field).getAllByRole("button")).toHaveLength(1);
    await typeNumber(box(KAOS), "1");
    await record(d, "1 unit recorded broken on A-01");
  },
};

/** Another kind starts over: no count, note or photo is carried from broken to lost, or back. */
export const AnotherKindStartsOver: Story = {
  name: "Another kind starts over",
  play: async () => {
    const release = holdUploads();
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await typeNumber(box(KAOS), "3");
    await userEvent.type(d.getByTestId(`adjust-notes-${KAOS}`), "Sobek", { delay: 40 });
    const photo = `adjust-photo-${KAOS}`;
    await userEvent.upload(d.getByTestId(`${photo}-input`), new File(["a"], "sobek.png", { type: "image/png" }));
    await waitFor(() => expect(d.getByTestId(`${photo}-shown`)).toHaveAttribute("data-state", "uploading"));

    await userEvent.click(d.getByTestId("adjust-kind-lost"));
    await waitFor(() => expect(box(KAOS)).toHaveValue(""));
    await expect(d.queryByTestId(`adjust-notes-${KAOS}`)).toBeNull();
    await typeNumber(box(KAOS), "2");

    await userEvent.click(d.getByTestId("adjust-kind-broken"));
    await waitFor(() => expect(box(KAOS)).toHaveValue(""));
    // The first photo lands now, and belongs to nothing any more.
    release();
    await typeNumber(box(KAOS), "1");
    await expect(d.getByTestId(`adjust-notes-${KAOS}`)).toHaveValue("");
    await record(d, "1 unit recorded broken on A-01");
    await expect(lastStockAdjust()?.items[0].imageOfProofUrl).toBeFalsy();
  },
};

/** Counted back down to 0, the line asks for no note and no photo. */
export const BackToZero: Story = {
  name: "Back to zero",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await typeNumber(box(KAOS), "1");
    await d.findByTestId(`adjust-notes-${KAOS}`);
    await userEvent.click(box(KAOS));
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => expect(box(KAOS)).toHaveValue("0"));
    await waitFor(() => expect(d.queryByTestId(`adjust-notes-${KAOS}`)).toBeNull());
    await expect(d.queryByTestId(`adjust-photo-${KAOS}`)).toBeNull();
    await expect(d.getByTestId("submit-adjust")).toBeDisabled();
  },
};

/** A photo still uploading cannot be replaced or removed, even after its field was hidden and shown again. */
export const PhotoOutlivesItsField: Story = {
  name: "Photo outlives its field",
  play: async () => {
    const release = holdUploads();
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await typeNumber(box(KAOS), "2");
    const photo = `adjust-photo-${KAOS}`;
    await userEvent.upload(d.getByTestId(`${photo}-input`), new File(["a"], "sobek.png", { type: "image/png" }));
    await waitFor(() => expect(d.getByTestId(`${photo}-shown`)).toHaveAttribute("data-state", "uploading"));

    await typeNumber(box(KAOS), "0");
    await waitFor(() => expect(d.queryByTestId(photo)).toBeNull());
    await typeNumber(box(KAOS), "2");
    await expect(await d.findByTestId(`${photo}-remove`)).toBeDisabled();
    await expect(d.getByTestId(`${photo}-pick`)).toBeDisabled();
    await expect(d.getByTestId("submit-adjust")).toBeDisabled();

    release();
    await waitFor(() => expect(d.getByTestId(`${photo}-shown`)).toHaveAttribute("data-state", "kept"));
    await record(d, "2 units recorded broken on A-01");
    await expect(lastStockAdjust()?.items[0].imageOfProofUrl).toBeTruthy();
  },
};

/** The photo is cropped in place: the cut one goes up and is the one recorded. */
export const CropThePhoto: Story = {
  name: "Crop the photo",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await typeNumber(box(KAOS), "1");
    const photo = `adjust-photo-${KAOS}`;
    await userEvent.upload(d.getByTestId(`${photo}-input`), await halvesPng("sobek.png", 1200, 800));
    await waitFor(() => expect(d.getByTestId(`${photo}-shown`)).toHaveAttribute("data-state", "kept"));
    const shown = () => within(d.getByTestId(photo)).getByRole("img") as HTMLImageElement;

    await cropToTheGreen(photo);
    await waitFor(() => expect(d.getByTestId(`${photo}-shown`)).toHaveTextContent("sobek.jpg"));
    await waitFor(() => expect(Math.abs(shown().naturalWidth - 360)).toBeLessThan(20));
    await waitFor(() => expect(d.getByTestId(`${photo}-shown`)).toHaveAttribute("data-state", "kept"));
    await record(d, "1 unit recorded broken on A-01");
    await expect(lastStockAdjust()?.items[0].imageOfProofUrl).toBeTruthy();
  },
};

/** Lost goods have no rack and no photo. */
export const Lost: Story = {
  play: async ({ canvasElement }) => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await userEvent.click(d.getByTestId("adjust-kind-lost"));
    await waitFor(() => expect(d.queryByTestId("adjust-broken-rack")).toBeNull());
    await typeNumber(box(KAOS), "2");
    await expect(d.queryByTestId(`adjust-photo-${KAOS}`)).toBeNull();
    await record(d, "2 units recorded lost from A-01");
    await expect(lastStockAdjust()).toMatchObject({ type: AdjustmentType.LOST, brokenRackId: 0n });

    const again = await reopened(canvasElement);
    await waitFor(() => expect(again.getByTestId(`adjust-held-${KAOS}`)).toHaveTextContent("58 good"));
  },
};

/** An empty rack has nothing to break or lose, but goods can be FOUND on it: the product is searched for. */
export const FoundOnAnEmptyRack: Story = {
  name: "Found on an empty rack",
  args: { from: rack(505n, "B-02") },
  play: async ({ canvasElement }) => {
    const d = await dialog();
    await d.findByTestId("adjust-empty");
    await userEvent.click(d.getByTestId("adjust-kind-found"));
    await d.findByTestId("adjust-add");
    await pick("adjust-add", `adjust-add-option-${BOTOL}`);
    await d.findByTestId(`adjust-line-${BOTOL}`);
    await typeNumber(box(BOTOL), "1");
    await record(d, "1 unit recorded found on B-02");
    await expect(lastStockAdjust()).toMatchObject({ type: AdjustmentType.FOUND, rackId: 505n, items: [{ skuId: 708n, count: 1n }] });

    const again = await reopened(canvasElement);
    await expect(await again.findByTestId(`adjust-held-${BOTOL}`)).toHaveTextContent("1 good");
  },
};

/** A product added by mistake is taken off again, and offered again. */
export const FoundProductTakenOff: Story = {
  name: "Found product taken off",
  args: { from: rack(505n, "B-02") },
  play: async () => {
    const d = await dialog();
    await userEvent.click(d.getByTestId("adjust-kind-found"));
    await d.findByTestId("adjust-add");
    await pick("adjust-add", `adjust-add-option-${BOTOL}`);
    await userEvent.click(await d.findByTestId(`adjust-remove-${BOTOL}`));
    await waitFor(() => expect(d.queryByTestId(`adjust-line-${BOTOL}`)).toBeNull());
    await pick("adjust-add", `adjust-add-option-${BOTOL}`);
    await d.findByTestId(`adjust-line-${BOTOL}`);
  },
};

/** From a product, the rack it was found on is any of the warehouse's, not only those holding it. */
export const FoundFromAProduct: Story = {
  name: "Found, from a product",
  args: { from: sku(708n) },
  play: async () => {
    const d = await dialog();
    await userEvent.click(d.getByTestId("adjust-kind-found"));
    await d.findByTestId("adjust-found-rack");
    await pickRack("adjust-found-rack", "B-02");
    await typeNumber(box(BOTOL), "2");
    await record(d, "2 units recorded found on B-02");
  },
};

/** A product on two racks: which one is asked first, and nothing is listed until it is answered. */
export const FromAProduct: Story = {
  name: "From a product",
  args: { from: sku(700n) },
  play: async () => {
    const d = await dialog();
    await d.findByTestId("adjust-from-A-01");
    await expect(d.queryByTestId(`adjust-line-${KAOS}`)).toBeNull();
    await userEvent.click(d.getByTestId("adjust-from-A-02"));
    await expect(await d.findByTestId(`adjust-held-${KAOS}`)).toHaveTextContent("38 good");
  },
};

/** It never had stock here, so there is no price to give it: refused whole, and the dialog stays to say so. */
export const FoundButNeverHere: Story = {
  name: "Found but never here",
  args: { from: sku(702n) },
  play: async () => {
    const d = await dialog();
    await userEvent.click(d.getByTestId("adjust-kind-found"));
    await d.findByTestId("adjust-found-rack");
    await pickRack("adjust-found-rack", "B-02");
    await typeNumber(box(code(702n)), "1");
    await send(d);
    await expect(await d.findByTestId("adjust-refused")).toHaveTextContent("belum pernah ada stoknya");
    // Refused, it no longer says it is ready; a change takes the refusal away.
    await expect(d.queryByTestId("adjust-state-ready")).toBeNull();
    await typeNumber(box(code(702n)), "2");
    await waitFor(() => expect(d.queryByTestId("adjust-refused")).toBeNull());
    await d.findByTestId("adjust-state-ready");
  },
};

/** Somebody took the goods while the dialog was open: refused whole, and what the rack holds is read again. */
export const RefusedWhole: Story = {
  name: "Refused whole",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await typeNumber(box(KAOS), "5");
    emptyStockRack(501n, 503n);
    await send(d);
    await expect(await d.findByTestId("adjust-refused")).toHaveTextContent("tinggal 0");
    await d.findByTestId("adjust-empty");
  },
};

/** More than the rack holds stays as typed and is refused in words — settled back to 60, it would be recorded for good. */
export const MoreThanTheRackHolds: Story = {
  name: "More than the rack holds",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await typeNumber(box(KAOS), "99");
    await userEvent.tab();
    await expect(await d.findByTestId(`adjust-over-${KAOS}`)).toHaveTextContent("only 60");
    await expect(box(KAOS)).toHaveValue("99");
    await expect(d.getByTestId("submit-adjust")).toBeDisabled();
    await typeNumber(box(KAOS), "9");
    await waitFor(() => expect(d.queryByTestId(`adjust-over-${KAOS}`)).toBeNull());
    await expect(d.getByTestId("submit-adjust")).toBeEnabled();
  },
};

/** Read back before it counts: going back sends nothing and keeps what was typed. */
export const ReadBackFirst: Story = {
  name: "Read back first",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    const before = lastStockAdjust();
    await pickRack("adjust-broken-rack", "B-02");
    await typeNumber(box(KAOS), "3");
    const asked = await readBack(d);
    await expect(asked.getByTestId("adjust-summary")).toHaveTextContent("Broken on A-01, kept on B-02");
    await expect(asked.getByTestId("adjust-summary")).toHaveTextContent("3 pcs");
    await userEvent.click(asked.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await expect(lastStockAdjust()).toBe(before);
    await expect(box(KAOS)).toHaveValue("3");
  },
};

/** A rack of many: found by name or code, and a count typed before the search is still recorded. */
export const SearchedByNameOrCode: Story = {
  name: "Searched by name or code",
  args: { from: rack(506n, "A-1") },
  beforeEach: () => void crowdStockRack(),
  play: async () => {
    const d = await dialog();
    await userEvent.click(d.getByTestId("adjust-kind-lost"));
    await d.findByTestId(`adjust-line-${KAOS}`, {}, { timeout: 4000 });
    await typeNumber(box(KAOS), "1");

    const search = d.getByTestId("adjust-search");
    const other = allProducts().slice(0, 11).find((p) => p.id !== 700n)!;
    await userEvent.type(search, other.productCode.toLowerCase(), { delay: 40 });
    await waitFor(() => expect(d.queryByTestId(`adjust-line-${KAOS}`)).toBeNull());
    await expect(d.getByTestId(`adjust-line-${other.productCode}`)).toBeVisible();
    await typeNumber(box(other.productCode), "1");

    // A scanner's Enter only searches, though the form is ready to send.
    await waitFor(() => expect(d.getByTestId("submit-adjust")).toBeEnabled());
    await userEvent.type(search, "zzz{Enter}", { delay: 40 });
    await expect(await d.findByTestId("adjust-search-none")).toBeVisible();
    await expect(screen.queryByRole("alertdialog")).toBeNull();

    await userEvent.click(d.getByTestId("adjust-search-clear"));
    await userEvent.type(search, product(700n).name.toUpperCase(), { delay: 40 });
    await expect(await d.findByTestId(`adjust-line-${KAOS}`)).toBeVisible();
    await expect(d.queryByTestId(`adjust-line-${other.productCode}`)).toBeNull();

    const asked = await readBack(d);
    await expect(asked.getByTestId("adjust-summary")).toHaveTextContent(KAOS);
    await expect(asked.getByTestId("adjust-summary")).toHaveTextContent(other.productCode);
    await userEvent.click(asked.getByTestId("confirm-action"));
    await waitFor(() => expect(lastStockAdjust()?.items.map((i) => i.skuId).sort()).toEqual([700n, other.id].sort()));
  },
};

/** Half a unit is no unit: the dialog says so and waits. */
export const NotAWholeNumber: Story = {
  name: "Not a whole number",
  play: async () => {
    const d = await dialog();
    await d.findByTestId(`adjust-line-${KAOS}`);
    await userEvent.type(box(KAOS), "1.5", { delay: 40 });
    await d.findByTestId("adjust-state-missing-whole-700");
    await expect(d.getByTestId("submit-adjust")).toBeDisabled();
  },
};
