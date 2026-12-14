import type { Meta, StoryObj } from "@storybook/react-vite";

import { inTabTitleFrame, tabTitleIs } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { EditAccepted, EditArrived, EditOngoing, FORM_META, loaded } from "./kit";

// RESTOCK FORM — the form as each person and each status opens it.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Restock/Form/States",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const CreateAsCustomerService: Story = {
  name: "As customer service",
  beforeEach: () => {
    asRole(Role.SELLING_CS)();
  },
};

// The browser tab names the restock being edited — the page's heading, then the order id its detail page leads with
// (the-browser-tab-names-the-page-and-its-record).
export const EditWhileOngoing: Story = {
  render: () => <EditOngoing />,
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    await loaded(canvasElement, "restock-edit-page");
    await tabTitleIs("Edit Restock INV/2026/10/1001 · PDC Warehouse");
  },
};

export const EditWhileArrived: Story = { render: () => <EditArrived /> };

export const NotEditableOnceAccepted: Story = { render: () => <EditAccepted /> };
