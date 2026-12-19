import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { drawn } from "./drawnStory";

// HOW A `drawn` MISS READS (lib/drawnStory.ts, #488) — the wait every page story's draw goes through. A miss names the
// test id that did not come and, in one short line, what IS drawn: the outermost test ids, or the first words when no
// test id is drawn — never a dump of the page. Its stack starts at the story's line, so a file with several `drawn`
// waits says which one missed. Each story misses ON PURPOSE, on a short wait, and reads the error it got.

const PARTS = ["header", "items", "total", "notes", "foot", "history"] as const;

/** A page as a story sees it: six parts with test ids (a nested one inside the first), or only words while it loads. */
function APage({ loading }: { loading: boolean }) {
  if (loading) {
    return <p>Memuat restock 503 …</p>;
  }

  return (
    <div>
      {PARTS.map((part) => (
        <section key={part} data-testid={`drawn-check-${part}`}>
          {part === "header" ? <h2 data-testid="drawn-check-title">Restock 503</h2> : part}
        </section>
      ))}
    </div>
  );
}

const meta = {
  title: "Lib/drawnStory",
  component: APage,
  args: { loading: false },
  parameters: { layout: "padded" },
} satisfies Meta<typeof APage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The error a wait that misses throws — `drawn` is asked for a test id the page never draws. */
async function aMiss(canvasElement: HTMLElement, testId: string): Promise<Error> {
  try {
    await drawn(canvasElement, testId, 300);
  } catch (err) {
    return err as Error;
  }
  throw new Error(`drawn found "${testId}", which the page never draws`);
}

/**
 * A MISS NAMES ITS TEST ID — and the outermost parts drawn (the nested title is not one), four of them and how many
 * more, on one line with no markup; the stack's first frame is the story's own line.
 */
export const AMissNamesItsTestId: Story = {
  name: "A miss names its test id and what is drawn",
  play: async ({ canvasElement }) => {
    await drawn(canvasElement, "drawn-check-history");

    const err = await aMiss(canvasElement, "drawn-check-supplier");
    await expect(err.message).toBe(
      '"drawn-check-supplier" was not drawn in 300 ms — on screen: test ids drawn-check-header, drawn-check-items, ' +
        "drawn-check-total, drawn-check-notes (+2 more)",
    );
    await expect(err.message).not.toMatch(/[\n<]/);

    const top = (err.stack ?? "").split("\n").find((line) => /^\s+at /.test(line));
    await expect(top).toMatch(/drawnStory\.stories\.tsx/);
  },
};

/** A MISS ON A PAGE WITH NO TEST ID YET — it says the page's first words instead. */
export const AMissOnWordsOnly: Story = {
  name: "A miss with no test id drawn says the first words",
  args: { loading: true },
  play: async ({ canvasElement }) => {
    const err = await aMiss(canvasElement, "drawn-check-header");
    await expect(err.message).toBe(
      '"drawn-check-header" was not drawn in 300 ms — on screen: no test id, text "Memuat restock 503 …"',
    );
  },
};
