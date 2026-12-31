import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { openRowMenu, pickRowMenuItem } from "../../../components/chrome/rowMenuStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { FoundRequestsPage } from "../index";

// WHAT EVERY FOUND STOCK STORY FILE SHARES — the page's stories are split by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen): `../index.stories.tsx` holds Default and Mobile, this folder one file
// per part. Each file keeps its own `title` literal — Storybook reads it statically — and spreads the rest from here.
//
// The approval list of an-adjust-found-waits-for-the-owner-or-admin; foundRequestStub.ts plays the server's rules
// (inventory_v1/found_request_*.go). Gudang Pusat (11), read by Ani Rahayu, its Admin (foundRequestFixtures.ts):
//
//   #302  Minyak ×1 on B-02-1      reported by ANI — she may not approve it (nobody-finalizes-their-own-count), and may
//                                  withdraw it (the-reporter-may-withdraw-their-found)
//   #301  Beras ×4 on B-02-1       claims loss #91 (2 @ 62.000) then #95 (1 @ 65.000), mints 1 @ 65.000
//   #303  Gula Pasir ×2 on A-01-2  stock count #15 holds it there — not yet
//   history: #290 approved (transaction #4810), #288 withdrawn by Ani, #286 settled by count #12, #285 rejected
//   #304  Default, Mobile and where a story adds it (withFoundFromLostOrder): the parcel of the lost order #106

export const Routed = routedPage(
  [
    {
      path: "/inventories/found-stock",
      element: (
        <>
          <FoundRequestsPage />
          <LocationProbe hidden />
        </>
      ),
    },
  ],
  "/inventories/found-stock",
);

/** Everything in a file's meta but its title. */
export const FOUND_META = {
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
};

/** A phone — the narrowest one, 320 wide. */
export const PHONE = { viewport: { value: "mobile1" } };

type Canvas = ReturnType<typeof within>;

/** The page, its founds read. */
export async function loaded(canvasElement: HTMLElement, id = "301"): Promise<Canvas> {
  await drawn(canvasElement, `found-request-${id}`);
  return within(canvasElement);
}

/** One found, as the list draws it — a table row, or a phone's card. */
export const row = (canvas: Canvas, id: string) => within(canvas.getByTestId(`found-request-${id}`));

/** The founds on screen, top to bottom. */
export const rowIds = (canvas: Canvas) =>
  within(canvas.getByTestId("found-requests-list"))
    .getAllByTestId(/^found-request-\d+$/)
    .map((el) => el.dataset.testid?.replace("found-request-", ""));

/** A tab, pressed — after any dialog has left the page to be clicked, and until `id` is on it. */
export async function openTab(canvasElement: HTMLElement, tab: "waiting" | "approved" | "rejected" | "all", id: string): Promise<void> {
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  await userEvent.click(within(canvasElement).getByTestId(`found-requests-tab-${tab}`));
  await drawn(canvasElement, `found-request-${id}`);
}

/** Its Rincian, opened by a click on the row — a dialog on a desktop, a drawer on a phone. */
export async function openDetail(canvas: Canvas, id: string): Promise<Canvas> {
  await userEvent.click(canvas.getByTestId(`found-request-${id}`));
  const detail = await screen.findByTestId("found-detail");
  await waitFor(() => expect(detail).toBeVisible());
  return within(detail);
}

/** An item of a row's ⋯. */
export async function pickFromRowMenu(canvas: Canvas, id: string, itemTestId: string): Promise<void> {
  const { menu } = await openRowMenu(canvas.getByTestId(`found-request-${id}`), `found-request-row-menu-${id}`);
  await pickRowMenuItem(menu, itemTestId);
}

/** The confirm a decision opens. */
export async function confirmOpen(): Promise<HTMLElement> {
  const dialog = await screen.findByRole("alertdialog", {}, { timeout: 3000 });
  await waitFor(() => expect(dialog).toBeVisible());
  return dialog;
}

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
export const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};
