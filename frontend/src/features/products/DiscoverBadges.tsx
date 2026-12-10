import { useTranslation } from "react-i18next";
import { Badge, HStack, Icon } from "@chakra-ui/react";
import { DIVISION, type Division } from "./division";
import { type LockMode, lockIconOf, lockModeOf, lockedByMinimumNow, useLockLabel } from "./ProductLock";

// EVERY BADGE ON THE COVER HAS ITS OWN COLOUR (owner: *"warnanya kurang jelas"*) — the first version drew Umum and a
// minimum in the same dark grey, two different facts that read as one.
//
// THE DIVISION — its colour and icon from division.ts (`prioritas-is-primary-riset-is-warning`); solid, WHITE text on all
// three — warning's own contrast text is dark, and the owner wants the three read alike (*"riset teksnya putih juga"*).

// THE LOCK IS RED, BOTH WAYS (owner: *"untuk lock warnanya jangan hitam"*, of a pale amber *"kuning tidak kelihatan"*,
// then *"merah saja"*) — the error tone, solid, since anything pale is lost over a picture. Its icon and its words tell the
// two apart: 🔒 Dikunci, ↘ Min N pcs.
const LOCK_PALETTE: Record<Exclude<LockMode, "open">, string> = {
  always: "error",
  min: "error",
};

// THE BADGES ON A DISCOVER CARD — ON THE COVER, its top-left corner (owner: *"keterangannya kurang terlihat, kasih di atas
// sendiri"*): small grey badges in the foot's row, beside the team's, were read last or not at all. SOLID, so they hold
// against any picture:
//
//   ┌──────────────────────────────────────┐
//   │ [★ Prioritas] [⚗ Riset] [🔒 Dikunci] │   ← over the cover
//   │                cover                 │
//   └──────────────────────────────────────┘
//
// THE DIVISION (owner: *"di card juga ada badge sesuai tipe prioritas, riset dan umum"*, `a-discover-card-shows-its-
// division-and-lock`) — REAL since backlog #343 (a-research-team-marks-its-research-products): the caller passes the
// product's divisions — a Discover card the row's own (ProductRowItem.divisions, the server's answer), the discover detail
// what division.ts `divisionsOf` derives from the owning team's marks. Prioritas and/or Riset, both when both, Prioritas
// first; Umum alone when neither (cross.md division 1). Nothing passed (the team's marks not read yet) draws none — never a
// guess.
//
// THE LOCK (owner: *"kasih keterangan ini locked atau tidak, baik yang locked dan yang min, yang min ada keterangan min
// berapa"*) — the product list's icons (ProductLock, `one-lock-three-ways`): **Min N pcs** for a minimum, and for a lock
// just **Dikunci** (owner: *"selalu dikunci jadi dikunci saja"*) — on a card the badge says the state, where the list's
// editor says the option ("Selalu dikunci") beside the other two. Nothing for an open product — the absence says it is
// open.
//
// THE CARD'S COVER AND THE DISCOVER DETAIL'S TITLE both (the-discover-detail-is-the-product-page) — the same badges
// beside the name a reader just clicked.
//
// A MINIMUM IN FORCE SAYS SO (owner, on dropping the discover detail's Penjualan Tim Lain card: *"tapi kalau min
// gimana?"*, the-lock-is-the-title-badge) — given the total ready stock, a minimum it has reached reads **🔒 Terkunci ·
// Min N pcs**, its reason in a tooltip; one not reached keeps **↘ Min N pcs**. The Discover CARD says it the same way, from
// the same every-warehouse total (a-discover-card-says-locked-as-the-title-does) — DiscoverStockByIds' total_ready_qty.
// Without the total (the page's read not answered yet) the badge says the setting alone.
export function DiscoverBadges({
  product,
  divisions,
  totalReady,
  testIdPrefix = "discover",
}: {
  product: { id: bigint; crossLocked: boolean; reservedStock: number };
  /** The product's divisions, in the server's order — each its badge, Umum too; absent while they are not known. */
  divisions?: readonly Division[];
  /** The ready stock across every warehouse, when it is known — what says whether a minimum is in force now. */
  totalReady?: bigint;
  /**
   * `<prefix>-division-badge-<id>` (the division badges, together), `<prefix>-division-badge-<id>-<division>` (each),
   * `<prefix>-lock-<id>` — a page that draws its title twice keeps each copy's own.
   */
  testIdPrefix?: string;
}) {
  const { t } = useTranslation();
  const lockLabel = useLockLabel();
  // EVERY DIVISION CARRIES ITS BADGE, UMUM TOO — the acceptance row docs/acceptances/product/cross.md division 1 (*"each
  // product shows its division badge: Prioritas, Riset or Umum"*, 2026-11-26) is later than umum-carries-no-badge's
  // *"di card tidak perlu badge untuk yang umum"* (2026-10-26), so it is the owner's word now (🔄 on that decision). Umum
  // never sits beside another: the server answers it alone.
  const shown = divisions ?? [];
  const mode = lockModeOf(product);
  const lockedNow = lockedByMinimumNow(product, totalReady) === true;

  return (
    <>
      {shown.length > 0 && (
        <HStack gap="1" wrap="wrap" data-testid={`${testIdPrefix}-division-badge-${product.id}`}>
          {shown.map((division) => (
            <Badge
              key={division}
              size="sm"
              variant="solid"
              colorPalette={DIVISION[division].palette}
              color="white"
              data-testid={`${testIdPrefix}-division-badge-${product.id}-${division}`}
            >
              <Icon as={DIVISION[division].icon} boxSize="3" />
              {t(`discover.division.${division}`)}
            </Badge>
          ))}
        </HStack>
      )}
      {mode !== "open" && (
        <Badge
          size="sm"
          colorPalette={LOCK_PALETTE[mode]}
          variant="solid"
          color="white"
          data-testid={`${testIdPrefix}-lock-${product.id}`}
          data-mode={mode}
          data-now={lockedNow || undefined}
          title={
            lockedNow
              ? t("products.lock.lockedNowHint", { total: totalReady!.toString(), min: product.reservedStock })
              : undefined
          }
        >
          <Icon as={lockIconOf(lockedNow ? "always" : mode)} boxSize="3" />
          {mode === "always"
            ? t("discover.lock.always")
            : lockedNow
              ? `${t("products.lock.lockedNow")} · ${lockLabel(product)}`
              : lockLabel(product)}
        </Badge>
      )}
    </>
  );
}
