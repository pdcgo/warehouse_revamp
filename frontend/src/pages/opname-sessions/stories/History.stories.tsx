import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../../.storybook/heldClock";
import { asTeam } from "../../../../.storybook/pageStory";
import { opnameClient } from "../../../api/clients";
import { formatUnixDateTime } from "../../../lib/datetime";
import { userEvent } from "../../../lib/userEventStory";
import { OPNAME_LIST_META, loaded, routedAt } from "./kit";

// STOCK COUNTS — the history: every count this warehouse ran.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/List/History",
  ...OPNAME_LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const CancelledTab = routedAt("/inventories/opname/sessions?status=cancel");

// A ROW OPENS ITS COUNT, a finished one too.
export const Opens: Story = {
  name: "A row opens its count",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-session-row-12"));
    await canvas.findByTestId("at-session-detail");
  },
};

export const OneStatus: Story = {
  name: "One status",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-tab-finish"));
    await waitFor(() => expect(canvas.queryByTestId("opname-session-row-15")).toBeNull(), { timeout: 5000 });
    await expect(canvas.getByTestId("opname-session-row-12")).toBeInTheDocument();
    await expect(canvas.getByTestId("opname-session-row-9")).toBeInTheDocument();
    // The count under way stays above, whichever status is read.
    await expect(canvas.getByTestId("opname-active-session")).toBeInTheDocument();
  },
};

// THE STATUS IS IN THE ADDRESS (a-lists-filters-live-in-the-url) — a link opens it, and one with no count says so.
export const NoneWithThatStatus: Story = {
  name: "None with that status",
  beforeEach: asTeam(14n),
  render: () => <CancelledTab />,
  play: async ({ canvasElement }) => {
    const hint = await within(canvasElement).findByTestId("opname-sessions-empty", {}, { timeout: 5000 });

    await expect(hint).toHaveTextContent("No count with this status.");
  },
};
// NOTHING COUNTED HERE YET (an-empty-list-shows-a-hint) — whoever plans them is told where to begin, and New Count is open.
export const NothingYet: Story = {
  name: "Nothing yet",
  beforeEach: () => {
    const real = opnameClient.opnameSessionList;
    const spy = spyOn(opnameClient, "opnameSessionList").mockImplementation(async (req, options) => {
      const res = await real(req, options);
      res.items = [];
      res.ids = [];
      return res;
    });

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const hint = await canvas.findByTestId("opname-sessions-empty", {}, { timeout: 5000 });

    await expect(hint).toHaveTextContent("Start with New Count");
    await expect(canvas.queryByTestId("opname-active-session")).toBeNull();
    await expect(canvas.getByTestId("opname-new-session")).toBeEnabled();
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
  name: "An old date",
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
