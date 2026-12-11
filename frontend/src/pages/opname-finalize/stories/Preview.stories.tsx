import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { opnameAllMatch } from "../../../../.storybook/opnameStub";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { OpnameFinalizePage } from "../index";

// THE FINALIZE PREVIEW — docs/acceptances/inventory/opname.md's `frontend` given of *finalize opname* when every row
// matches its book, as the given's `warehouse:owner` (backlog #196).
//
// Count #21 at Gudang Cabang (14), every row counted by Budi and Eko — here each at its book (opnameAllMatch).

const Routed = routedPage(
  [{ path: "/inventories/opname/sessions/:sessionId/finalize", element: <OpnameFinalizePage /> }],
  "/inventories/opname/sessions/21/finalize",
);

const meta = {
  title: "Pages/Warehouse/Adjustment & Audit/Stock Opname/Finalize/Preview",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(14n)();
    asRole(Role.WAREHOUSE_OWNER)();
    opnameAllMatch();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * opname.md 26 — `warehouse:owner` wants to settle a count (every row counted · all match the system) → says it only
 * releases the racks, no stock or debt changes.
 */
export const Opname26AllMatchOnlyReleasesTheRacks: Story = {
  name: "opname.md 26 — all match, only releases the racks",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("opname-finalize-summary", {}, { timeout: 4000 });

    await expect(canvas.getByTestId("opname-finalize-nothing")).toHaveTextContent(
      "Every product matches its book — finalizing only releases the racks.",
    );
    // Nothing to post: no product line, nothing owed.
    await expect(canvas.getByTestId("opname-finalize-products")).toHaveTextContent("0");
    await expect(canvas.getByTestId("opname-finalize-owed")).toHaveTextContent("Rp 0");
    await expect(canvas.getByTestId("opname-finalize-submit")).toBeEnabled();
  },
};
