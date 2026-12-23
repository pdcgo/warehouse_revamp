import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Table, Text } from "@chakra-ui/react";
import { expect, fn, screen, waitFor, within } from "storybook/test";
import { Tag } from "lucide-react";

import { userEvent } from "../../lib/userEventStory";
import { RowMenu, RowMenuDots } from "./RowMenu";
import { RowTagsPopup, description } from "./RowTagsPopup";

// THE SHARED ROW-TAG SHELL on its own (backlog #233, ubah-tag-is-in-every-tagged-lists-row-menu): one table row whose ⋯
// offers *Ubah Tag*, opening the shell around a stand-in box. The lists' own stories pin it with their real boxes —
// custom shipments (Pages/Inventory/CustomShipment/List/TagEdit), Pesanan (Pages/Order/SellerOrderListPage/TagEdit) and
// the warehouse's order list (Pages/Warehouse Order/List/TagEdit).

function DemoRow({ phone, onOpen }: { phone: boolean; onOpen: () => void }) {
  const [open, setOpen] = useState(false);

  return (
    <Box w="40rem">
      <Table.Root size="sm">
        <Table.Body>
          <RowMenu title="Paket #802" items={[{ id: "tags", label: "Ubah Tag", icon: Tag, testId: "demo-tags", onSelect: () => setOpen(true) }]} testId="demo-menu">
            <Table.Row data-testid="demo-row" cursor="pointer" onClick={onOpen}>
              <Table.Cell>Pak Hendra — Komunitas Baking</Table.Cell>
              <Table.Cell textAlign="end">
                <RowMenuDots label="Aksi paket" testId="demo-dots" />
                <RowTagsPopup
                  open={open}
                  onOpenChange={setOpen}
                  title="Tag · #802"
                  phone={phone}
                  testIds={{ popup: "demo-popup", close: "demo-close", done: "demo-done" }}
                >
                  <Text data-testid="demo-box">
                    the domain's Tag box
                  </Text>
                  <input aria-label="add" data-testid="demo-input" />
                </RowTagsPopup>
              </Table.Cell>
            </Table.Row>
          </RowMenu>
        </Table.Body>
      </Table.Root>
    </Box>
  );
}

const meta = {
  title: "Components/Chrome/RowTagsPopup",
  component: DemoRow,
  parameters: { docs: { description: { component: description } } },
  args: { phone: false, onOpen: fn() },
} satisfies Meta<typeof DemoRow>;

export default meta;
type Story = StoryObj<typeof meta>;

async function open(canvasElement: HTMLElement): Promise<HTMLElement> {
  await userEvent.click(within(canvasElement).getByTestId("demo-dots"));
  const item = await screen.findByTestId("demo-tags", {}, { timeout: 3000 });
  await waitFor(() => expect(item).toBeVisible(), { timeout: 5000 });
  await userEvent.click(item);
  const popup = await screen.findByTestId("demo-popup", {}, { timeout: 3000 });
  await waitFor(() => expect(popup).toBeVisible(), { timeout: 5000 });
  return popup;
}

/**
 * A DESKTOP ROW — a modal dialog titled by the row, the box inside, its focus in the box's first input; a click in it never
 * reaches the row; *Selesai* closes it and the focus is back on the row's ⋯.
 */
export const DesktopDialog: Story = {
  name: "Desktop — a dialog; nothing reaches the row; the focus back on ⋯",
  play: async ({ canvasElement, args }) => {
    const popup = await open(canvasElement);
    await expect(popup).toHaveAttribute("role", "dialog");
    await expect(popup).toHaveAttribute("aria-modal", "true");
    await expect(within(popup).getByText("Tag · #802")).toBeVisible();
    await waitFor(() => expect(document.activeElement).toBe(within(popup).getByTestId("demo-input")));
    await userEvent.click(within(popup).getByTestId("demo-box"));
    await expect(args.onOpen).not.toHaveBeenCalled();

    await userEvent.click(within(popup).getByTestId("demo-done"));
    await waitFor(() => expect(screen.queryByTestId("demo-popup")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(within(canvasElement).getByTestId("demo-dots")), { timeout: 3000 });
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

/** A PHONE — the same as a bottom sheet across the screen's foot, × and *Selesai*; a tap in it never reaches the row. */
export const PhoneSheet: Story = {
  name: "Phone — a bottom sheet",
  args: { phone: true },
  play: async ({ canvasElement, args }) => {
    const popup = await open(canvasElement);
    await expect(within(popup).getByText("Tag · #802")).toBeVisible();
    await expect(Math.abs(popup.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThanOrEqual(1);
    await userEvent.click(within(popup).getByTestId("demo-box"));
    await userEvent.click(within(popup).getByTestId("demo-close"));
    await waitFor(() => expect(screen.queryByTestId("demo-popup")).toBeNull());
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};
