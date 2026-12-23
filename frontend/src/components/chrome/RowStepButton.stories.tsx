import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Table } from "@chakra-ui/react";
import { CircleCheck } from "lucide-react";
import { expect, fn, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { RowStepButton, description } from "./RowStepButton";

// A ROW'S ONE CRUCIAL ACTION — the team's next step, at the row's right end, a short label with the full name in its
// tooltip (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click). The demo: one order row whose click
// opens the record (`onOpen`), Enter on the focused row too; `onStep` is the button's act.

interface DemoArgs {
  label: string;
  fullLabel: string;
  disabled?: boolean;
  prominent?: boolean;
  onStep: () => void;
  onOpen: () => void;
}

function DemoRow({ label, fullLabel, disabled, prominent, onStep, onOpen }: DemoArgs) {
  return (
    <Box w="36rem">
      <Table.Root size="sm">
        <Table.Body>
          <Table.Row
            data-testid="row"
            tabIndex={0}
            cursor="pointer"
            onClick={onOpen}
            onKeyDown={(e) => {
              if (e.key === "Enter") onOpen();
            }}
          >
            <Table.Cell>#101</Table.Cell>
            <Table.Cell>Pak Hendra — Komunitas Baking</Table.Cell>
            <Table.Cell textAlign="end">
              <RowStepButton
                icon={CircleCheck}
                label={label}
                fullLabel={fullLabel}
                disabled={disabled}
                prominent={prominent}
                testId="step-101"
                onClick={onStep}
              />
            </Table.Cell>
          </Table.Row>
        </Table.Body>
      </Table.Root>
    </Box>
  );
}

const meta = {
  title: "Components/Chrome/RowStepButton",
  component: DemoRow,
  parameters: { docs: { description: { component: description } } },
  args: { label: "Konfirmasi", fullLabel: "Pindah ke Dikemas", onStep: fn(), onOpen: fn() },
} satisfies Meta<typeof DemoRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** THE SHORT LABEL ON THE ROW, THE FULL NAME IN ITS TOOLTIP — the button reads *Konfirmasi* beside its icon; resting the pointer on it says *Pindah ke Dikemas*. */
export const TheTooltipSaysTheFullName: Story = {
  name: "Short label, the full name in the tooltip",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByTestId("step-101");
    await expect(button).toHaveTextContent(/^Konfirmasi$/);
    await expect(button.querySelector("svg")).not.toBeNull();
    await expect(within(document.body).queryByTestId("step-101-tip")).toBeNull();

    await userEvent.hover(button);
    const tip = await within(document.body).findByTestId("step-101-tip", {}, { timeout: 3000 });
    await waitFor(() => expect(tip).toBeVisible(), { timeout: 5000 });
    await expect(tip).toHaveTextContent("Pindah ke Dikemas");
  },
};

/** A CLICK ON THE BUTTON NEVER REACHES THE ROW — the step runs, the record does not open; Enter on the focused button the same. */
export const AClickNeverOpensTheRecord: Story = {
  name: "A click acts, the row does not open",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId("step-101"));
    await expect(args.onStep).toHaveBeenCalledTimes(1);
    await expect(args.onOpen).not.toHaveBeenCalled();

    canvas.getByTestId("step-101").focus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onStep).toHaveBeenCalledTimes(2);
    await expect(args.onOpen).not.toHaveBeenCalled();

    // The rest of the row still opens it.
    await userEvent.click(canvas.getByText("Pak Hendra — Komunitas Baking"));
    await expect(args.onOpen).toHaveBeenCalledTimes(1);
  },
};

/** FILLED — `prominent`: the main tone, for a list whose one step is the thing to do there (the-restock-rows-step-is-filled). */
export const Prominent: Story = {
  name: "Prominent — filled in the main tone",
  args: { prominent: true },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByTestId("step-101");
    const probe = document.createElement("div");
    probe.style.backgroundColor = "var(--chakra-colors-brand-solid)";
    document.body.append(probe);
    const filled = getComputedStyle(probe).backgroundColor;
    probe.remove();
    await expect(getComputedStyle(button).backgroundColor).toBe(filled);
  },
};

/** DISABLED — drawn faded and not pressable; a click on it does nothing and still never opens the record; the tooltip still names it. */
export const Disabled: Story = {
  name: "Disabled — faded, does nothing, still named",
  args: { disabled: true },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByTestId("step-101");
    await expect(button).toBeDisabled();
    await expect(Number(getComputedStyle(button).opacity)).toBeLessThan(1);

    const wrap = button.parentElement as HTMLElement;
    await userEvent.click(wrap);
    await expect(args.onStep).not.toHaveBeenCalled();
    await expect(args.onOpen).not.toHaveBeenCalled();

    await userEvent.hover(wrap);
    const tip = await within(document.body).findByTestId("step-101-tip", {}, { timeout: 3000 });
    await waitFor(() => expect(tip).toBeVisible(), { timeout: 5000 });
    await expect(tip).toHaveTextContent("Pindah ke Dikemas");
  },
};

/** A LABEL THAT IS ALREADY THE FULL NAME (*Terima*) draws no tooltip repeating it. */
export const NoTooltipRepeatingTheLabel: Story = {
  name: "Label = full name — no tooltip",
  args: { label: "Terima", fullLabel: "Terima" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.hover(canvas.getByTestId("step-101"));
    await new Promise((r) => setTimeout(r, 600));
    await expect(within(document.body).queryByTestId("step-101-tip")).toBeNull();
  },
};
