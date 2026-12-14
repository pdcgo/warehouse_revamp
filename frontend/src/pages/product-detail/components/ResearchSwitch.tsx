import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Stack, Switch, Text } from "@chakra-ui/react";

// PRODUK RISET — the product's own Riset switch (a-research-team-marks-its-research-products), on the product page's
// *Penjualan Tim Lain* card right after the lock, edited IN PLACE as the lock is: no dialog, no save button, a toast. The
// switch shows the pick while its write is out and falls back to the product's stored mark when the write fails — the
// page re-reads the product on success, so the stored mark it then shows is the server's.
//
//   Produk riset
//   [●━━]
//   Tampil di Riset pada Temukan Produk        ← 12px muted (⚠ my spec)
//
// The page draws it only while the product's team is a research team (a product of any other team is never Riset).
export function ResearchSwitch({
  checked,
  editable,
  onSave,
  testId,
}: {
  /** The product's stored mark (Product.research). */
  checked: boolean;
  /** ProductUpdate's roles on a live product — anyone else reads it disabled. */
  editable: boolean;
  /** Writes the new mark; resolves whether it took. */
  onSave: (research: boolean) => Promise<boolean>;
  testId: string;
}) {
  const { t } = useTranslation();
  // The pick while its write is out — null once the write has answered, so the stored mark shows again.
  const [pending, setPending] = useState<boolean | null>(null);
  const shown = pending ?? checked;

  async function change(next: boolean) {
    setPending(next);
    await onSave(next);
    setPending(null);
  }

  return (
    <Stack gap="1" align="start">
      <Switch.Root
        checked={shown}
        disabled={!editable || pending !== null}
        onCheckedChange={(e) => void change(e.checked)}
        data-testid={testId}
      >
        <Switch.HiddenInput aria-label={t("products.research.label")} />
        <Switch.Control />
      </Switch.Root>
      <Text fontSize="xs" color="fg.muted" data-testid={`${testId}-hint`}>
        {t("products.research.hint")}
      </Text>
    </Stack>
  );
}
