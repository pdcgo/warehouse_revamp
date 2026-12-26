import type { Meta, StoryObj } from "@storybook/react-vite";
import { Package } from "lucide-react";
import { useTranslation } from "react-i18next";

import { asTeam } from "../../../../.storybook/pageStory";
import { returnAcceptScenario } from "../../../../.storybook/sessionScenario";
import { Section } from "../../../components/chrome/DetailSection";
import { usePickOrder } from "../../../features/picking/queries";
import { useRacks } from "../../../features/racks/queries";
import { type ReturnLineCount, ReturnLines } from "../components/ReturnLines";

// AN ACCEPTED RETURN'S GOODS WITH THEIR COUNT — sample figures: no read gives an accept's count back yet, so the page
// itself reads "—" (States › Accepted) and this is the one place the filled table is seen.

const WAREHOUSE_ID = 11n;

function CountedReturn() {
  const { t } = useTranslation();
  const order = usePickOrder({ warehouseId: WAREHOUSE_ID, orderId: 101n }).query.data?.order;
  const racks = useRacks({ warehouseId: WAREHOUSE_ID }).data ?? [];
  if (!order || racks.length === 0) return null;

  const [first, second, third] = order.items;
  const counts = new Map<string, ReturnLineCount>([
    [
      first.id.toString(),
      { broken: 1n, missing: 0n, note: "Sobek di jahitan bahu", placements: [{ rackId: racks[0].id, quantity: 1n }] },
    ],
    [second.id.toString(), { broken: 0n, missing: 1n, note: "", placements: [] }],
    [third.id.toString(), { broken: 0n, missing: 0n, note: "", placements: [{ rackId: racks[1].id, quantity: 1n }] }],
  ]);

  return (
    <Section icon={Package} title={t("restock.detail.products")} testId="return-detail-products">
      <ReturnLines order={order} counts={counts} warehouseId={WAREHOUSE_ID} />
    </Section>
  );
}

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Detail/Counted",
  component: CountedReturn,
  parameters: { signedIn: true },
  beforeEach: () => {
    asTeam(WAREHOUSE_ID)();
    returnAcceptScenario.accepted = [101n];
  },
} satisfies Meta<typeof CountedReturn>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Mobile: Story = { globals: { viewport: { value: "mobile1" } } };
