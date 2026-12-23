import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { productsForStory } from "../../../../.storybook/productStub";
import { asAdminTeam, asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { AtBeras, berasAsDrawn, besideTheSidebarOnADesktop, loaded, routedAt, settled, tr } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// THE HEADER — the title row (the selling product page's ProductTitleRow: back · the NAME · its code to copy under it ·
// *Diarsipkan* when archived, Pindahkan and Sesuaikan at the right), the bar it becomes once scrolled past (the two as
// icons there), and the subject card under it (the picture and tags | the owner). #446, README ⚠7–8, ⚠14.

const meta = {
  title: "Pages/Warehouse/Products/Detail/Header",
  component: AtBeras,
  parameters: { signedIn: true, dataRouter: true },
  decorators: [besideTheSidebarOnADesktop],
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
    berasAsDrawn();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** SCROLLED — the title row sticks as a bar with its actions as icons, and they still open the dialogs. */
export const Scrolled: Story = {
  name: "Scrolled — the bar sticks, the actions as icons",
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(canvas.getByTestId("warehouse-product-name-bar")).not.toHaveAttribute("data-shown", "true");
    await userEvent.click(canvas.getByTestId("section-nav-history"));
    await waitFor(() => expect(canvas.getByTestId("warehouse-product-name-bar")).toHaveAttribute("data-shown", "true"), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("warehouse-product-sticky-sku")).toHaveTextContent("SKU-BERAS-5K");

    await userEvent.click(canvas.getByTestId("wp-action-move-sticky"));
    await waitFor(() => expect(screen.getByTestId("move-quantity")).toBeVisible(), { timeout: 5000 });
    await userEvent.keyboard("{Escape}");
    await userEvent.click(canvas.getByTestId("wp-action-adjust-sticky"));
    await waitFor(() => expect(screen.getByTestId("adjust-dialog")).toBeVisible(), { timeout: 5000 });
  },
};

/** Pindahkan and Sesuaikan open the stock list's own dialogs (#209) — never a lookalike; there is no Receive. */
export const TheActionsOpenTheDialogs: Story = {
  name: "Move and Adjust open the dialogs",
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(canvas.queryByTestId("wp-action-receive")).toBeNull();
    await userEvent.click(canvas.getByTestId("wp-action-move"));
    await waitFor(() => expect(screen.getByTestId("move-quantity")).toBeVisible(), { timeout: 5000 });
    await userEvent.keyboard("{Escape}");
    await userEvent.click(canvas.getByTestId("wp-action-adjust"));
    await waitFor(() => expect(screen.getByTestId("adjust-dialog")).toBeVisible(), { timeout: 5000 });
  },
};

/**
 * A MONITOR — the admin team READS a warehouse (the-admin-team-monitors-read-only): no Pindahkan, no Sesuaikan, in the
 * row or in the bar once scrolled; the page is otherwise whole. (The allowed side — the crew — is every other story.)
 */
export const AMonitorHasNoActions: Story = {
  name: "A monitor — no actions",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await expect(canvas.getByTestId("warehouse-product-onhand")).toHaveTextContent(/^8$/);
    await expect(canvas.queryByTestId("wp-action-move")).toBeNull();
    await expect(canvas.queryByTestId("wp-action-adjust")).toBeNull();

    await userEvent.click(canvas.getByTestId("section-nav-history"));
    await waitFor(() => expect(canvas.getByTestId("warehouse-product-name-bar")).toHaveAttribute("data-shown", "true"), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId("wp-action-move-sticky")).toBeNull();
    await expect(canvas.queryByTestId("wp-action-adjust-sticky")).toBeNull();
  },
};

/** Back leaves for the warehouse's Products — what it holds. */
export const BackToTheProducts: Story = {
  name: "Back — to Products",
  play: async ({ canvasElement }) => {
    const canvas = await settled(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-product-back"));
    await waitFor(() => expect(canvas.getByTestId("at-products")).toBeInTheDocument());
  },
};

const PICTURE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#c9a"/></svg>');
const KETAN = 7301n;
const AtKetan = routedAt(KETAN);

/** The subject card: the product's own picture (it opens big), its tags, and whose it is beside them. */
export const TheSubjectCard: Story = {
  name: "Subject card — picture, tags, owner",
  render: () => <AtKetan />,
  beforeEach: () => {
    productsForStory({ id: KETAN, teamId: 12n, productCode: "SKU-KETAN-1K", name: "Beras Ketan 1kg", imageUrl: PICTURE });
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("warehouse-product-owner")).toHaveTextContent("Toko Melati");
    await expect(canvas.getByTestId("wp-tags-none")).toBeVisible();
    await userEvent.click(canvas.getByTestId("warehouse-product-picture"));
    await waitFor(() => expect(screen.getByTestId("image-preview")).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByTestId("image-preview-image")).toHaveAttribute("src", PICTURE);
  },
};

/** An owner whose name could not be read: the owner half still stands, saying *Tidak ada* — as the old Info tab did. */
export const AnOwnerNotRead: Story = {
  name: "Subject card — owner not read",
  render: () => <AtKetan />,
  beforeEach: () => {
    productsForStory({ id: KETAN, teamId: 999_999n, productCode: "SKU-KETAN-1K", name: "Beras Ketan 1kg" });
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("warehouse-product-owner")).toHaveTextContent(tr("warehouseProduct.owner"));
    await expect(canvas.getByTestId("warehouse-product-owner-none")).toHaveTextContent(tr("warehouseProduct.none"));
  },
};
