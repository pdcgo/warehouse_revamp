import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Field, HStack, Stack, Text } from "@chakra-ui/react";

import { rpcError } from "../../api/clients";
import { BrandLogo } from "../../components/badges/BrandLogo";
import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { toaster } from "../../components/feedback/Toaster";
import { ShopSelect } from "../../components/pickers/ShopSelect";
import { useShopOptions } from "../shops/queries";
import { useUpdateOrderShop } from "./queries";

// UBAH TOKO'S EDITOR — what ChangeShopDialog draws: the new shop, *Lanjut*, the confirm sentence naming both, *Ubah Toko*;
// *Kembali* back to the pick; the server's refusal on the pick step; the toast. One write path — `useUpdateOrderShop`,
// whose invalidation of the orders domain re-reads the order page and the list alike.
//
// THE PICKER OFFERS ONLY WHAT THE SERVER TAKES: the team's shops of the order's own marketplace
// (a-shops-marketplace-and-team-are-fixed) that this person may write (a-write-needs-a-grant-or-a-manager), closed ones
// after the open — a closed shop refuses only new selling (a-closed-shop-refuses-only-new-selling), and its statements
// still import. The shop the order is in now picks nothing new, so Next stays off on it.
//
// TWO STEPS — pick, then confirm: the move is not walked back by a second click, it is a second fix, and the shop
// reports count each one on its day. The confirm names both shops in the person's words.
//
// ⚠ MOUNTED, IT READS the team's shops (and its picker the writable ones) — mount it only while its dialog is open, so a
// list of rows makes no request until *Ubah Toko* is picked.

export type ChangeShopEditor = ReturnType<typeof useChangeShopEditor>;

export function useChangeShopEditor({
  open,
  teamId,
  orderId,
  currentShopId,
  onSaved,
}: {
  /** Whether its dialog is open — every opening starts at an empty pick. */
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

/** THE SHOP THE ORDER IS IN NOW — the identity card's foot: its marketplace's logo and its name, as the list's row. */
export function CurrentShop({ editor }: { editor: ChangeShopEditor }) {
  const { t } = useTranslation();
  const { currentShop } = editor;

  if (!currentShop) return null;

  return (
    <Stack gap="0.5" align="start">
      <Text fontSize="xs" color="fg.muted">
        {t("orders.changeShop.current")}
      </Text>
      <HStack gap="2" minW="0" maxW="full" data-testid="change-shop-current">
        <BrandLogo marketplace={currentShop.marketplace} />
        <Text fontWeight="bold" lineClamp={1}>
          {currentShop.name}
        </Text>
      </HStack>
    </Stack>
  );
}

/** The editor's field — the picker or, once *Lanjut* is pressed, the confirm sentence — and the error line. */
export function ChangeShopFields({ editor }: { editor: ChangeShopEditor }) {
  const { t } = useTranslation();
  const { currentShop, picked, confirming, error, busy } = editor;

  if (!currentShop) return null;

  return (
    <>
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
          <Field.HelperText data-testid="change-shop-hint">
            {t("orders.changeShop.hint", { marketplace: marketplaceLabel(currentShop.marketplace) })}
          </Field.HelperText>
        </Field.Root>
      )}

      {error && (
        <Text color="fg.error" fontSize="sm" data-testid="change-shop-error">
          {error}
        </Text>
      )}
    </>
  );
}
