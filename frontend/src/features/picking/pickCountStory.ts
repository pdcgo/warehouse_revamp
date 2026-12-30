import { expect, waitFor } from "storybook/test";

// STORY-ONLY — reading a pick card's two figures (pickParts' PickQty). Imported by `*.stories.tsx` only.

/** THE COUNT READS `have` of `need` — *Diminta* and *Dipindai*, each in its own box; waits for the scan or the press to land. */
export async function countIs(count: HTMLElement, have: number, need: number): Promise<void> {
  await waitFor(() => {
    expect(count).toHaveAttribute("data-have", String(have));
    expect(count).toHaveAttribute("data-need", String(need));
    expect(count).toHaveTextContent(new RegExp(`${need}\\D+${have}$`));
  });
}
