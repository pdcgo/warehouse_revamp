import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Box, Flex, Stack, Table, Text } from "@chakra-ui/react";
import { ArrowRight, Ban, Copy, Tag, Wallet } from "lucide-react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import type { RowMenuItem } from "./RowMenu";
import { RowMenu, RowMenuButton, RowMenuDots, description } from "./RowMenu";
import { ConfirmDialog } from "../feedback/ConfirmDialog";
import { dialogGivesTheFocusBack, layerTakesTheFocus, menuHearsOutside, rightClickOpensNothing } from "./rowMenuStory";

// A ROW'S NOT-CRUCIAL ACTIONS — a ⋯ at a desktop row's right end opening a dropdown under it, and a ⋯ + a bottom sheet on a
// phone's block (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click: a right-click opens nothing of
// ours). The demo's parcels: 801 offers Ubah Tag alone, 802 the whole set (Batalkan handed FIRST, to show the menu puts it
// last) and a disabled item, 803 nothing, 804 a greyed Batalkan that says why, muted, after its label (`hint` — as Akun
// Keuangan's *Arsipkan* · *hanya saat nol*), 805 two groups: what changes its status after what does not (`startsGroup`), a
// risky one among them (`keepsGroup`). `onOpen` is the row's own click (opening the record); `onPick` records which item fired.

interface DemoArgs {
  onOpen: (id: string) => void;
  onPick: (testId: string) => void;
  onMenu: (id: string, open: boolean) => void;
}

type Template = Omit<RowMenuItem, "testId" | "onSelect">;

const tag: Template = { id: "tag", label: "Ubah Tag", icon: Tag };
const cost: Template = { id: "cost", label: "Ubah Ongkir", icon: Wallet };
const copy: Template = { id: "copy", label: "Salin Resi", icon: Copy, disabled: true };
const cancel: Template = { id: "cancel", label: "Batalkan", icon: Ban, danger: true };
const cancelTooLate: Template = { ...cancel, disabled: true, hint: "sudah diserahkan ke kurir" };
const forward: Template = { id: "forward", label: "Maju ke Dikemas", icon: ArrowRight, startsGroup: true };
const back: Template = { id: "back", label: "Mundur ke Perlu Konfirmasi", icon: Ban, danger: true, keepsGroup: true };

const ROWS: { id: string; who: string; items: Template[] }[] = [
  { id: "801", who: "Bu Rina Kusuma", items: [tag] },
  { id: "802", who: "Pak Hendra — Komunitas Baking", items: [cancel, tag, cost, copy] },
  { id: "803", who: "CV Cahaya Abadi", items: [] },
  { id: "804", who: "Bu Sari — Toko Kue Sari", items: [tag, cancelTooLate] },
  { id: "805", who: "Pak Agus", items: [tag, forward, back] },
];

const itemsOf = (row: (typeof ROWS)[number], onPick: (testId: string) => void): RowMenuItem[] =>
  row.items.map((item) => ({ ...item, testId: `${item.id}-${row.id}`, onSelect: () => onPick(`${item.id}-${row.id}`) }));

function DemoTable({ onOpen, onPick, onMenu }: DemoArgs) {
  return (
    <Box w="40rem">
      {/* The colour a risky item must carry, read off the token. */}
      <Text data-testid="error-probe" color="fg.error" srOnly>
        probe
      </Text>
      {/* The colour a hint must carry. */}
      <Text data-testid="muted-probe" color="fg.muted" srOnly>
        probe
      </Text>
      {/* Somewhere outside every row — a click here opens nothing. */}
      <Text data-testid="outside" fontSize="sm" color="fg.muted" pb="2">
        Kirim Paket
      </Text>
      <Table.Root size="sm">
        <Table.Body>
          {ROWS.map((row) => (
            <RowMenu
              key={row.id}
              title={`Paket #${row.id}`}
              items={itemsOf(row, onPick)}
              testId={`row-menu-${row.id}`}
              onOpenChange={(open) => onMenu(row.id, open)}
            >
              <Table.Row data-testid={`row-${row.id}`} cursor="pointer" onClick={() => onOpen(row.id)}>
                <Table.Cell>#{row.id}</Table.Cell>
                <Table.Cell data-testid={`who-${row.id}`}>{row.who}</Table.Cell>
                <Table.Cell textAlign="end">
                  <RowMenuDots label="Aksi paket" testId={`row-dots-${row.id}`} />
                </Table.Cell>
              </Table.Row>
            </RowMenu>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  );
}

function DemoBlocks({ onOpen, onPick }: DemoArgs) {
  return (
    <Stack gap="3" w="22rem">
      {ROWS.map((row) => (
        <Stack key={row.id} data-testid={`block-${row.id}`} borderWidth="1px" borderRadius="md" p="4" gap="2" onClick={() => onOpen(row.id)}>
          <Flex align="center" gap="2">
            <Text fontWeight="bold">#{row.id}</Text>
            <Box flex="1" />
            <RowMenuButton
              title={`Paket #${row.id}`}
              items={itemsOf(row, onPick)}
              label="Aksi paket"
              testId={`row-dots-${row.id}`}
              menuTestId={`row-menu-${row.id}`}
            />
          </Flex>
          <Text fontSize="sm">{row.who}</Text>
        </Stack>
      ))}
    </Stack>
  );
}

const meta = {
  title: "Components/Chrome/RowMenu",
  component: DemoTable,
  parameters: { docs: { description: { component: description } } },
  args: { onOpen: fn(), onPick: fn(), onMenu: fn() },
} satisfies Meta<typeof DemoTable>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openFromDots(id: string) {
  await userEvent.click(screen.getByTestId(`row-dots-${id}`));
  const menu = await screen.findByTestId(`row-menu-${id}`, {}, { timeout: 3000 });
  await waitFor(() => expect(menu).toBeVisible(), { timeout: 5000 });
  // The menu takes the focus a beat after it shows — a key pressed before that goes to the page. zag moves it in a frame:
  // that frame first, then the clock (`layerTakesTheFocus`, #428 · #437).
  await layerTakesTheFocus(menu);
  return menu;
}

const itemOrder = (menu: HTMLElement) => [...menu.querySelectorAll("[data-testid]")].map((el) => el.getAttribute("data-testid"));

/**
 * THE ⋯ OPENS THE MENU UNDER ITSELF — a dropdown whose top-right sits at the ⋯'s bottom-right; its first line names the
 * row (*Paket #802*), each item carries its icon; the row itself does not open.
 */
export const TheDotsOpenTheMenuUnderThem: Story = {
  name: "The ⋯ — opens under itself, the row named, icons",
  play: async ({ canvasElement, args }) => {
    const dots = within(canvasElement).getByTestId("row-dots-802");
    await expect(dots).toHaveAccessibleName("Aksi paket");
    const menu = await openFromDots("802");
    await expect(within(menu).getByTestId("row-menu-802-title")).toHaveTextContent("Paket #802");
    await waitFor(() => {
      const box = menu.getBoundingClientRect();
      const anchor = dots.getBoundingClientRect();
      expect(Math.abs(box.right - anchor.right)).toBeLessThanOrEqual(8);
      expect(box.top).toBeGreaterThanOrEqual(anchor.bottom - 1);
      expect(box.top - anchor.bottom).toBeLessThanOrEqual(12);
    });
    for (const item of within(menu).getAllByRole("menuitem")) {
      await expect(item.querySelector("svg")).not.toBeNull();
    }
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

/** THE LIST IS TOLD as the menu opens and as it closes (`onOpenChange`) — for one that marks the row last acted on. */
export const TheListIsToldItOpened: Story = {
  name: "Opens and closes — the list is told",
  play: async ({ args }) => {
    const menu = await openFromDots("801");
    await expect(args.onMenu).toHaveBeenLastCalledWith("801", true);
    await userEvent.click(within(menu).getByTestId("tag-801"));
    await waitFor(() => expect(args.onMenu).toHaveBeenLastCalledWith("801", false));
    await expect(args.onMenu).toHaveBeenCalledTimes(2);
  },
};

/** TWO GROUPS — a rule over the item that starts the second; the risky one that is part of it stays in it, red, with no rule of its own. */
export const AnItemMayStartAGroup: Story = {
  name: "Two groups — a rule between them",
  play: async ({ canvasElement }) => {
    const menu = await openFromDots("805");
    await expect(itemOrder(menu)).toEqual(["row-menu-805-title", "tag-805", "row-menu-805-group-rule", "forward-805", "back-805"]);
    const red = getComputedStyle(within(canvasElement).getByTestId("error-probe")).color;
    await expect(getComputedStyle(within(menu).getByTestId("back-805")).color).toBe(red);
    await expect(getComputedStyle(within(menu).getByTestId("forward-805")).color).not.toBe(red);
  },
};

/** ON A PHONE THE SAME — the sheet's rule between the two groups. */
export const PhoneAnItemMayStartAGroup: Story = {
  name: "Phone — two groups",
  render: (args) => <DemoBlocks {...args} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("row-dots-805"));
    const sheet = await screen.findByTestId("row-menu-805", {}, { timeout: 3000 });
    await waitFor(() => expect(sheet).toBeVisible(), { timeout: 5000 });
    await expect(itemOrder(sheet)).toEqual(["row-menu-805-title", "tag-805", "row-menu-805-group-rule", "forward-805", "back-805"]);
  },
};

/** A RIGHT-CLICK OPENS NOTHING OF OURS — the browser's own menu: the event is not taken, no menu, no record. */
export const ARightClickOpensNothing: Story = {
  name: "Right-click — nothing of ours",
  play: async ({ canvasElement, args }) => {
    const row = within(canvasElement).getByTestId("row-802");
    await rightClickOpensNothing(row, "row-menu-802");
    await expect(row).not.toHaveAttribute("tabindex");
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

/** AN ITEM FIRES ONCE — and the menu closes; neither the ⋯ nor the item opened the row; the row's own click still does. */
export const AnItemFiresOnce: Story = {
  name: "An item — fires once, the row stays shut",
  play: async ({ canvasElement, args }) => {
    const menu = await openFromDots("802");
    await userEvent.click(within(menu).getByTestId("cost-802"));
    await expect(args.onPick).toHaveBeenCalledTimes(1);
    await expect(args.onPick).toHaveBeenCalledWith("cost-802");
    await waitFor(() => expect(screen.queryByTestId("row-menu-802")).toBeNull());
    await expect(args.onOpen).not.toHaveBeenCalled();

    await userEvent.click(within(canvasElement).getByTestId("who-802"));
    await expect(args.onOpen).toHaveBeenCalledWith("802");
  },
};

/** ESCAPE CLOSES IT and gives the focus back to the ⋯; a click outside closes it too — and opens no row. */
export const EscapeOrAClickOutsideCloses: Story = {
  name: "Esc or a click outside — closes",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await openFromDots("802");
    // Only once the menu listens — a press or click in the frames before is not heard (menuHearsOutside).
    await menuHearsOutside();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("row-menu-802")).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(document.activeElement).toBe(canvas.getByTestId("row-dots-802")));

    await openFromDots("801");
    await menuHearsOutside();
    await userEvent.click(canvas.getByTestId("outside"));
    await waitFor(() => expect(screen.queryByTestId("row-menu-801")).toBeNull(), { timeout: 5000 });
    await expect(args.onPick).not.toHaveBeenCalled();
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

/** A ROW WITH NO ITEM DRAWS NO ⋯ — and its right-click is the browser's too. */
export const ARowWithNoItemHasNoDots: Story = {
  name: "No item — no ⋯",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("row-dots-803")).toBeNull();
    await rightClickOpensNothing(canvas.getByTestId("row-803"), "row-menu-803");
  },
};

/** BATALKAN IS LAST AND RED, after a rule — though it was handed first; the plain items keep their order. */
export const TheRiskyItemIsLastAndRed: Story = {
  name: "Batalkan — last, red, after a rule",
  play: async ({ canvasElement }) => {
    const menu = await openFromDots("802");
    await expect(itemOrder(menu)).toEqual(["row-menu-802-title", "tag-802", "cost-802", "copy-802", "row-menu-802-rule", "cancel-802"]);
    const red = getComputedStyle(within(canvasElement).getByTestId("error-probe")).color;
    await expect(getComputedStyle(within(menu).getByTestId("cancel-802")).color).toBe(red);
    await expect(getComputedStyle(within(menu).getByTestId("cost-802")).color).not.toBe(red);
  },
};

/** A DISABLED ITEM DOES NOTHING — drawn, greyed; a click on it fires no act and leaves the row shut. */
export const ADisabledItemDoesNothing: Story = {
  name: "A disabled item — does nothing",
  play: async ({ args }) => {
    const menu = await openFromDots("802");
    const item = within(menu).getByTestId("copy-802");
    await expect(item).toHaveAttribute("data-disabled");
    await userEvent.click(item, { pointerEventsCheck: 0 });
    await new Promise((r) => setTimeout(r, 200));
    await expect(args.onPick).not.toHaveBeenCalled();
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

/**
 * ON A PHONE — the block's ⋯ opens the same items as a bottom sheet, named by its title, Batalkan last and red after a
 * rule; an item fires once and closes the sheet; neither the ⋯ nor the item opened the block. A block with no item
 * draws no ⋯.
 */
export const PhoneDotsOpenASheet: Story = {
  name: "Phone — ⋯ opens the same items as a sheet",
  render: (args) => <DemoBlocks {...args} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("row-dots-803")).toBeNull();
    await expect(canvas.getByTestId("row-dots-802")).toHaveAccessibleName("Aksi paket");

    await userEvent.click(canvas.getByTestId("row-dots-802"));
    const sheet = await screen.findByTestId("row-menu-802", {}, { timeout: 3000 });
    await waitFor(() => expect(sheet).toBeVisible(), { timeout: 5000 });
    // From the bottom of the screen (the-phone-opens-its-panels-from-the-bottom).
    await waitFor(() => expect(Math.abs(sheet.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThanOrEqual(2));
    await expect(within(sheet).getByTestId("row-menu-802-title")).toHaveTextContent("Paket #802");
    await expect(itemOrder(sheet)).toEqual(["row-menu-802-title", "tag-802", "cost-802", "copy-802", "row-menu-802-rule", "cancel-802"]);
    await expect(args.onOpen).not.toHaveBeenCalled();

    await userEvent.click(within(sheet).getByTestId("copy-802"), { pointerEventsCheck: 0 });
    await expect(args.onPick).not.toHaveBeenCalled();

    await userEvent.click(within(sheet).getByTestId("cancel-802"));
    await expect(args.onPick).toHaveBeenCalledTimes(1);
    await expect(args.onPick).toHaveBeenCalledWith("cancel-802");
    await waitFor(() => expect(screen.queryByTestId("row-menu-802")).toBeNull());
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

/**
 * The hint, read in an open menu or sheet: on the label's line, after it, at the item's end (acceptance
 * financial_account/account.md #27 — *"only at zero" beside it*), smaller and muted.
 */
async function expectTheHintAfterItsLabel(item: HTMLElement, hintTestId: string) {
  const hint = within(item).getByTestId(hintTestId);
  await expect(hint).toHaveTextContent("sudah diserahkan ke kurir");
  const label = within(item).getByText("Batalkan");
  const lb = label.getBoundingClientRect();
  const hb = hint.getBoundingClientRect();
  await expect(hb.left).toBeGreaterThanOrEqual(lb.right - 1);
  await expect(Math.abs(hb.top + hb.height / 2 - (lb.top + lb.height / 2))).toBeLessThan(lb.height / 2);
  await expect(Math.abs(hb.right - (item.getBoundingClientRect().right - parseFloat(getComputedStyle(item).paddingRight)))).toBeLessThanOrEqual(1);
  await expect(parseFloat(getComputedStyle(hint).fontSize)).toBeLessThan(parseFloat(getComputedStyle(label).fontSize));
  await expect(getComputedStyle(hint).color).toBe(getComputedStyle(screen.getByTestId("muted-probe")).color);
}

/**
 * A GREYED ITEM SAYS WHY — small and muted, after its label on the same line (`hint`, test id `<item>-hint`); still last
 * and red after the rule, and a click on it (its label or its hint) fires nothing and opens no row. An item with no hint draws
 * no line.
 */
export const AGreyedItemSaysWhy: Story = {
  name: "A greyed item — its hint after the label",
  play: async ({ args }) => {
    const menu = await openFromDots("804");
    await expect(itemOrder(menu)).toEqual(["row-menu-804-title", "tag-804", "row-menu-804-rule", "cancel-804", "cancel-804-hint"]);
    const item = within(menu).getByTestId("cancel-804");
    await expect(item).toHaveAttribute("data-disabled");
    await expectTheHintAfterItsLabel(item, "cancel-804-hint");
    await expect(within(menu).queryByTestId("tag-804-hint")).toBeNull();

    await userEvent.click(within(menu).getByTestId("cancel-804-hint"), { pointerEventsCheck: 0 });
    await userEvent.click(item, { pointerEventsCheck: 0 });
    await new Promise((r) => setTimeout(r, 200));
    await expect(args.onPick).not.toHaveBeenCalled();
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

/** ON A PHONE THE SAME — the sheet's greyed item carries its hint after its label, a thumb's height or more, and does nothing. */
export const PhoneAGreyedItemSaysWhy: Story = {
  name: "Phone — a greyed item's hint",
  render: (args) => (
    <>
      <Text data-testid="muted-probe" color="fg.muted" srOnly>
        probe
      </Text>
      <DemoBlocks {...args} />
    </>
  ),
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByTestId("row-dots-804"));
    const sheet = await screen.findByTestId("row-menu-804", {}, { timeout: 3000 });
    await waitFor(() => expect(sheet).toBeVisible(), { timeout: 5000 });
    await expect(itemOrder(sheet)).toEqual(["row-menu-804-title", "tag-804", "row-menu-804-rule", "cancel-804", "cancel-804-hint"]);
    const item = within(sheet).getByTestId("cancel-804");
    await expect(item).toBeDisabled();
    await expectTheHintAfterItsLabel(item, "cancel-804-hint");
    await expect(item.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(within(sheet).queryByTestId("tag-804-hint")).toBeNull();

    await userEvent.click(item, { pointerEventsCheck: 0 });
    await new Promise((r) => setTimeout(r, 200));
    await expect(args.onPick).not.toHaveBeenCalled();
    await expect(args.onOpen).not.toHaveBeenCalled();
    await expect(screen.getByTestId("row-menu-804")).toBeInTheDocument();
  },
};

/**
 * The demo table with *Ubah Ongkir* opening a ConfirmDialog mounted BESIDE the rows, as a list mounts an item's dialog
 * (#240).
 */
function DialogDemo() {
  const [open, setOpen] = useState(false);
  const onPick = (testId: string) => {
    if (testId === "cost-802") setOpen(true);
  };
  const noop = () => undefined;

  return (
    <>
      <DemoTable onOpen={noop} onPick={onPick} onMenu={noop} />
      <ConfirmDialog open={open} onOpenChange={setOpen} destructive={false} title="Ubah Ongkir · #802" onConfirm={async () => undefined} />
    </>
  );
}

/**
 * A DIALOG AN ITEM OPENS GIVES THE FOCUS BACK TO THE ⋯ — every time (#240). 802's ⋯ → *Ubah Ongkir* (a ConfirmDialog
 * mounted beside the rows), then Esc, three times over with the pointer left where the item was: each time the focus is
 * back on 802's ⋯, never on the page. (The closing menu's queued refocus could take the focus back into the menu as
 * the dialog opened; the dialog then returned it to the menu, gone by then. RowMenu's closing menu now lets go of it.)
 */
export const ADialogGivesTheFocusBack: Story = {
  name: "A dialog an item opens — the focus back on the ⋯, again and again",
  render: () => <DialogDemo />,
  play: async ({ canvasElement }) => {
    await dialogGivesTheFocusBack(within(canvasElement).getByTestId("row-802"), "row-menu-802", "cost-802");
  },
};

/** The demo blocks (a phone's) with *Ubah Ongkir* opening a ConfirmDialog mounted beside them (#245). */
function PhoneDialogDemo() {
  const [open, setOpen] = useState(false);
  const onPick = (testId: string) => {
    if (testId === "cost-802") setOpen(true);
  };
  const noop = () => undefined;

  return (
    <>
      <DemoBlocks onOpen={noop} onPick={onPick} onMenu={noop} />
      <ConfirmDialog open={open} onOpenChange={setOpen} destructive={false} title="Ubah Ongkir · #802" onConfirm={async () => undefined} />
    </>
  );
}

/**
 * ON A PHONE TOO (#245) — 802's ⋯ → its sheet → *Ubah Ongkir* (a ConfirmDialog mounted beside the blocks), then Esc,
 * three times over: each time the focus is back on 802's ⋯, never on the page. (The dialog recorded the sheet's item,
 * still focused while the sheet's trap was yet to hand the focus back; the sheet now hands it to the ⋯ as it closes.)
 */
export const PhoneADialogGivesTheFocusBack: Story = {
  name: "Phone — a dialog an item opens, the focus back on the ⋯",
  render: () => <PhoneDialogDemo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("block-802"), "row-menu-802", "cost-802", {
      sheetDots: canvas.getByTestId("row-dots-802"),
    });
  },
};

