import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, Field, HStack, Spinner, Stack, Text } from "@chakra-ui/react";

import { rpcError } from "../../api/clients";
import { MarketplaceBadge, marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { toaster } from "../../components/feedback/Toaster";
import { ShopSelect } from "../../components/pickers/ShopSelect";
import { useShopOptions } from "../shops/queries";
import { useUpdateOrderShop } from "./queries";

// UBAH TOKO'S ONE EDITOR (an-orders-shop-is-fixed-from-the-list-row: "one editor") — the pick-and-confirm the order
// page's dialog (ChangeShopDialog) and the Pesanan row's popover (pages/orders/components/OrderRowShopFix) both draw: the
// shop now with its marketplace, the new shop, *Lanjut*, the confirm sentence naming both, *Ubah Toko*; *Kembali* back to
// the pick; the server's refusal on the pick step; the toast. One write path — `useUpdateOrderShop`, whose invalidation
// of the orders domain re-reads the order page and the list alike.
//
// THE PICKER OFFERS ONLY WHAT THE SERVER TAKES: the team's shops of the order's own marketplace
// (a-shops-marketplace-and-team-are-fixed) that this person may write (a-write-needs-a-grant-or-a-manager), closed ones
// after the open — a closed shop refuses only new selling (a-closed-shop-refuses-only-new-selling), and its statements
// still import. The shop the order is in now picks nothing new, so Next stays off on it.
//
// TWO STEPS — pick, then confirm: the move is not walked back by a second click, it is a second fix, and the shop
// reports count each one on its day. The confirm names both shops in the person's words.
//
// ⚠ MOUNTED, IT READS the team's shops (and its picker the writable ones) — mount it only while its dialog or popover is
// open, so a list of rows makes no request until a ✎ is pressed.

export type ChangeShopEditor = ReturnType<typeof useChangeShopEditor>;

export function useChangeShopEditor({
  open,
  teamId,
  orderId,
  currentShopId,
  onSaved,
}: {
  /** Whether its dialog or popover is open — every opening starts at an empty pick. */
  open: boolean;
  /** The selling team — the order's own. */
  teamId: bigint;
  orderId: bigint;
  /** The shop the order is in now; undefined while the order is still being read. */
  currentShopId: bigint | undefined;
  /** After the fix went through (the toast is the editor's). */
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  // Every shop of the team, the closed ones too — the order's shop may have been closed since.
  const shops = useShopOptions({ teamId });
  const update = useUpdateOrderShop();

  const [shopId, setShopId] = useState(0n);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentShop = currentShopId === undefined ? undefined : shops.data?.find((shop) => shop.id === currentShopId);
  const picked = shops.data?.find((shop) => shop.id === shopId);
  const busy = update.isPending;

  // Reset every time it opens, so a cancelled fix never leaks into the next one.
  useEffect(() => {
    if (!open) return;

    setShopId(0n);
    setConfirming(false);
    setError(null);
  }, [open]);

  const changed = shopId !== 0n && currentShopId !== undefined && shopId !== currentShopId;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!confirming) {
      setConfirming(true);
      return;
    }

    try {
      await update.mutateAsync({ teamId, orderId, shopId });
      toaster.create({ type: "success", title: t("orders.changeShop.saved") });
      onSaved();
    } catch (err) {
      // A refusal goes back to the pick, its message under it.
      setConfirming(false);
      setError(rpcError(err));
    }
  }

  return { teamId, orderId, currentShop, picked, shopId, setShopId, confirming, setConfirming, error, busy, changed, submit };
}

/**
 * The editor's fields: the shop now, then the picker — or, once *Lanjut* is pressed, the confirm sentence — and the
 * error line. `compact` (the row's popover) drops the intro paragraph for one helper line under the picker.
 */
export function ChangeShopFields({ editor, compact = false }: { editor: ChangeShopEditor; compact?: boolean }) {
  const { t } = useTranslation();
  const { currentShop, picked, confirming, error, busy } = editor;

  if (!currentShop) {
    return <Spinner size="sm" />;
  }

  return (
    <Stack gap="field">
      {!compact && (
        <Text fontSize="sm" color="fg.muted">
          {t("orders.changeShop.intro")}
        </Text>
      )}

      <Field.Root>
        <Field.Label>{t("orders.changeShop.current")}</Field.Label>
        <HStack gap="2" data-testid="change-shop-current">
          <Text fontSize="sm">{currentShop.name}</Text>
          <MarketplaceBadge marketplace={currentShop.marketplace} size="sm" />
        </HStack>
      </Field.Root>

      {confirming && picked ? (
        <Text fontSize="sm" data-testid="change-shop-confirm-text">
          {t("orders.changeShop.confirm", {
            id: editor.orderId.toString(),
            from: currentShop.name,
            to: picked.name,
          })}
        </Text>
      ) : (
        <Field.Root required>
          <Field.Label>
            {t("orders.changeShop.newShop")}
            <Field.RequiredIndicator />
          </Field.Label>
          <ShopSelect
            teamId={editor.teamId}
            value={editor.shopId}
            onChange={editor.setShopId}
            marketplace={currentShop.marketplace}
            writable
            withClosed
            placeholder={t("orders.changeShop.placeholder")}
            disabled={busy}
          />
          {compact && (
            <Field.HelperText data-testid="change-shop-hint">
              {t("orders.changeShop.hint", { marketplace: marketplaceLabel(currentShop.marketplace) })}
            </Field.HelperText>
          )}
        </Field.Root>
      )}

      {error && (
        <Text color="fg.error" fontSize="sm" data-testid="change-shop-error">
          {error}
        </Text>
      )}
    </Stack>
  );
}

/**
 * The editor's two buttons: `cancel` (the frame's own — a dialog's ActionTrigger, a popover's Batal) or *Kembali* on the
 * confirm step, then *Lanjut* / *Ubah Toko*, the form's submit.
 */
export function ChangeShopButtons({
  editor,
  cancel,
  size,
}: {
  editor: ChangeShopEditor;
  cancel: ReactNode;
  /** The popover's smaller buttons; the theme's default otherwise. */
  size?: "xs";
}) {
  const { t } = useTranslation();
  const { confirming, busy, changed } = editor;

  return (
    <>
      {confirming ? (
        <Button size={size} variant="outline" disabled={busy} data-testid="change-shop-back" onClick={() => editor.setConfirming(false)}>
          {t("orders.changeShop.back")}
        </Button>
      ) : (
        cancel
      )}
      <Button
        size={size}
        type="submit"
        colorPalette="brand"
        loading={busy}
        disabled={!changed}
        data-testid={confirming ? "change-shop-save" : "change-shop-next"}
      >
        {confirming ? t("orders.changeShop.action") : t("orders.changeShop.next")}
      </Button>
    </>
  );
}
