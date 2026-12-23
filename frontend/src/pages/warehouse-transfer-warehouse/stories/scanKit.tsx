import { expect, screen, waitFor } from "storybook/test";

import { layerTakesTheFocus } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { loaded } from "./kit";

// WHAT PINDAI PAKET'S STORIES SHARE — ./Scan.stories.tsx (a desktop) and ./ScanPhone.stories.tsx. Gudang Pusat (11) sends
// 601 and 609 (just opened), 602 (processed), 603 (shipped), 604 (arrived), and receives 608 (shipped).

export { WAREHOUSE_META } from "./kit";

/** A line for each kind of transfer: two to pick, one to ship, two with nothing to do, one at its way in. */
export const EVERY_KIND = "601\n609\n602\nJNE7788990011\nJNT5544332211\nSCP9988776655";

/** The page with its Scan tab open. */
export async function openScan(canvasElement: HTMLElement, first?: string) {
  const canvas = await loaded(canvasElement, first);
  await userEvent.click(canvas.getByTestId("transfer-direction-scan"));
  await canvas.findByTestId("transfer-scan");
  return canvas;
}

/** A handheld scanner: the code in a burst, then Enter, with no field focused (warehouse-order-pick/stories/kit.tsx). */
export async function scan(code: string) {
  await userEvent.keyboard(`${code}{Enter}`, { delay: null });
}

/** Several at once through Manual Input — every line of them found, so it closes. */
export async function addByHand(canvas: Awaited<ReturnType<typeof loaded>>, lines: string) {
  await userEvent.click(canvas.getByTestId("transfer-scan-manual"));
  const field = await screen.findByTestId("transfer-manual-text");
  await layerTakesTheFocus(await screen.findByTestId("transfer-manual"));
  await userEvent.click(field);
  await userEvent.paste(lines);
  await waitFor(() => expect(screen.getByTestId("transfer-manual-add")).toBeEnabled());
  await userEvent.click(screen.getByTestId("transfer-manual-add"));
  await waitFor(() => expect(screen.queryByTestId("transfer-manual")).toBeNull(), { timeout: 5000 });
}

/** The statuses on screen, in order — `<direction>-<status>`. */
export const groupsShown = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll<HTMLElement>("[data-testid^='transfer-scan-group-']")].map((el) =>
    el.dataset.testid!.replace("transfer-scan-group-", ""),
  );

/** Where an act's link goes, its ids read plain. */
export const hrefOf = (link: HTMLElement) => decodeURIComponent(link.getAttribute("href") ?? "");
