import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Field, Stack, Text } from "@chakra-ui/react";
import { expect, fireEvent, fn, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { QuantityInput, description } from "./QuantityInput";

const meta = {
  title: "Components/Inputs/QuantityInput",
  component: QuantityInput,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { value: "3", onChange: fn(), testId: "qty" },
} satisfies Meta<typeof QuantityInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Empty: Story = { args: { value: "" } };

export const Disabled: Story = { args: { value: "3", disabled: true } };

export const Bounded: Story = { args: { value: "3", min: 1, max: 5 } };

export const InsideAField: Story = {
  render: function Render(args) {
    const [value, setValue] = useState("2");

    return (
      <Field.Root w="40">
        <Field.Label>Quantity</Field.Label>
        <QuantityInput {...args} value={value} onChange={setValue} min={1} />
        <Field.HelperText>Whole units.</Field.HelperText>
      </Field.Root>
    );
  },
};

// INVALID IS THE WHOLE CONTROL (owner, on the product form's minimum): in an invalid field the − and + take the box's red
// edge, so the three still read as one control rather than a red box set inside a grey one.
export const InvalidIsTheWholeControl: Story = {
  render: (args) => (
    <Field.Root w="40" invalid>
      <Field.Label>Minimum</Field.Label>
      <QuantityInput {...args} value="0" min={0} />
      <Field.ErrorText>Enter at least 1.</Field.ErrorText>
    </Field.Root>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const edge = (el: HTMLElement) => getComputedStyle(el).borderTopColor;
    const box = edge(canvas.getByTestId("qty"));

    await expect(edge(canvas.getByTestId("qty-minus"))).toBe(box);
    await expect(edge(canvas.getByTestId("qty-plus"))).toBe(box);
  },
};

// THE STEPPERS ARE OURS, and that is the whole reason this component exists: a native
// `type="number"` draws two 8px arrows in Chrome, a different pair in Safari and NOTHING on a phone —
// so on a table of quantities, ±1 was a thing you typed.
export const TheSteppersStep: Story = {
  render: function Render(args) {
    const [value, setValue] = useState("3");

    return (
      <Stack gap="2" w="40">
        <QuantityInput {...args} value={value} onChange={setValue} min={0} />
        <Text data-testid="readout">{value}</Text>
      </Stack>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The buttons are labelled in the app's own words (they are read out loud), so that is what this
    // asserts on rather than a class or a position.
    await userEvent.click(canvas.getByRole("button", { name: /increase/i }));
    await expect(canvas.getByTestId("readout")).toHaveTextContent("4");

    await userEvent.click(canvas.getByRole("button", { name: /decrease/i }));
    await userEvent.click(canvas.getByRole("button", { name: /decrease/i }));
    await expect(canvas.getByTestId("readout")).toHaveTextContent("2");
  },
};

// ⚠ THE BUG THIS PINS, and it is the reason the native control had to go: a wheel over a FOCUSED
// number input edits it. On a long order that is a silent change to a line somebody was scrolling
// past, and nothing on screen says it happened.
export const ScrollingOverItChangesNothing: Story = {
  render: function Render(args) {
    const [value, setValue] = useState("3");

    return (
      <Stack gap="2" w="40">
        <QuantityInput {...args} value={value} onChange={setValue} min={0} />
        <Text data-testid="readout">{value}</Text>
      </Stack>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByTestId("qty");

    await userEvent.click(input);
    fireEvent.wheel(input, { deltaY: -120 });
    fireEvent.wheel(input, { deltaY: 120 });

    await expect(canvas.getByTestId("readout")).toHaveTextContent("3");
  },
};

// A VALUE IS A STRING, and the empty one is not zero: a box somebody cleared is a box waiting for a
// number, and a form holding `0` there would place an order for none of something.
export const ClearingLeavesItEmptyNotZero: Story = {
  args: { value: "3" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.clear(canvas.getByTestId("qty"));

    await expect(args.onChange).toHaveBeenLastCalledWith("");
  },
};

// ACROSS THE FORM (`fill` — owner, on Terima, with a picture: *"form diterima / rusak jadi seperti digambar"*,
// a-count-at-the-door-is-a-box-across-the-form): ONE box the field's width, the −, the figure and the + together in its
// middle; the steppers still step, and an invalid field turns the box's edge red.
export const AcrossTheForm: Story = {
  name: "Across the form (fill)",
  // On a desktop the three hug the figure; a phone sets the steppers at the ends (below).
  globals: { viewport: { value: "desktop1440" } },
  render: function Render(args) {
    const [value, setValue] = useState("");

    return (
      <Stack gap="4" w="96">
        <Field.Root>
          <Field.Label>Received</Field.Label>
          <QuantityInput {...args} fill value={value} onChange={setValue} />
        </Field.Root>
        <Field.Root invalid>
          <Field.Label>Broken</Field.Label>
          <QuantityInput {...args} fill value="9" testId="bad" />
        </Field.Root>
        <Text data-testid="readout">{value}</Text>
      </Stack>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByTestId("qty");
    const box = input.closest<HTMLElement>("[data-qty-box]")!;
    const field = box.parentElement!.getBoundingClientRect();
    const rect = (el: HTMLElement) => el.getBoundingClientRect();

    // The box is the field's width; the −, the figure and the + sit together in its middle.
    await expect(Math.abs(rect(box).width - field.width)).toBeLessThan(1);
    await expect(Math.abs(rect(box).width - 384)).toBeLessThan(1);
    const minus = canvas.getByTestId("qty-minus");
    const plus = canvas.getByTestId("qty-plus");
    const middle = (rect(minus).left + rect(plus).right) / 2;
    await expect(Math.abs(middle - (rect(box).left + rect(box).width / 2))).toBeLessThan(2);
    // …a little off the figure (owner: *"masih terlalu jauh dari angkanya"*, *"cuma gap sedikit dari nilainya"*, then
    // *"gapnya tambah sedikit"*): a 4px gap either side of the figure, whose box is as wide as its digits — an empty box's
    // 0 included. Each button a 36px circle (*"hover effect bg lingkaran"*), never stretched by NumberInput's `flex: 1`;
    // its glyph the put-away row's 14px (*"kelihatan kebesaran"*).
    await expect(Math.round(rect(input).left - rect(minus).right)).toBe(4);
    await expect(Math.round(rect(plus).left - rect(input).right)).toBe(4);
    await expect(rect(input).width).toBeLessThan(16);
    await expect(rect(minus).width).toBe(36);
    await expect(rect(minus).height).toBe(36);
    await expect(parseFloat(getComputedStyle(minus).borderTopLeftRadius)).toBeGreaterThanOrEqual(18);
    const glyph = (button: HTMLElement) => button.querySelector("svg")!.getBoundingClientRect();
    await expect(glyph(minus).width).toBe(14);
    // An empty box shows its 0 as the placeholder, the figure a size up.
    await expect(input).toHaveAttribute("placeholder", "0");
    await expect(parseFloat(getComputedStyle(input).fontSize)).toBe(16);

    await userEvent.click(plus);
    await userEvent.click(plus);
    await expect(canvas.getByTestId("readout")).toHaveTextContent("2");
    await userEvent.click(minus);
    await expect(canvas.getByTestId("readout")).toHaveTextContent("1");

    // Invalid: the box's edge is the error's.
    const bad = canvas.getByTestId("bad").closest<HTMLElement>("[data-qty-box]")!;
    await expect(getComputedStyle(bad).borderTopColor).not.toBe(getComputedStyle(box).borderTopColor);
  },
};

/**
 * ACROSS THE FORM, ON A PHONE (the-steppers-sit-at-the-ends-on-a-phone) — the − at the box's left end, the + at its right, the
 * figure in the middle with all the room between them: the two stay under the thumb in one place whatever the number, and a
 * tap anywhere between them types.
 */
export const AcrossTheFormOnAPhone: Story = {
  name: "Across the form, phone",
  globals: { viewport: { value: "mobile2" } },
  render: function Render(args) {
    const [value, setValue] = useState("9");

    return <QuantityInput {...args} fill value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByTestId("qty");
    const box = input.closest<HTMLElement>("[data-qty-box]")!.getBoundingClientRect();
    const rect = (id: string) => canvas.getByTestId(id).getBoundingClientRect();

    await expect(rect("qty-minus").left - box.left).toBeLessThan(8);
    await expect(box.right - rect("qty-plus").right).toBeLessThan(8);
    await expect(Math.round(rect("qty").left - rect("qty-minus").right)).toBe(4);
    await expect(Math.round(rect("qty-plus").left - rect("qty").right)).toBe(4);
    await expect(getComputedStyle(input).textAlign).toBe("center");

    // A second digit moves neither of them.
    const minusAt = rect("qty-minus").left;
    const plusAt = rect("qty-plus").left;
    await userEvent.click(canvas.getByTestId("qty-plus"));
    await waitFor(() => expect(input).toHaveValue("10"));
    await expect(rect("qty-minus").left).toBe(minusAt);
    await expect(rect("qty-plus").left).toBe(plusAt);
  },
};

/**
 * BOXED — `fill`'s one box without the stretch, for a quantity in a ROW (owner, on Terima's put-away row: *"di penempatan -+
 * juga sama seperti itu"*): as wide as what it holds, so it grows with the figure, 40px tall beside an md picker.
 */
export const BoxedInARow: Story = {
  name: "Boxed (in a row)",
  render: function Render(args) {
    const [value, setValue] = useState("9");

    return (
      <Stack direction="row" align="center" gap="2" w="96">
        <Text flex="1">A-01-1</Text>
        <QuantityInput {...args} boxed value={value} onChange={setValue} testId="row-qty" />
      </Stack>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByTestId("row-qty");
    const box = input.closest<HTMLElement>("[data-qty-box]")!;
    const one = box.getBoundingClientRect().width;

    await expect(box.getBoundingClientRect().height).toBe(40);
    // As wide as the two circles, the gaps and the figure — nowhere near the row's 384px.
    await expect(one).toBeLessThan(110);
    await userEvent.click(canvas.getByTestId("row-qty-plus"));
    // The box writes the step back a frame later.
    await waitFor(() => expect(input).toHaveValue("10"));
    // A second digit, a wider box.
    await waitFor(() => expect(box.getBoundingClientRect().width).toBeGreaterThan(one));
  },
};

/**
 * A SIZE DOWN — `size="sm"` on the one-box look (owner, on Koreksi Jumlah Terima: *"koreksi diterima dan input +- sm"*): the
 * box a field's height at sm (36px), the circles 32px, the glyph 12px, the figure 14px.
 */
export const BoxedSmall: Story = {
  name: "Boxed, sm",
  render: function Render(args) {
    const [value, setValue] = useState("9");

    return (
      <Stack direction="row" align="center" gap="2" w="96">
        <Text flex="1">Koreksi diterima</Text>
        <QuantityInput {...args} boxed size="sm" value={value} onChange={setValue} testId="small-qty" />
      </Stack>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByTestId("small-qty");
    const box = input.closest<HTMLElement>("[data-qty-box]")!;
    const minus = canvas.getByTestId("small-qty-minus").getBoundingClientRect();

    await expect(box.getBoundingClientRect().height).toBe(36);
    await expect(minus.width).toBe(32);
    await expect(minus.height).toBe(32);
    await expect(canvas.getByTestId("small-qty-minus").querySelector("svg")!.getBoundingClientRect().width).toBe(12);
    await expect(getComputedStyle(input).fontSize).toBe("14px");
    await userEvent.click(canvas.getByTestId("small-qty-plus"));
    await waitFor(() => expect(input).toHaveValue("10"));
  },
};

/**
 * A BOX THAT OPENS AT A REAL 0 (`typeOver` — a rack's count, counting-is-drawn-as-accepting): entering it selects the 0, so
 * the first digit takes its place — 4, never 04 — while a figure already typed is left as it is.
 */
export const OpensAtAReal0: Story = {
  name: "Opens at a real 0",
  render: function Render(args) {
    const [value, setValue] = useState("0");

    return <QuantityInput {...args} value={value} onChange={setValue} min={0} fill typeOver />;
  },
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByTestId<HTMLInputElement>("qty");
    await expect(box).toHaveValue("0");

    box.focus();
    await waitFor(() => expect([box.selectionStart, box.selectionEnd]).toEqual([0, 1]));
    await userEvent.keyboard("4");
    await waitFor(() => expect(box).toHaveValue("4"));

    box.blur();
    box.focus();
    await expect(box.selectionStart).toBe(box.selectionEnd);
  },
};
