import { Text } from "@chakra-ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { orderDrafts, teams } from "../../../../.storybook/fixtures";
import { dialogGivesTheFocusBack, openRowSheet, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { OrderDraftsPage } from "../index";

// THE DRAFTS LIST'S ROW MENU ON A PHONE (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click)
// — as on a desktop, the table keeps its last column for each row's ⋯ (`draft-actions-<id>`); on a phone it opens
// the desktop row's menu as a bottom sheet: the draft's name, *Hapus Draf Pesanan*. The desktop's own pins are
// `../index.stories.tsx` *OneDraftDeletesFromItsMenu*.

const SELLER = teams[1]!; // Toko Melati (12) — the only team with drafts
const READY = orderDrafts.find((d) => d.id === 202n)!;

const Routed = routedPage(
  [
    { path: "/outbound/order-drafts", element: <OrderDraftsPage /> },
    { path: "/outbound/orders/new", element: <Text data-testid="at-order-form">order form</Text> },
  ],
  "/outbound/order-drafts",
);

const meta = {
  title: "Pages/Selling/Outbound/Order Drafts/RowMenu",
  component: OrderDraftsPage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: asTeam(SELLER.id),
  render: () => <Routed />,
} satisfies Meta<typeof OrderDraftsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnAPhoneTheDotsOpenASheet: Story = {
  name: "Phone: each row's ⋯ opens the menu as a sheet",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dots = await canvas.findByTestId(`draft-actions-${READY.id}`, {}, { timeout: 4000 });

    const sheet = await openRowSheet(dots, `draft-menu-${READY.id}`);
    await expect(within(sheet).getByTestId(`draft-menu-${READY.id}-title`)).toHaveTextContent(`Draft ${READY.externalId}`);
    await expect(rowMenuOrder(sheet)).toEqual([`draft-menu-${READY.id}-title`, `draft-delete-${READY.id}`]);
    // A tap on the ⋯ or in the sheet never opens the draft.
    await expect(canvas.queryByTestId("at-order-form")).toBeNull();
    await waitFor(() => expect(screen.getByTestId(`draft-delete-${READY.id}`)).toBeVisible(), { timeout: 5000 });
  },
};

/**
 * DELETE'S CONFIRM GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): the ready draft's ⋯ → Delete, then Esc, three
 * times over with the pointer left where the item was; the focus is back on the ⋯ each time, never on the page.
 */
export const DeleteGivesTheFocusBack: Story = {
  name: "Desktop — Delete's confirm gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const row = await within(canvasElement).findByTestId(`draft-row-${READY.id}`, {}, { timeout: 4000 });
    await dialogGivesTheFocusBack(row, `draft-menu-${READY.id}`, `draft-delete-${READY.id}`);
  },
};
