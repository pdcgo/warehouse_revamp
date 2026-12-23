import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { opnameNoActiveSession } from "../../../../.storybook/opnameStub";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { OpnameSessionsPage } from "../index";

// NEW COUNT — docs/acceptances/inventory/opname.md's `frontend` given of *create opname* that the server refuses for
// an empty plan, as the given's `warehouse:owner` (backlog #196).
//
// Gudang Pusat (11) with no active count (opnameNoActiveSession): its rack B-02-1 (43) holds nothing — the seed's
// empty `Rack 3`.

const Routed = routedPage(
  [
    { path: "/inventories/opname/sessions", element: <OpnameSessionsPage /> },
    marker("/inventories/opname/sessions/:sessionId", "at-session-detail"),
  ],
  "/inventories/opname/sessions",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/List/NewCount",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_OWNER)();
    opnameNoActiveSession();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * opname.md 9 — `warehouse:owner` wants to check the shelves against the system (plan: one rack, Rack 3 · Rack 3 empty)
 * → cannot start, nothing to count.
 */
export const Opname9AnEmptyRackCannotStart: Story = {
  name: "opname.md 9 — an empty rack cannot start",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("opname-session-row-15", {}, { timeout: 4000 });

    await userEvent.click(canvas.getByTestId("opname-new-session"));
    const dialog = await screen.findByTestId("opname-new-session-dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.click(within(dialog).getByTestId("opname-plan-placement"));

    // The rack picker renders inline, inside the dialog.
    await userEvent.click(within(dialog).getByTestId("opname-plan-rack"));
    const option = await within(dialog).findByTestId("rack-select-option-43", {}, { timeout: 5000 });
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await waitFor(() => expect(within(dialog).getByTestId("opname-new-session-submit")).toBeEnabled());
    await userEvent.click(within(dialog).getByTestId("opname-new-session-submit"));

    // Refused: the dialog stays, saying there is nothing to count — no count opened.
    await waitFor(() => expect(within(dialog).getByTestId("opname-new-session-error")).toHaveTextContent("nothing to count"), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId("at-session-detail")).toBeNull();
  },
};
