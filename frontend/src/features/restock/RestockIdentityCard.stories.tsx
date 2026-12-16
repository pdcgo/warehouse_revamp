import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { RestockIdentityCard } from "./RestockIdentityCard";
import { storyRestock } from "./storyRestock";

// WHICH RESTOCK, AS AN IDENTITY CARD — what the restock lists' *Ubah Tag* opens with (the-ubah-tag-popup-shows-the-restock):
// a tile, the resi as the title (bold, copyable), the courier under it, the status at the right.
const meta = {
  title: "Features/Restock/RestockIdentityCard",
  component: RestockIdentityCard,
  args: { request: storyRestock(501n), testId: "identity" },
} satisfies Meta<typeof RestockIdentityCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The resi is the title — bold, a copy button — and the courier sits under it; the status at the right. */
export const WithResi: Story = {
  name: "The resi is the title, the courier under it",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = canvas.getByTestId("identity-title");
    const resi = canvas.getByTestId("identity-receipt-value");

    await expect(title).toHaveTextContent(/^JNE0123456789$/);
    await expect(resi.tagName).toBe("BUTTON");
    await expect(Number(getComputedStyle(resi).fontWeight)).toBeGreaterThanOrEqual(700);
    await waitFor(() => expect(canvas.getByTestId("identity-courier")).toHaveTextContent(/^JNE$/));
    await expect(canvas.getByTestId("identity-courier").getBoundingClientRect().top).toBeGreaterThanOrEqual(
      title.getBoundingClientRect().bottom - 1,
    );
    await expect(canvas.getByTestId("identity-status")).toHaveTextContent("Ongoing");
  },
};

/** No resi — the title says so, and there is nothing to copy. */
export const NoResi: Story = {
  name: "No resi — the title says so",
  args: { request: { ...storyRestock(501n), receipt: "" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("identity-title")).toHaveTextContent(/^No tracking number$/);
    await expect(canvas.queryByTestId("identity-receipt-value")).toBeNull();
  },
};

/** THE NARROWEST PHONE (320px), a long resi — cut with "…" (its tooltip says it whole), the status badge kept inside. */
export const ALongResiAt320: Story = {
  name: "320px — a long resi is cut, the status stays inside",
  args: { request: storyRestock(504n) },
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = canvas.getByTestId("identity");
    const shown = canvas.getByTestId("identity-receipt-value-shown");

    await expect(shown).toHaveTextContent("JNE-CGK-20260911-0000111122-REG");
    await expect(shown.scrollWidth).toBeGreaterThan(shown.clientWidth);
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    await expect(canvas.getByTestId("identity-status").getBoundingClientRect().right).toBeLessThanOrEqual(
      card.getBoundingClientRect().right,
    );
  },
};
