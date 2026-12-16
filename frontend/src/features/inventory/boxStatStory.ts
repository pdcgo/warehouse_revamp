import { expect, within } from "storybook/test";

/** The five box cards' ids, in their order (BoxStatCards). */
export const BOX_CARDS = ["products", "received", "good", "broken", "missing"] as const;

/**
 * EVERY BOX CARD CARRIES AN ICON AND THE LARGE, HEAVIER FIGURE (owner, 2026-12-16: *"di detail dan accept restok,
 * summarynya ada icon dan lebih bold, kedepannya semua juga begitu"*, a-summary-card-carries-an-icon-and-a-bold-figure):
 * the icon at the card's top-right, the figure 20px in Lato Black — the lead card no larger than the rest.
 */
export async function boxCardsCarryIconsAndBoldFigures(root: HTMLElement, prefix: string) {
  const strip = within(root).getByTestId(`${prefix}-stats`);

  for (const id of BOX_CARDS) {
    const card = within(strip).getByTestId(`${prefix}-stat-${id}`);
    const icon = within(card).getByTestId(`${prefix}-stat-${id}-icon`);
    await expect(Math.abs(card.getBoundingClientRect().right - icon.getBoundingClientRect().right)).toBeLessThan(16);
    await expect(icon.getBoundingClientRect().top - card.getBoundingClientRect().top).toBeLessThan(16);

    const figure = getComputedStyle(within(card).getByTestId(`${prefix}-stat-${id}-value`));
    await expect(parseFloat(figure.fontSize)).toBe(20);
    await expect(figure.fontWeight).toBe("900");
  }
}

/** A theme token's colour as the browser computes it. */
function tokenColour(token: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(--chakra-colors-${token.replace(".", "-")})`;
  document.body.appendChild(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}

const OUTCOME_TONES = { good: "success", broken: "error", missing: "warning" } as const;

/**
 * THE OUTCOMES' FIGURES SAY WHAT THEY ARE, WHEN THERE IS ONE (owner, 2026-12-16: *"warna value statistic rusak merah, baik
 * hijau, kurang kuning … jika isinya ada saja"*, a-box-cards-figure-is-coloured-when-there-is-one): each of Baik, Rusak and
 * Kurang named in `toned` has its figure in its tone — green, red, amber — and the rest are plain (0, or not counted). The
 * card stays grey either way.
 */
export async function boxFiguresSayTheirTone(root: HTMLElement, prefix: string, toned: Array<keyof typeof OUTCOME_TONES>) {
  const strip = within(root).getByTestId(`${prefix}-stats`);
  const plain = getComputedStyle(within(strip).getByTestId(`${prefix}-stat-received-value`)).color;

  for (const [id, tone] of Object.entries(OUTCOME_TONES) as Array<[keyof typeof OUTCOME_TONES, string]>) {
    const card = within(strip).getByTestId(`${prefix}-stat-${id}`);
    const figure = within(card).getByTestId(`${prefix}-stat-${id}-value`);
    await expect(card).not.toHaveAttribute("data-tone");
    if (toned.includes(id)) {
      await expect(figure).toHaveAttribute("data-tone", tone);
      await expect(getComputedStyle(figure).color).toBe(tokenColour(`${tone}.fg`));
    } else {
      await expect(figure).not.toHaveAttribute("data-tone");
      await expect(getComputedStyle(figure).color).toBe(plain);
    }
  }
}
