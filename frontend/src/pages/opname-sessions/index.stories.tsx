import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../.storybook/heldClock";
import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { opnameNoActiveSession } from "../../../.storybook/opnameStub";
import { opnameClient } from "../../api/clients";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { formatUnixDateTime } from "../../lib/datetime";
import { userEvent } from "../../lib/userEventStory";
import { OpnameSessionsPage } from "./index";

// The stock count (accepted 2026-11-02) — the stock count's decisions (docs/business/inventory/opname_decision.md).
//
// Gudang Pusat (11) runs count #15 — `all`, mid-count — and has #13 cancelled, #12 and #9 finished. One active count per
// warehouse (one-active-count-per-warehouse), so New Count waits until #15 ends.

const Routed = routedPage(
  [
    { path: "/inventories/opname/sessions", element: <OpnameSessionsPage /> },
    marker("/inventories/opname/sessions/:sessionId", "at-session-detail"),
    marker("/inventories/opname/sessions/:sessionId/count", "at-session-count"),
  ],
  "/inventories/opname/sessions",
);

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/List",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("opname-session-row-15", {}, { timeout: 4000 });
  return canvas;
}

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // The active count stands above the history, with its progress.
    await expect(canvas.getByTestId("opname-active-session")).toHaveTextContent("Count #15 is active");
    await expect(canvas.getByTestId("opname-active-progress")).toHaveTextContent("3 of 6 rows counted, on 3 racks");
    // The history, newest first.
    await expect(canvas.getByTestId("opname-session-row-13")).toBeInTheDocument();
    await expect(canvas.getByTestId("opname-session-row-9")).toBeInTheDocument();
    // One active count at a time: New Count waits.
    await expect(canvas.getByTestId("opname-new-session")).toBeDisabled();
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // A phone reads each count as a block, not a squeezed table.
    await expect(canvas.getByTestId("opname-sessions-blocks")).toBeInTheDocument();
    await expect(canvas.queryByTestId("opname-sessions-table")).toBeNull();
  },
};

// A COUNT PAST THE 6-MONTH LINE drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄 2026-12-12),
// and its cell gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027. The fixtures are dated
// when their module loads, on the real clock, so the story sets the two starts it reads itself, as the list answers
// them: #9 was planned on 14 Jun 2026 at 09:10 WIB, past the line; #12 on 30 Dec at 10:00, inside it.
const PLANNED_IN_JUNE = BigInt(Date.parse("2026-06-14T02:10:00Z") / 1000);
const PLANNED_LAST_WEEK = BigInt(Date.parse("2026-12-30T03:00:00Z") / 1000);

/** June's count reads `14 Jun 2026`, its full moment on hover; last week's reads `30 Dec 10:00`, nothing on hover. */
export const AnOldCountGivesItsClockOnHover: Story = {
  name: "A count past 6 months — its year, the clock on hover",
  beforeEach: () => {
    const realClock = moveTheClock("2027-01-02T03:00:00Z");
    const real = opnameClient.opnameSessionList;
    const spy = spyOn(opnameClient, "opnameSessionList").mockImplementation(async (req, options) => {
      const res = await real(req, options);
      for (const it of res.items) {
        if (it.d.case !== "session") continue;
        const sessions = it.d.value.mapData;
        if (sessions["9"]) sessions["9"].createdAtUnix = PLANNED_IN_JUNE;
        if (sessions["12"]) sessions["12"].createdAtUnix = PLANNED_LAST_WEEK;
      }

      return res;
    });

    return () => {
      spy.mockRestore();
      realClock();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const old = canvas.getByTestId("opname-session-when-9");
    await expect(old).toHaveTextContent(/^14 Jun 2026$/);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(PLANNED_IN_JUNE));
    await expect(formatUnixDateTime(PLANNED_IN_JUNE)).toMatch(/09:10/);

    const recent = canvas.getByTestId("opname-session-when-12");
    await expect(recent).toHaveTextContent(/^30 Dec 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};

// Staff come here to count: no New Count, no watch page — only Count on the active one.
export const StaffOnlyCount: Story = {
  beforeEach: asRole(Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("opname-new-session")).toBeNull();
    await expect(canvas.queryByTestId("opname-active-open")).toBeNull();
    await userEvent.click(canvas.getByTestId("opname-active-count"));
    await canvas.findByTestId("at-session-count");
  },
};

// With no active count, the admin plans one: all racks, started at once, and the watch page opens.
export const NewCountWhenNoneIsActive: Story = {
  beforeEach: opnameNoActiveSession,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("opname-session-row-15", {}, { timeout: 4000 });

    await expect(canvas.queryByTestId("opname-active-session")).toBeNull();
    await userEvent.click(canvas.getByTestId("opname-new-session"));
    const dialog = await screen.findByTestId("opname-new-session-dialog");
    // The dialog says what it locks.
    await expect(within(dialog).getByTestId("opname-new-session-lock")).toHaveTextContent("locked");
    // ON A DESKTOP IT IS A DIALOG, NOT A SHEET — its own height, well short of the window (full screen is the phone's,
    // by the JS breakpoint; a responsive `size` once stretched it to the window).
    await waitFor(() => expect(dialog.getBoundingClientRect().height).toBeLessThan(window.innerHeight * 0.8));
    await userEvent.click(within(dialog).getByTestId("opname-new-session-submit"));
    await canvas.findByTestId("at-session-detail");
  },
};

// A rack plan needs its rack before it can start — the target is a filter, and an empty one selects nothing.
export const APlanNeedsItsTarget: Story = {
  beforeEach: opnameNoActiveSession,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("opname-session-row-15", {}, { timeout: 4000 });

    await userEvent.click(canvas.getByTestId("opname-new-session"));
    const dialog = await screen.findByTestId("opname-new-session-dialog");
    await userEvent.click(within(dialog).getByTestId("opname-plan-placement"));
    await waitFor(() => expect(within(dialog).getByTestId("opname-new-session-submit")).toBeDisabled());
  },
};

// A team plan: the team is picked inside the dialog — its list renders inline, so it takes the click.
export const PlanOneTeam: Story = {
  beforeEach: opnameNoActiveSession,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("opname-session-row-15", {}, { timeout: 4000 });

    await userEvent.click(canvas.getByTestId("opname-new-session"));
    const dialog = await screen.findByTestId("opname-new-session-dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.click(within(dialog).getByTestId("opname-plan-team"));
    await userEvent.click(await within(dialog).findByRole("combobox"));
    const option = await within(dialog).findByTestId("team-select-option-SL-01");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(within(dialog).getByTestId("opname-new-session-submit")).toBeEnabled());
    await userEvent.click(within(dialog).getByTestId("opname-new-session-submit"));
    await canvas.findByTestId("at-session-detail");
  },
};

// A product plan: the product is picked from what THIS warehouse holds or has held (a-warehouse-picks-only-what-it-has-held)
// — the warehouse Admin may not discover every team's catalogue, and a count counts what is here. "beras" finds Toko
// Melati's Beras, with its owner, and not Toko Anggrek's Beras Premium, which was never here; the count starts on it.
export const PlanOneProduct: Story = {
  beforeEach: opnameNoActiveSession,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("opname-session-row-15", {}, { timeout: 4000 });

    await userEvent.click(canvas.getByTestId("opname-new-session"));
    const dialog = await screen.findByTestId("opname-new-session-dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.click(within(dialog).getByTestId("opname-plan-product"));
    await waitFor(() => expect(within(dialog).getByTestId("opname-new-session-submit")).toBeDisabled());
    await expect(dialog).toHaveTextContent("Only products this warehouse holds or has held");

    const input = await within(dialog).findByRole("combobox");
    await userEvent.click(input);
    await userEvent.type(input, "beras", { delay: 20 });
    const option = await within(dialog).findByTestId("product-select-option-SKU-BERAS-5K");
    await waitFor(() => expect(option).toBeVisible());
    await expect(option).toHaveTextContent("Toko Melati");
    await waitFor(() => expect(within(dialog).getAllByRole("option")).toHaveLength(1));
    await expect(within(dialog).queryByTestId("product-select-option-SL-03-ANG-039")).toBeNull();
    // Read again: the picker opens on its first page (a-product-picker-needs-no-two-letters), and the option found there
    // is redrawn when the typed answer lands — a click on the old node goes nowhere.
    await userEvent.click(within(dialog).getByTestId("product-select-option-SKU-BERAS-5K"));

    await waitFor(() => expect(within(dialog).getByTestId("opname-new-session-submit")).toBeEnabled());
    await userEvent.click(within(dialog).getByTestId("opname-new-session-submit"));
    await canvas.findByTestId("at-session-detail");
  },
};
