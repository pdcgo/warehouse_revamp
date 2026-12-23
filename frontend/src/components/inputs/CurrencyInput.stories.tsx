import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Field } from "@chakra-ui/react";
import { expect, fn, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import {
  CurrencyInput,
  description,
  formatDecimalDigits,
  formatDigits,
  toDecimalDigits,
  toDigits,
} from "./CurrencyInput";

const meta = {
  title: "Components/Inputs/CurrencyInput",
  component: CurrencyInput,
  parameters: {
    docs: { description: { component: description } },
  },
  args: {
    value: "",
    onChange: fn(),
    "aria-label": "Price",
  },
} satisfies Meta<typeof CurrencyInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const WithValue: Story = { args: { value: "20000" } };

/**
 * "0" UNTIL SOMETHING IS TYPED (owner, `a-money-field-shows-0-until-typed`) — the placeholder, never the
 * value: the field still emits "" until a digit arrives. A caller may pass its own.
 */
export const ShowsZeroUntilTyped: Story = {
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole("textbox", { name: "Price" });
    await expect(field).toHaveAttribute("placeholder", "0");
    await expect(field).toHaveValue("");
  },
};

export const Large: Story = { args: { value: "125000000" } };

export const InAField: Story = {
  render: (args) => {
    const [value, setValue] = useState("20000");

    return (
      <Field.Root w="64">
        {/* The label no longer has to say "Rupiah" — the addon does. */}
        <Field.Label>Harga</Field.Label>
        <CurrencyInput {...args} value={value} onChange={setValue} />
        <Field.HelperText>Raw value: {value || "(empty)"}</Field.HelperText>
      </Field.Root>
    );
  },
};

// ⚠ THE "Rp" IS BESIDE THE NUMBER, NEVER IN IT (owner). A money field has to say what it is, but a
// prefix living in the VALUE is a character the caret has to be walked past and every parser has to
// strip back off. The addon is drawn over the field instead, so what the caller holds is still digits.
export const TheRpAddonIsNotPartOfTheValue: Story = {
  args: { value: "20000" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("currency-input-addon")).toHaveTextContent("Rp");

    const input = canvas.getByLabelText("Price");
    await expect(input).toHaveValue("20.000");

    await userEvent.type(input, "5");
    await expect(args.onChange).toHaveBeenLastCalledWith("200005");
  },
};

// The contract: the CALLER holds raw digits and never sees a separator. `value` in and `onChange`
// out are both unformatted, which is what lets every existing `toRupiah(...)` parse keep working.
export const EmitsRawDigitsButDisplaysGrouped: Story = {
  args: { value: "20000" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    const input = canvas.getByLabelText("Price");
    await expect(input).toHaveValue("20.000");

    await userEvent.type(input, "0");

    // Grouped on screen, raw on the wire.
    await expect(args.onChange).toHaveBeenLastCalledWith("200000");
  },
};

// ⚠ THE BUG THIS COMPONENT EXISTS FOR (#166). Every money field starts at "0", so typing into a
// `type="number"` produced "020000" — and a person who types 20000 and sees 020000 stops trusting
// the field.
export const DropsLeadingZeros: Story = {
  args: { value: "0" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.type(canvas.getByLabelText("Price"), "5");

    await expect(args.onChange).toHaveBeenLastCalledWith("5");
  },
};

// A stray "-" or "e" is not a price, and `type="number"` would have silently accepted both.
//
// ⚠ This story is STATEFUL, and it has to be. The component is fully controlled, so a story that
// pins `value` to a constant re-renders the field back to that constant after every keystroke —
// typing "-1e5" would then report only the last character and the test would pass or fail on
// something that never happens in a real form.
export const RefusesAnythingThatIsNotADigit: Story = {
  render: (args) => {
    const [value, setValue] = useState("");

    return (
      <>
        <CurrencyInput {...args} value={value} onChange={setValue} />
        <span data-testid="raw">{value}</span>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.type(canvas.getByLabelText("Price"), "-1e5");

    // The minus and the "e" are gone; the digits survive in order.
    await expect(canvas.getByTestId("raw")).toHaveTextContent("15");
  },
};

// The pure helpers, pinned directly — the rounding rules are easier to read as a table than as a
// sequence of keystrokes, and these are exported precisely so callers can reuse them.
export const FormattingRules: Story = {
  render: () => (
    <table data-testid="rules">
      <thead>
        <tr>
          <th>raw</th>
          <th>toDigits</th>
          <th>formatDigits</th>
        </tr>
      </thead>
      <tbody>
        {["", "0", "000", "007", "20000", "-1e5", "1.234.567"].map((raw) => (
          <tr key={raw}>
            <td>{JSON.stringify(raw)}</td>
            <td>{JSON.stringify(toDigits(raw))}</td>
            <td>{JSON.stringify(formatDigits(toDigits(raw)))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  ),
  play: async () => {
    // "" stays "" rather than becoming "0": an empty field is a person who has not typed yet, and
    // filling it with a zero on their behalf answers a question they were still thinking about.
    await expect(toDigits("")).toBe("");
    // …but an explicit zero IS a legitimate price (a sample, a transfer), so "000" collapses to "0".
    await expect(toDigits("000")).toBe("0");
    await expect(toDigits("007")).toBe("7");
    await expect(formatDigits("20000")).toBe("20.000");
  },
};

// WITH `fraction` A FIGURE KEEPS ITS FRACTION (the-backend-never-rounds-money): a draft's platform total of
// Rp 150.000,5 is shown as such, and the person types a comma to start a fraction of up to 3 places. The raw value
// carries a "." so `Number(raw)` reads it exactly. Stateful for the same reason as RefusesAnythingThatIsNotADigit.
export const TypesAFractionAfterAComma: Story = {
  args: { fraction: true },
  render: (args) => {
    const [value, setValue] = useState("150000.5");

    return (
      <>
        <CurrencyInput {...args} value={value} onChange={setValue} />
        <span data-testid="raw">{value}</span>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByLabelText("Price");

    await expect(input).toHaveValue("150.000,5");

    await userEvent.type(input, "557");
    // Three places at most: the fourth digit is not taken.
    await expect(canvas.getByTestId("raw")).toHaveTextContent("150000.555");
    await expect(input).toHaveValue("150.000,555");

    await userEvent.clear(input);
    await userEvent.type(input, "12666,99");
    await expect(canvas.getByTestId("raw")).toHaveTextContent("12666.99");
    await expect(input).toHaveValue("12.666,99");

    await expect(toDecimalDigits("150.000,")).toBe("150000.");
    await expect(formatDecimalDigits("150000.")).toBe("150.000,");
    await expect(toDecimalDigits(",5")).toBe("0.5");
    // Without `fraction` the comma is not a digit, as before.
    await expect(toDigits("12,5")).toBe("125");
  },
};
