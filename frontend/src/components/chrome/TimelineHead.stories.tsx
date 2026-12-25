import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { Box } from "@chakra-ui/react";
import { expect, screen, within } from "storybook/test";

import { PublicUserSchema } from "../../gen/warehouse/user/v1/user_pb";
import { formatUnixDateTimeShort } from "../../lib/datetime";
import { userEvent } from "../../lib/userEventStory";
import { layerHears } from "./layerStory";
import { TimelineHead, type TimelineHeadProps, WIDE_TIMELINE_PX, description, useWideTimeline } from "./TimelineHead";

// THE FIRST LINE OF A TIMELINE STEP (a-timeline-step-is-headed-by-its-date-and-person) — the date, then the person: wide,
// the date spelled out and the person right after it; narrow, the date short and the person at the far right, a long
// name cut. Each story draws it in a box of a set width and lets the head MEASURE it, as a timeline does.
const meta = {
  title: "Components/Chrome/TimelineHead",
  component: TimelineHead,
  parameters: { docs: { description: { component: description } } },
  args: { at: 0n, wide: true, testId: "step" },
} satisfies Meta<typeof TimelineHead>;

export default meta;
type Story = StoryObj<typeof meta>;

// 16 December 2026, 11:11 WIB.
const AT = 1_797_394_260n;
const budi = create(PublicUserSchema, { id: 62n, username: "budi", name: "Budi Santoso", avatarUrl: "" });
const longName = create(PublicUserSchema, {
  id: 63n,
  username: "bartholomew",
  name: "Bartholomew Alexander Wiryawan Kusumanegara",
  avatarUrl: "",
});

/** The head inside a box `width` px wide, measuring it as a timeline measures its root. */
function Measured({ width, ...props }: Omit<TimelineHeadProps, "wide" | "testId"> & { width: number }) {
  const [measure, wide] = useWideTimeline<HTMLDivElement>();

  return (
    <Box ref={measure} w={`${width}px`} borderWidth="1px" borderStyle="dashed" p="0">
      <TimelineHead {...props} wide={wide} testId="step" />
    </Box>
  );
}

const box = (el: HTMLElement) => el.getBoundingClientRect();

// WIDE — the date spelled out, *16 December 2026 11:11*, and the person right after it, not pushed to the end.
export const Wide: Story = {
  name: "Wide · the date in full, the person beside it",
  render: () => <Measured width={640} at={AT} user={budi} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const head = canvas.getByTestId("step-head");

    await expect(head).toHaveAttribute("data-wide", "true");
    await expect(canvas.getByTestId("step-at")).toHaveTextContent(/^16 December 2026 11:11$/);
    const gap = box(canvas.getByTestId("step-by")).left - box(canvas.getByTestId("step-at")).right;
    await expect(gap).toBeGreaterThanOrEqual(8);
    await expect(gap).toBeLessThanOrEqual(16);
    await expect(box(head).right - box(canvas.getByTestId("step-by")).right).toBeGreaterThan(200);
    // The person is an icon and the name.
    await expect(canvas.getByTestId("step-by")).toHaveTextContent(/^Budi Santoso$/);
    await expect(canvas.getByTestId("step-by").querySelector("svg")).not.toBeNull();
  },
};

// NARROW — a phone, a side column, a popup: the short date, the person at the far right.
export const Narrow: Story = {
  name: "Narrow · the short date, the person at the right",
  render: () => <Measured width={320} at={AT} user={budi} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const head = canvas.getByTestId("step-head");

    await expect(head).toHaveAttribute("data-wide", "false");
    await expect(canvas.getByTestId("step-at")).toHaveTextContent(formatUnixDateTimeShort(AT));
    await expect(Math.abs(box(head).right - box(canvas.getByTestId("step-by")).right)).toBeLessThan(1.5);
  },
};

// THE LINE BETWEEN THEM — at the threshold it is wide, a pixel under it is narrow.
export const TheThreshold: Story = {
  name: "Wide from 480px",
  render: () => (
    <>
      <Box data-testid="at-threshold">
        <Measured width={WIDE_TIMELINE_PX} at={AT} user={budi} />
      </Box>
      <Box data-testid="under-threshold">
        <Measured width={WIDE_TIMELINE_PX - 1} at={AT} user={budi} />
      </Box>
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(within(canvas.getByTestId("at-threshold")).getByTestId("step-head")).toHaveAttribute("data-wide", "true");
    await expect(within(canvas.getByTestId("under-threshold")).getByTestId("step-head")).toHaveAttribute("data-wide", "false");
  },
};

// A NAME TOO LONG FOR ITS ROOM is cut with an ellipsis — the date stays whole, and nothing runs past the box.
export const ALongNameIsCut: Story = {
  name: "Narrow · a long name is cut",
  render: () => <Measured width={300} at={AT} user={longName} isOverride />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const head = canvas.getByTestId("step-head");
    const name = canvas.getByText(longName.name);

    await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
    await expect(getComputedStyle(name).textOverflow).toBe("ellipsis");
    const at = canvas.getByTestId("step-at");
    await expect(at.scrollWidth).toBeLessThanOrEqual(at.clientWidth + 1);
    // The Root team badge keeps its room beside the cut name.
    await expect(canvas.getByTestId("root-team-badge")).toBeVisible();
    await expect(box(canvas.getByTestId("root-team-badge")).right).toBeLessThanOrEqual(box(head).right + 1);
  },
};

// THE PERSON'S CARD — a looked-up person opens their picture, name and @username in a popover.
export const ThePersonOpensTheirCard: Story = {
  name: "The person opens their card",
  render: () => <Measured width={640} at={AT} user={budi} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("step-by-open"));
    const card = await screen.findByTestId("step-by-card");
    await layerHears(card);

    await expect(card).toHaveTextContent("Budi Santoso");
    await expect(card).toHaveTextContent("@budi");
  },
};

// A PERSON NOT LOOKED UP — the name the screen has for them, with the icon, and nothing to open.
export const ANameNotLookedUp: Story = {
  name: "A name not looked up",
  render: () => <Measured width={640} at={AT} name="User #7" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("step-by")).toHaveTextContent(/^User #7$/);
    await expect(canvas.getByTestId("step-by").querySelector("svg")).not.toBeNull();
    await expect(canvas.queryByTestId("step-by-open")).toBeNull();
  },
};

// NO TIME, NOBODY — the step's own words for a missing time, and no person at all.
export const NoTimeNobody: Story = {
  name: "No time, nobody",
  render: () => <Measured width={640} at={0n} noDate="Date not recorded" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("step-at")).toHaveTextContent("Date not recorded");
    await expect(canvas.queryByTestId("step-by")).toBeNull();
  },
};

// WHICH TEAM'S SIDE — where two teams move one record (a return), the side after the person; a long name gives way to it.
export const TheSideAfterThePerson: Story = {
  name: "The side after the person",
  render: () => <Measured width={320} at={AT} user={longName} side={<span data-testid="side">Warehouse</span>} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const side = canvas.getByTestId("side");

    await expect(side).toBeVisible();
    await expect(side.getBoundingClientRect().left).toBeGreaterThanOrEqual(canvas.getByTestId("step-by").getBoundingClientRect().left);
    await expect(side.scrollWidth).toBeLessThanOrEqual(side.clientWidth || side.scrollWidth);
    await expect(side.getBoundingClientRect().right).toBeLessThanOrEqual(
      canvasElement.querySelector("div[class]")!.getBoundingClientRect().left + 340,
    );
  },
};
