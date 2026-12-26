import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { opnameAllMatch } from "../../../../.storybook/opnameStub";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { OPNAME_FINALIZE_META, loaded } from "./kit";

// THE FINALIZE PREVIEW — what each product posts (broken-posts-as-written-the-rest-nets), and
// docs/acceptances/inventory/opname.md's `frontend` given of *finalize opname* when every row matches its book, as the
// given's `warehouse:owner` (backlog #196).
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Finalize/Preview",
  ...OPNAME_FINALIZE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * opname.md 26 — `warehouse:owner` wants to settle a count (every row counted · all match the system) → says it only
 * releases the racks, no stock or debt changes.
 */
export const Opname26AllMatchOnlyReleasesTheRacks: Story = {
  name: "opname.md 26 — all match, only releases the racks",
  beforeEach: () => {
    asTeam(14n)();
    asRole(Role.WAREHOUSE_OWNER)();
    opnameAllMatch();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const hint = canvas.getByTestId("opname-finalize-nothing");
    await expect(hint).toHaveTextContent("Every product matches the system");
    await expect(hint).toHaveTextContent("Finalizing only releases the racks — no stock changes.");
    // Nothing to post: no product line, nothing owed — and nothing to be told to check.
    await expect(canvas.queryByTestId("opname-finalize-notice")).toBeNull();
    await expect(canvas.getByTestId("opname-finalize-products")).toHaveTextContent("0");
    await expect(canvas.getByTestId("opname-finalize-owed")).toHaveTextContent("Rp 0");
    await expect(canvas.getByTestId("opname-finalize-submit")).toBeEnabled();
  },
};

// EACH KIND IS A ROW OF ITS OWN, the product and its figures standing once beside them. A tear and a unit on the wrong rack:
// 1 short is the broken one, and the move costs nothing.
export const BrokenAndMoved: Story = {
  name: "Broken, and moved rack",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const rows = within(canvas.getByTestId("opname-finalize-product-74")).getAllByRole("row");

    await expect(rows).toHaveLength(2);
    await expect(within(rows[0]).getAllByRole("cell")[0]).toHaveAttribute("rowspan", "2");
    await expect(canvas.getByTestId("opname-finalize-difference-74")).toHaveTextContent("−1");
    await expect(rows[0]).toHaveTextContent("Broken");
    await expect(rows[0]).toHaveTextContent("#51");
    await expect(rows[0]).toHaveTextContent("Rp 62.000");
    await expect(rows[1]).toHaveTextContent("Moved rack");
    await expect(rows[1]).not.toHaveTextContent("Rp");
  },
};

// SHORT 3 is lost, taken from the oldest batch first, each at its own price.
export const Short: Story = {
  name: "Short, oldest batch first",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const [oldest, next] = within(canvas.getByTestId("opname-finalize-product-700")).getAllByRole("row");

    await expect(canvas.getByTestId("opname-finalize-difference-700")).toHaveTextContent("−3");
    await expect(oldest).toHaveTextContent("#31");
    await expect(oldest).toHaveTextContent("Rp 60.000");
    await expect(next).toHaveTextContent("#34");
    await expect(next).toHaveTextContent("Rp 32.000");
  },
};

// OVER 2 claims the old loss back first, then makes a new batch (a-surplus-claims-the-oldest-loss-first).
export const Over: Story = {
  name: "Over, an old loss first",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const [claimed, minted] = within(canvas.getByTestId("opname-finalize-product-702")).getAllByRole("row");

    await expect(canvas.getByTestId("opname-finalize-difference-702")).toHaveTextContent("+2");
    await expect(claimed).toHaveTextContent("Claimed back");
    await expect(claimed).toHaveTextContent("from loss #88");
    await expect(minted).toHaveTextContent("New stock");
    await expect(minted).toHaveTextContent("New batch");
  },
};

// A PRODUCT'S ROWS ARE ONE (a-row-that-opens-its-record-lights-up) — every cell of them lights up together, the next
// product's none, and a click on any row opens the product's page. A synthetic pointer sets no CSS `:hover`, so the story
// drives it with data-hover, which Chakra's `_hover` honours.
export const ItsRowsOpenTheProduct: Story = {
  name: "Its rows open the product",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const product = canvas.getByTestId("opname-finalize-product-700");
    const second = within(product).getAllByRole("row")[1]!;

    const grounds = (el: HTMLElement) => [...new Set([...el.querySelectorAll("td")].map((td) => getComputedStyle(td).backgroundColor))];
    const next = canvas.getByTestId("opname-finalize-product-702");
    const quiet = grounds(next);

    await expect(getComputedStyle(second).cursor).toBe("pointer");
    product.setAttribute("data-hover", "");
    await waitFor(() => expect(grounds(product)).not.toEqual(quiet));
    await expect(grounds(product)).toHaveLength(1);
    await expect(grounds(next)).toEqual(quiet);
    await userEvent.click(second);
    await expect(await canvas.findByTestId("at-product")).toBeInTheDocument();
  },
};

// …and its block on a phone.
export const ItsBlockOpensTheProduct: Story = {
  name: "Its block opens the product, phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getAllByTestId("opname-finalize-line-700")[0]!);
    await expect(await canvas.findByTestId("at-product")).toBeInTheDocument();
  },
};

// A small picture opens big (a-small-picture-opens-its-preview).
export const Picture: Story = {
  name: "Its picture opens",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const product = canvas.getByTestId("opname-finalize-product-74");

    await userEvent.click(await within(product).findByRole("button", { name: /Beras Pandan Wangi 5kg/ }));
    await layerHears(await screen.findByRole("dialog"));
  },
};

// ON A PHONE a block per product, each kind on two lines of its own — no table to scroll sideways.
export const Phone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const [oldest, next] = canvas.getAllByTestId("opname-finalize-line-700");

    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(oldest).toHaveTextContent("Batch #31");
    await expect(oldest).toHaveTextContent("2 × Rp 30.000");
    await expect(next).toHaveTextContent("Batch #34");
    await expect(canvas.getAllByTestId("opname-finalize-line-74")[1]).toHaveTextContent("1 unit");
  },
};
