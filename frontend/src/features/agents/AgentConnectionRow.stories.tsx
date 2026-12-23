import { create } from "@bufbuild/protobuf";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../.storybook/heldClock";
import { toastSays } from "../../components/feedback/toastStory";
import { AgentConnectionSchema } from "../../gen/warehouse/user/v1/agent_pb";
import { formatUnixDateTime } from "../../lib/datetime";
import { userEvent } from "../../lib/userEventStory";
import { AgentConnectionRow, description } from "./AgentConnectionRow";

// One AI agent's connection — the row /profile's AI Agents and Settings' AI Agents both draw.

const at = (iso: string) => BigInt(Math.floor(new Date(iso).getTime() / 1000));

const usedInit = {
  id: 701n,
  userId: 61n,
  teamId: 12n,
  name: "ChatGPT, Ani's laptop",
  clientName: "ChatGPT",
  createdAtUnix: at("2026-10-23T06:05:00Z"),
  expiresAtUnix: at("2027-01-21T06:05:00Z"),
  lastUsedAtUnix: at("2026-11-02T03:10:00Z"),
};
const used = create(AgentConnectionSchema, usedInit);

const meta = {
  title: "Features/Agents/AgentConnectionRow",
  component: AgentConnectionRow,
  parameters: { docs: { description: { component: description } } },
  args: { connection: used, context: "Toko Melati", revoke: fn(async () => {}) },
} satisfies Meta<typeof AgentConnectionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

// TODAY IS HELD at 10:00 WIB on 10 Nov 2026, between the three fixed dates — each a few weeks off, so each reads short
// on any real day (past 6 months a moment would drop its clock for its year: the 6-month line since #397).
export const Used: Story = {
  beforeEach: () => moveTheClock("2026-11-10T03:00:00Z"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("agent-connection-name-701")).toHaveTextContent("ChatGPT, Ani's laptop");
    await expect(canvas.getByText("ChatGPT")).toBeVisible();
    await expect(canvas.getByTestId("agent-connection-context-701")).toHaveTextContent("Toko Melati");
    // Every time in WIB, the table's short form: within 6 months no year, whatever the year (21 Jan is next year's).
    await expect(canvas.getByTestId("agent-connection-dates-701")).toHaveTextContent(
      "Connected 23 Oct 13:05 · Expires 21 Jan 13:05 · Last used 2 Nov 10:10",
    );
  },
};

// An agent that has not read anything yet says "never" — not a dash that reads as missing data.
export const NeverUsed: Story = {
  args: {
    connection: create(AgentConnectionSchema, { ...usedInit, id: 702n, teamId: 0n, name: "Claude", clientName: "Claude", lastUsedAtUnix: 0n }),
    context: "Every team",
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("agent-connection-dates-702")).toHaveTextContent(/Last used never$/);
  },
};

// A long name gives up the room, never the agent's badge or the Revoke — on a phone, Revoke is its icon.
export const ALongNameOnAPhone: Story = {
  args: {
    connection: create(AgentConnectionSchema, {
      ...usedInit,
      name: "ChatGPT on the shared laptop at the packing table beside the scanner, second floor, Gudang Pusat",
    }),
  },
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const revoke = within(canvasElement).getByTestId("agent-revoke-701");

    await expect(revoke).toBeVisible();
    await expect(revoke).toHaveAccessibleName("Revoke");
    await expect(revoke).not.toHaveTextContent("Revoke");
  },
};

// Revoke asks first; only the dialog's Revoke revokes.
export const RevokeAsksFirst: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("agent-revoke-701"));
    const dialog = await screen.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("ChatGPT stops reading your data at once.");
    await expect(args.revoke).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByTestId("confirm-action"));
    await waitFor(() => expect(args.revoke).toHaveBeenCalledTimes(1));
    await toastSays("ChatGPT, Ani's laptop revoked");
  },
};

// PAST THE 6-MONTH LINE a date drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄 2026-12-12),
// and once ANY of a row's three did, the dates line's hover reads all three in the full form (#403). Today held at 10:00
// WIB on 2 Jan 2027: one connection made in June, one last week.
const OLD = at("2026-06-14T02:10:00Z"); // 14 Jun 2026 09:10 WIB
const RECENT = at("2026-12-30T03:00:00Z"); // 30 Dec 2026 10:00 WIB
const junesExpiry = at("2027-03-14T03:00:00Z");
const madeInJune = create(AgentConnectionSchema, {
  ...usedInit,
  id: 703n,
  createdAtUnix: OLD,
  expiresAtUnix: junesExpiry,
  lastUsedAtUnix: RECENT,
});
const madeLastWeek = create(AgentConnectionSchema, {
  ...usedInit,
  id: 704n,
  name: "Claude, Budi's desk",
  clientName: "Claude",
  createdAtUnix: RECENT,
  expiresAtUnix: at("2027-03-30T03:00:00Z"),
  lastUsedAtUnix: at("2027-01-01T03:00:00Z"),
});

/** June's line reads `Connected 14 Jun 2026 · …`, all three moments in full on hover; last week's has no hover. */
export const AnOldConnectionGivesItsClockOnHover: Story = {
  name: "A date past 6 months — its year, the whole line on hover",
  beforeEach: () => moveTheClock("2027-01-02T03:00:00Z"),
  render: (args) => (
    <>
      <AgentConnectionRow {...args} connection={madeInJune} />
      <AgentConnectionRow {...args} connection={madeLastWeek} />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const old = canvas.getByTestId("agent-connection-dates-703");
    await expect(old).toHaveTextContent(/^Connected 14 Jun 2026 · Expires 14 Mar 10:00 · Last used 30 Dec 10:00$/);
    await expect(old).toHaveAttribute(
      "title",
      `Connected ${formatUnixDateTime(OLD)} · Expires ${formatUnixDateTime(junesExpiry)} · Last used ${formatUnixDateTime(RECENT)}`,
    );
    await expect(formatUnixDateTime(OLD)).toMatch(/09:10/);

    const recent = canvas.getByTestId("agent-connection-dates-704");
    await expect(recent).toHaveTextContent(/^Connected 30 Dec 10:00 · Expires 30 Mar 10:00 · Last used 1 Jan 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};
