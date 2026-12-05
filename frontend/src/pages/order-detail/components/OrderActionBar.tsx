import { Button, Flex, Icon, IconButton, Menu, Portal } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MoreHorizontal } from "lucide-react";

import { useOrderActions } from "../../../features/orders/useOrderActions";
import type { RowAction } from "../../../features/orders/rowActions";
import type { OrderStageId } from "../../../features/orders/stages";
import { CompactActions } from "../../../components/chrome/CompactActions";
import { useClosingMenuLetsGoOfTheFocus } from "../../../components/chrome/RowMenu";

// THE ORDER'S ACTIONS AS BUTTONS — and `⋯` only when there are too many (owner: *"action lebih baik
// langsung muncul, tapi baru kasih opsi ... kalau kebanyakan"*).
//
// The list folds every action behind a kebab because it is a ROW, and twenty rows of buttons is a wall.
// A detail page is about ONE order and has the room — and hiding the only thing somebody came to do
// behind a click costs that click every time.
//
// ⚠ THE RUNNER IS SHARED (`useOrderActions`), so a button here and an item in the list's kebab confirm,
// toast and mutate identically. Only the drawing differs.
//
// ⚠ THE SPLIT, and why each rule:
//
//   ≤ LIMIT actions        → all inline — the common case; every stage but one has one or two
//   > LIMIT                → LIMIT − 1 inline + `⋯` with the rest, so the menu never holds ONE item
//                            (a menu for a single action is a click for nothing)
//   destructive overflow   → Batalkan, Retur, Jadikan Lost fold into `⋯` before a forward action
//   first                    does; the button in reach is the one that moves the order ON
//
// Only one stage reaches the limit today — `processed` at PACKED, read by the warehouse (four) — so the
// collapse is real but rare, which is the point.

/**
 * How many buttons fit before the rest fold — on a desktop.
 *
 * ⚠ A PHONE DRAWS ICONS, NOT LABELLED BUTTONS (owner: *"heading yang sticky top terlalu ramai"*, then *"munculkan
 * icon saja sesuai actionnya dan jika lebih dari dua di situ pakai elipsis"*). One labelled button beside the title
 * was enough to wrap the sticky block onto a second row. So on a phone one or two actions are their icons, and three
 * or more are all behind `⋯` — `CompactActions` (a-phone-header-action-is-an-icon). It used to put every action
 * behind `⋯`, even a single one.
 */
const LIMIT = 3;

/** Which actions stay as buttons and which fold into `⋯`. Pure, so the rule reads in one place. */
export function splitActions(
  actions: RowAction[],
  limit: number,
): { inline: RowAction[]; overflow: RowAction[] } {
  // Forward actions first, destructive ones last, keeping each group's own order from the table — in
  // the row of buttons as well as in the fold, so a red "Batalkan" is never the first thing in reach.
  const ranked = [
    ...actions.filter((a) => !a.destructive),
    ...actions.filter((a) => a.destructive),
  ];

  if (limit === 0) {
    return { inline: [], overflow: ranked };
  }

  if (ranked.length <= limit) {
    return { inline: ranked, overflow: [] };
  }

  // ⚠ ONE FEWER THAN THE LIMIT, so `⋯` always holds at least two. With four actions and a limit of
  // three, "three buttons + a menu of one" is a menu nobody needed.
  const keep = Math.max(1, limit - 1);

  return { inline: ranked.slice(0, keep), overflow: ranked.slice(keep) };
}

export function OrderActionBar({
  teamId,
  orderId,
  stage,
  warehouseId,
  orderRef,
  compact = false,
}: {
  teamId: bigint | undefined;
  orderId: bigint;
  stage: OrderStageId | undefined;
  warehouseId: bigint;
  /** The marketplace's Order ID, which a move's confirm names the order by. */
  orderRef?: string;
  /** A phone: icons, and past two every action in `⋯`. */
  compact?: boolean;
}) {
  const { t } = useTranslation();

  const { actions, press, dialog } = useOrderActions({
    teamId,
    orderId,
    stage,
    warehouseId,
    orderRef,
  });

  // An end state offers nothing, and nothing is drawn — not an empty bar, not a disabled button.
  // Closing, the ⋯ menu lets go of the focus — a dialog an item opens gives it back to the ⋯ (#246).
  const letGo = useClosingMenuLetsGoOfTheFocus();

  if (actions.length === 0) {
    return dialog;
  }

  if (compact) {
    // Forward actions first, destructive ones last — the same ranking the buttons use.
    const { inline: ranked } = splitActions(actions, actions.length);

    return (
      <>
        <Flex justify="flex-end" data-testid="order-action-bar">
          <CompactActions
            menuLabel={t("orders.actions")}
            menuTestId="order-action-more"
            actions={ranked.map((action) => ({
              id: action.id,
              label: t(`orders.rowAction.${action.id}`),
              icon: action.icon,
              danger: action.destructive,
              testId: `order-action-${action.id}`,
              onClick: () => press(action),
            }))}
          />
        </Flex>
        {dialog}
      </>
    );
  }

  const { inline, overflow } = splitActions(actions, LIMIT);

  return (
    <>
      <Flex gap="2" align="center" wrap="wrap" justify="flex-end" data-testid="order-action-bar">
        {inline.map((action) => (
          <Button
            key={action.id}
            variant="outline"
            // A status is a ROLE, never a hue — `error` for the destructive ones.
            colorPalette={action.destructive ? "error" : "gray"}
            data-testid={`order-action-${action.id}`}
            onClick={() => press(action)}
          >
            <Icon as={action.icon} boxSize="4" />
            {t(`orders.rowAction.${action.id}`)}
          </Button>
        ))}

        {overflow.length > 0 && (
          <Menu.Root onOpenChange={letGo.onOpenChange}>
            <Menu.Trigger asChild>
              <IconButton
                variant="outline"
                aria-label={t("orders.actions")}
                data-testid="order-action-more"
              >
                <Icon as={MoreHorizontal} boxSize="4" />
              </IconButton>
            </Menu.Trigger>

            <Portal>
              <Menu.Positioner>
                <Menu.Content ref={letGo.contentRef}>
                  {overflow.map((action) => (
                    <Menu.Item
                      key={action.id}
                      value={action.id}
                      color={action.destructive ? "fg.error" : undefined}
                      data-testid={`order-action-${action.id}`}
                      onClick={() => press(action)}
                    >
                      <Icon as={action.icon} boxSize="4" />
                      {t(`orders.rowAction.${action.id}`)}
                    </Menu.Item>
                  ))}
                </Menu.Content>
              </Menu.Positioner>
            </Portal>
          </Menu.Root>
        )}
      </Flex>

      {dialog}
    </>
  );
}
