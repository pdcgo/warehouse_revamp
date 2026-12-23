import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  Circle,
  CloseButton,
  Flex,
  HStack,
  Icon,
  Input,
  InputGroup,
  RadioCard,
  SimpleGrid,
  Spinner,
  Stack,
  Tabs,
  Text,
} from "@chakra-ui/react";
import { Check, Factory, Globe, Handshake, Link2, Search, Store } from "lucide-react";

import { rpcError } from "../../api/clients";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { SupplierListScope } from "../../gen/warehouse/supplier/v1/supplier_pb";
import {
  type OwnedSupplier,
  useDiscoverSupplier,
  useDiscoverSuppliers,
  useOwnedSuppliersByIds,
} from "../../features/suppliers/discover";
import { useSupplierChannels, useSupplierChannelsByIds } from "../../features/suppliers/queries";
import { useDebounced } from "../../lib/useDebounced";
import { BrandLogo, marketplaceLogo } from "../badges/BrandLogo";
import { DeletedBadge } from "../badges/DeletedBadge";
import { MarketplaceBadge } from "../badges/MarketplaceBadge";
import { DialogSheet } from "../chrome/DialogSheet";
import { GrowingPager } from "../chrome/GrowingPager";
import { HelperLink } from "../feedback/HelperLink";
import { RefreshOverlay } from "../feedback/RefreshOverlay";
import { useIsMobile } from "../../layouts/shell";

/** What a pick is: a supplier, and one of its stores — `0n` when it was bought from no store. */
export interface SupplierChannelPick {
  supplierId: bigint;
  /** `0n` = the supplier alone — a market stall, a purchase in person (a-line-may-name-a-supplier-without-a-channel). */
  supplierChannelId: bigint;
}

export interface SupplierChannelPickerProps {
  /** The CALLER's team — the scope the search is authorised in, and the team My Supplier lists. */
  teamId: bigint;
  /** What the line names now; re-seeds the dialog each time it opens. Omit (or 0n) for nothing yet. */
  value?: SupplierChannelPick;
  /** Called on Connect only. Cancel and closing call nothing. */
  onChange: (pick: SupplierChannelPick) => void;
  /** The button that opens it. Defaults to a "Connect Supplier Channel" button. */
  trigger?: ReactNode;
  disabled?: boolean;
  /**
   * Where a supplier is made — the restock form passes the suppliers page. With NOTHING on My Supplier (the team keeps
   * no supplier, no search typed) that tab links there, in a new tab, whether or not other teams keep some, and My
   * Supplier reads again when the person comes back (the-my-supplier-tab-links-to-create-supplier-when-empty,
   * a-helper-link-opens-a-new-tab). Every role gets it —
   * the acceptance row is the selling team's whole (CS included). Omitted: no helper.
   */
  createSupplierHref?: string;
  /** Prefix for every test id inside — two pickers on one screen must not share ids. */
  testId?: string;
  /** The dialog's title — *Supplier Default* for the restock form's supplier for all products. Default: the picker's own. */
  title?: string;
  /**
   * HELD TO THESE PICKS — Kirim Ulang's main supplier, which the server takes only from the suppliers its restock names:
   * the suppliers in them, and for each only the stores they name (`0n` = bought with no store). One list in place of
   * the tabs, the search and the pager (a known few); `hint` says why above it, `emptyText` when there is none.
   */
  only?: { picks: SupplierChannelPick[]; hint: string; emptyText: string };
}

const PAGE_SIZE = 8;
const NO_STORE = "none";

/** The popup's two tabs (the-supplier-popup-has-my-supplier-and-other-supplier-tabs). */
type SupplierTab = "mine" | "others";

export const description =
  "Dialog that connects something to ANY team's supplier and, optionally, one of its stores (a-line-connects-to-any-teams-supplier-from-a-popup). Two tabs above one search — My Supplier (the team's own) and Other Supplier (every other team's), each with the number the current search finds in it (the-supplier-popup-has-my-supplier-and-other-supplier-tabs); it opens on the tab holding the current pick, else My Supplier, else — the team keeping none while other teams keep some — Other Supplier; with no supplier anywhere it stays on My Supplier. My Supplier with nothing in it links to Create Supplier (a new tab) and reads again on return, whether or not other teams keep some. Searched on the server, debounced; each row shows the supplier, the team that keeps it and how many live stores it has. Picking a supplier lists its live stores (marketplace badge + name) plus an explicit \"No store — bought offline\" choice, pre-chosen when the supplier has no store at all; the pick stays across a tab change. Connect emits { supplierId, supplierChannelId } — 0n for no store; Cancel emits nothing. The dialog keeps one height and only its lists scroll (a-picker-dialog-keeps-its-height); the suppliers page by ‹ › alone. On a phone it is a drawer from the bottom in two steps: the suppliers (tabs, search, ‹ ›, Batal), then a tap on one shows it as an identity with an × back to the suppliers, its stores under it and Gunakan Supplier. Held to a few picks (`only` — Kirim Ulang's main supplier, which the server takes only from its restock's suppliers), it lists just their suppliers, each with its team, the number of stores the picks name and a mark when deleted since, under a line saying why — no tabs, no search, no pager; a supplier's stores are only the ones the picks name (No store only when one names none), and the one possible answer is chosen for the person.";

// SupplierChannelPicker — WHERE SOMETHING WAS BOUGHT, picked from every team's suppliers.
//
// Three decisions shape it (docs/business/inventory/restock_decision.md):
//
//   a-line-connects-to-any-teams-supplier-from-a-popup   the search reaches EVERY team's suppliers, not only the
//                                                       caller's — a team often buys from a vendor another team
//                                                       already found. That is Discover's read (SupplierList),
//                                                       reused rather than re-written.
//   the-supplier-popup-has-my-supplier-and-other-        ...split in two tabs: My Supplier (scope OWN) and Other
//     supplier-tabs                                     Supplier (OTHER_TEAMS — every team but the caller's), which
//                                                       together still reach every team. Both tabs' first page is
//                                                       read while the popup is open, so each tab shows the count
//                                                       of the current search and a switch is instant.
//   a-line-may-name-a-supplier-without-a-channel        a store is OPTIONAL — a stall has a supplier and no store.
//                                                       So "no store" is a real choice with its own card, not the
//                                                       absence of one: a person who meant a store and forgot to
//                                                       pick it would otherwise connect the supplier alone without
//                                                       noticing. Confirm waits for an explicit choice — except
//                                                       when the supplier HAS no store, where "no store" is the
//                                                       only answer and asking would be ceremony.
//
// A DIALOG, not a combobox: the pick is two-level (a supplier, then its store), and each level needs room to show
// what tells two candidates apart — the team behind a supplier, the marketplace behind a store. The draft lives
// in the dialog; Connect applies it, Cancel throws it away.
//
// It portals (a Dialog always does), so a story finds its contents on `screen`.
export function SupplierChannelPicker({
  teamId,
  value,
  onChange,
  trigger,
  disabled,
  createSupplierHref,
  testId = "supplier-channel-picker",
  title,
  only,
}: SupplierChannelPickerProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);

  // The draft.
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  // The tab the PERSON chose — or, until they act (a tab, a search, a page, a pick), null: the popup then shows the tab
  // it opens on, worked out from what it has read (`openingTab` below).
  const [chosenTab, setChosenTab] = useState<SupplierTab | null>(null);
  const [supplierId, setSupplierId] = useState<bigint>(0n);
  // The row the supplier was picked from — its name and team, without a second read. Absent when the draft
  // was SEEDED from `value`, which is when `useDiscoverSupplier` below fills in.
  const [pickedRow, setPickedRow] = useState<OwnedSupplier | null>(null);
  // A store id as a string, `NO_STORE`, or null = not chosen yet.
  const [storeChoice, setStoreChoice] = useState<string | null>(null);

  const term = useDebounced(q.trim());

  // Reads only while open — a closed picker on every line of a form must cost nothing.
  const scope = open ? teamId : undefined;

  // The helper sends the person away to make one of the TEAM'S OWN suppliers, so My Supplier reads again on their return
  // — only while it is empty (a list with something in it never re-reads on a tab switch, HARD RULE 10). Other Supplier
  // never does: the trip adds nothing there. The answer is the latest render's, kept for TanStack's focus check.
  const mineEmptyRef = useRef(false);
  const rereadOnReturn = createSupplierHref !== undefined ? () => mineEmptyRef.current : false;

  // BOTH TABS' first page, read together: each tab carries the count of the current search, and the inactive tab is
  // already read when the person switches. Only the tab on screen turns its pages.
  // Held to a few (`only`), neither tab is read.
  const mine = useDiscoverSuppliers({
    teamId: only ? undefined : scope,
    scope: SupplierListScope.OWN,
    q: term,
    channelType: Marketplace.UNSPECIFIED,
    ownerTeamId: 0n,
    page: chosenTab === "mine" ? page : 1,
    pageSize: PAGE_SIZE,
    rereadOnReturn,
  });
  const others = useDiscoverSuppliers({
    teamId: only ? undefined : scope,
    scope: SupplierListScope.OTHER_TEAMS,
    q: term,
    channelType: Marketplace.UNSPECIFIED,
    ownerTeamId: 0n,
    page: chosenTab === "others" ? page : 1,
    pageSize: PAGE_SIZE,
  });

  // HELD TO A FEW (`only`): the suppliers its picks name, and the stores they name for the picked one — read by id, so
  // one deleted since is still offered, marked; whether it may be bought with no store.
  const onlyPicks = only?.picks ?? [];
  const onlyIds = [...new Set(onlyPicks.map((p) => p.supplierId.toString()))].map(BigInt).filter((id) => id > 0n);
  const onlyStoreIds = onlyPicks.filter((p) => p.supplierId === supplierId && p.supplierChannelId > 0n).map((p) => p.supplierChannelId);
  const onlyNoStore = onlyPicks.some((p) => p.supplierId === supplierId && p.supplierChannelId === 0n);
  const onlyStores = useSupplierChannelsByIds({
    teamId: only ? scope : undefined,
    channelIds: onlyPicks.map((p) => p.supplierChannelId),
  });

  // The picked supplier's LIVE stores — its whole list (a supplier has a handful), read for whichever supplier
  // is picked, so a seeded pick shows its stores even when it is not on the current page of results. Held to a few,
  // only the stores its picks name.
  const stores = useSupplierChannels({ teamId: only ? undefined : scope, supplierId });
  const storeRows: { id: bigint; name: string; channelType: Marketplace; deleted: boolean }[] = only
    ? onlyStoreIds.flatMap((id) => {
        const c = onlyStores.data?.[id.toString()];
        return c ? [c] : [];
      })
    : (stores.data ?? []).map((c) => ({ id: c.id, name: c.name, channelType: c.channelType, deleted: false }));
  const storesPending = only ? onlyStoreIds.length > 0 && onlyStores.isPending : stores.isPending;
  const storesError = only ? onlyStores.error : stores.error;
  const storesRead = only ? onlyStoreIds.length === 0 || onlyStores.isSuccess : stores.isSuccess;
  // *No store* is offered always — held to a few, only when a pick names the supplier with none.
  const showNoStore = !only || onlyNoStore;

  // Name and team for a supplier seeded from `value` — it may be nowhere on the search's first page. Held to a few,
  // the few's own read names it.
  const onlyRead = useOwnedSuppliersByIds({ teamId: only ? scope : undefined, supplierIds: onlyIds });
  const onlyRows = onlyRead.data ?? [];
  const seeded = useDiscoverSupplier({ teamId: scope && !pickedRow && !only ? scope : undefined, supplierId });
  const picked = pickedRow ?? (only ? onlyRows.find((s) => s.id === supplierId) : undefined) ?? seeded.data ?? null;

  // WHICH TAB IT OPENS ON: the tab holding the line's current supplier (its team, read by `seeded`); none picked → My
  // Supplier, unless the team keeps no supplier of its own while other teams do → Other Supplier (restock given 30:
  // other teams' suppliers listed). With NO supplier in any team it stays on My Supplier — the Create Supplier helper
  // makes one of the team's own, so it belongs there (given 28). Null while what it needs is still being read — a spinner. Re-worked on every read until the person acts,
  // so a supplier made through the helper's tab moves the popup onto My Supplier when the lists read again.
  function openingTab(): SupplierTab | null {
    if (supplierId > 0n) {
      if (seeded.data) return seeded.data.teamId === teamId ? "mine" : "others";
      if (seeded.isPending) return null;
      // The seeded supplier could not be read — fall back to the rule for none picked.
    }

    // My Supplier's count with NOTHING typed — a leftover term from the last opening is still settling.
    if (term !== "" || !mine.data || mine.isPlaceholderData) return null;
    if (mine.data.totalItems > 0) return "mine";

    // None of its own: Other Supplier when another team keeps one; nothing anywhere → My Supplier, with the helper.
    if (!others.data || others.isPlaceholderData) return null;

    return others.data.totalItems === 0 ? "mine" : "others";
  }

  const shownTab = chosenTab ?? openingTab();
  const active = shownTab === "others" ? others : mine;
  const rows = active.data?.suppliers ?? [];
  const totalItems = active.data?.totalItems ?? 0;

  // NOTHING ON MY SUPPLIER — the team keeps no supplier, and no search narrows it (a search with no match is not that).
  // The current answer, never a previous search's kept on screen. Its tab carries the Create Supplier helper whether or
  // not other teams keep some (the-my-supplier-tab-links-to-create-supplier-when-empty).
  const mineEmpty = !term && mine.data?.totalItems === 0 && !mine.isPlaceholderData;

  useEffect(() => {
    mineEmptyRef.current = mineEmpty;
  }, [mineEmpty]);

  // ONE POSSIBLE ANSWER IS CHOSEN FOR THE PERSON — a supplier with NO store; held to a few, the one store (or none) its
  // picks name.
  const onlyAnswer = storeRows.length === 1 && !showNoStore ? storeRows[0].id.toString() : storeRows.length === 0 && showNoStore ? NO_STORE : null;
  const choice = storeChoice ?? (!storesRead ? null : only ? onlyAnswer : storeRows.length === 0 ? NO_STORE : null);
  const canConnect = supplierId > 0n && choice !== null;

  function seed() {
    const id = value?.supplierId ?? 0n;

    setQ("");
    setPage(1);
    setChosenTab(null);
    setSupplierId(id);
    setPickedRow(null);
    setStoreChoice(id === 0n ? null : (value?.supplierChannelId ?? 0n) > 0n ? value!.supplierChannelId.toString() : NO_STORE);
  }

  // The person acted on the tab on screen — it stays, whatever the next read says.
  function keepTheTab() {
    if (chosenTab === null) setChosenTab(shownTab ?? "mine");
  }

  function changeTab(next: SupplierTab) {
    setChosenTab(next);
    // Another tab is another list — it starts at page one; the search and the pick stay.
    setPage(1);
  }

  function pickSupplier(id: string) {
    const row = (only ? onlyRows : rows).find((s) => s.id.toString() === id) ?? null;
    if (!row) return;

    keepTheTab();
    setSupplierId(row.id);
    setPickedRow(row);
    // A different supplier's stores are a different question.
    setStoreChoice(null);
  }

  function connect() {
    if (!canConnect) return;

    onChange({ supplierId, supplierChannelId: choice === NO_STORE ? 0n : BigInt(choice!) });
    setOpen(false);
  }

  const teamLabel = (s: { teamId: bigint; teamName: string }) =>
    s.teamName || t("restock.supplierPicker.teamUnknown", { id: s.teamId.toString() });

  function supplierList() {
    if (shownTab === null || active.isPending) {
      return <Spinner size="sm" colorPalette="brand" />;
    }

    if (active.isError) {
      return (
        <Text fontSize="sm" color="error.fg" data-testid={`${testId}-error`}>
          {rpcError(active.error)}
        </Text>
      );
    }

    if (rows.length === 0) {
      const emptyText = term
        ? t("restock.supplierPicker.noMatch")
        : shownTab === "mine"
          ? t("restock.supplierPicker.emptyMine")
          : t("restock.supplierPicker.emptyOthers");

      return (
        <Stack gap="2" align="start">
          <Text fontSize="sm" color="fg.muted" data-testid={`${testId}-empty`}>
            {emptyText}
          </Text>
          {shownTab === "mine" && mineEmpty && createSupplierHref !== undefined && (
            <Stack gap="1" align="start" data-testid={`${testId}-create-supplier-help`}>
              <HelperLink
                href={createSupplierHref}
                label={t("restock.supplierPicker.createSupplier")}
                testId={`${testId}-create-supplier`}
              />
              <Text fontSize="xs" color="fg.muted">
                {t("restock.supplierPicker.createSupplierHint")}
              </Text>
            </Stack>
          )}
        </Stack>
      );
    }

    return (
      <RefreshOverlay busy={active.isFetching && !active.isPending}>
        {/* No "your team" badge — the tab says whose it is. The stores, a BADGE (owner, 2026-12-22). */}
        {supplierCards(rows, (s) => (
          <Badge size="sm" variant="subtle" colorPalette="gray" data-testid={`${testId}-supplier-${s.id}-stores`}>
            <Icon as={Store} boxSize="3" />
            {s.channels.length === 0
              ? t("restock.supplierPicker.noStores")
              : t("restock.supplierPicker.storeCount", { count: s.channels.length })}
          </Badge>
        ))}
      </RefreshOverlay>
    );
  }

  // HELD TO A FEW (`only`) — the suppliers it may offer, each with the team keeping it; one deleted since is still
  // offered, marked.
  function onlyList() {
    if (onlyIds.length === 0) {
      return (
        <Text fontSize="sm" color="fg.muted" data-testid={`${testId}-empty`}>
          {only?.emptyText}
        </Text>
      );
    }
    if (onlyRead.isPending) return <Spinner size="sm" colorPalette="brand" />;
    if (onlyRead.isError) {
      return (
        <Text fontSize="sm" color="error.fg" data-testid={`${testId}-error`}>
          {rpcError(onlyRead.error)}
        </Text>
      );
    }

    // Each with the stores its picks name — how many, as the searched list's badge says it.
    return supplierCards(onlyRows, (s) => {
      const named = onlyPicks.filter((p) => p.supplierId === s.id && p.supplierChannelId > 0n).length;

      return (
        <>
          <Badge size="sm" variant="subtle" colorPalette="gray" data-testid={`${testId}-supplier-${s.id}-stores`}>
            <Icon as={Store} boxSize="3" />
            {named === 0 ? t("restock.supplierPicker.noStores") : t("restock.supplierPicker.storeCount", { count: named })}
          </Badge>
          {s.deleted && <DeletedBadge />}
        </>
      );
    });
  }

  // A list of suppliers to pick one from — its name, the team keeping it, and what the list adds after it.
  function supplierCards<S extends OwnedSupplier>(list: S[], badge: (s: S) => ReactNode) {
    return (
      <RadioCard.Root
        size="sm"
        value={supplierId > 0n ? supplierId.toString() : null}
        onValueChange={(e) => e.value && pickSupplier(e.value)}
        aria-label={t("restock.supplierPicker.supplier")}
      >
        <Stack gap="2" data-testid={`${testId}-suppliers`}>
          {list.map((s) => (
            <RadioCard.Item key={s.id.toString()} value={s.id.toString()} bg="bg" data-testid={`${testId}-supplier-${s.id}`}>
              <RadioCard.ItemHiddenInput />
              <RadioCard.ItemControl alignItems="center">
                <RadioCard.ItemContent minW="0">
                  <RadioCard.ItemText lineClamp={1}>{s.name}</RadioCard.ItemText>
                  <RadioCard.ItemDescription>
                    <HStack gap="2" wrap="wrap">
                      <Text as="span" lineClamp={1}>
                        {teamLabel(s)}
                      </Text>
                      {badge(s)}
                    </HStack>
                  </RadioCard.ItemDescription>
                </RadioCard.ItemContent>
                <TickMark checked={s.id === supplierId} />
              </RadioCard.ItemControl>
            </RadioCard.Item>
          ))}
        </Stack>
      </RadioCard.Root>
    );
  }

  // THE PICKED SUPPLIER AS AN IDENTITY (owner, 2026-12-22) — its tile, its name, the team keeping it. On a phone it heads
  // the stores' step with an × that goes back to the suppliers (`onClear`).
  function identity(onClear?: () => void) {
    if (!picked) return <Spinner size="sm" colorPalette="brand" />;

    return (
      <Flex
        align="center"
        gap="3"
        bg="bg"
        borderWidth="1px"
        borderColor="border"
        borderRadius="l2"
        px="3"
        py="2.5"
        minW="0"
        data-testid={`${testId}-picked`}
      >
        <IdentityTile>
          <Icon as={Factory} boxSize="4.5" />
        </IdentityTile>
        <Stack gap="0" minW="0" flex="1">
          <Text fontSize="sm" fontWeight="bold" lineClamp={1}>
            {picked.name}
          </Text>
          <Text fontSize="xs" color="fg.muted" lineClamp={1}>
            {teamLabel(picked)}
          </Text>
        </Stack>
        {onClear && (
          <CloseButton
            size="sm"
            aria-label={t("restock.supplierPicker.otherSupplier")}
            data-testid={`${testId}-picked-clear`}
            onClick={onClear}
          />
        )}
      </Flex>
    );
  }

  function storeList(withIdentity: boolean) {
    if (supplierId === 0n) {
      return (
        <Text fontSize="sm" color="fg.muted" data-testid={`${testId}-pick-supplier-first`}>
          {t("restock.supplierPicker.pickSupplierFirst")}
        </Text>
      );
    }

    if (storesPending) {
      return <Spinner size="sm" colorPalette="brand" />;
    }

    return (
      <Stack gap="card">
        {withIdentity && picked && identity()}

        {storesError && (
          <Text fontSize="sm" color="error.fg">
            {rpcError(storesError)}
          </Text>
        )}

        <RadioCard.Root
          size="sm"
          value={choice}
          onValueChange={(e) => e.value && setStoreChoice(e.value)}
          aria-label={t("restock.supplierPicker.store")}
        >
          <Stack gap="2" data-testid={`${testId}-stores`}>
            {/* A STORE IS AN IDENTITY (owner, 2026-12-22) — its marketplace's logo in the tile (a store icon for one with
                none), its name as the title, its marketplace as a badge under it, without the logo the tile already shows. */}
            {storeRows.map((c) => (
              <RadioCard.Item key={c.id.toString()} value={c.id.toString()} bg="bg" data-testid={`${testId}-store-${c.id}`}>
                <RadioCard.ItemHiddenInput />
                <RadioCard.ItemControl alignItems="center">
                  <IdentityTile>
                    {marketplaceLogo(c.channelType) ? (
                      <BrandLogo marketplace={c.channelType} />
                    ) : (
                      <Icon as={Store} boxSize="4.5" />
                    )}
                  </IdentityTile>
                  <RadioCard.ItemContent minW="0" gap="1">
                    <RadioCard.ItemText lineClamp={1}>{c.name}</RadioCard.ItemText>
                    <HStack gap="1.5" wrap="wrap">
                      <MarketplaceBadge marketplace={c.channelType} size="sm" logo={false} />
                      {c.deleted && <DeletedBadge />}
                    </HStack>
                  </RadioCard.ItemContent>
                  <TickMark checked={choice === c.id.toString()} />
                </RadioCard.ItemControl>
              </RadioCard.Item>
            ))}

            {/* Bought in person — the same identity, its own icon. */}
            {showNoStore && (
              <RadioCard.Item value={NO_STORE} bg="bg" data-testid={`${testId}-no-store`}>
                <RadioCard.ItemHiddenInput />
                <RadioCard.ItemControl alignItems="center">
                  <IdentityTile>
                    <Icon as={Handshake} boxSize="4.5" />
                  </IdentityTile>
                  <RadioCard.ItemContent minW="0" gap="1">
                    <RadioCard.ItemText lineClamp={1}>{t("restock.supplierPicker.noStore")}</RadioCard.ItemText>
                    <Badge size="sm" variant="subtle" colorPalette="gray">
                      {t("restock.supplierPicker.noStoreHelp")}
                    </Badge>
                  </RadioCard.ItemContent>
                  <TickMark checked={choice === NO_STORE} />
                </RadioCard.ItemControl>
              </RadioCard.Item>
            )}
          </Stack>
        </RadioCard.Root>
      </Stack>
    );
  }

  const columnHeading = (label: string) => (
    <Text fontSize="sm" fontWeight="bold" color="fg.label">
      {label}
    </Text>
  );

  // THE ARROWS ALONE, ALWAYS ON SCREEN (owner, 2026-12-22; the-pager-is-always-on-screen) — ‹ ›; a new search or another
  // tab starts it over.
  const pager = (
    <GrowingPager
      arrows
      page={page}
      onPageChange={(next) => {
        keepTheTab();
        setPage(next);
      }}
      hasNext={active.isFetching ? undefined : page * PAGE_SIZE < totalItems}
      resetKey={`${shownTab ?? ""}:${term}`}
      pageSize={PAGE_SIZE}
      testId={`${testId}-pager`}
    />
  );

  // A tab's count is the CURRENT search's — what that tab would list.
  const tabCount = (tab: SupplierTab) => {
    const read = tab === "mine" ? mine : others;
    if (!read.data) return null;
    // On the picked chip the light pill — a grey one on the solid main tone reads as a smudge.
    const lit = shownTab === tab;

    return (
      <Badge
        size="xs"
        variant={lit ? "surface" : "subtle"}
        colorPalette={lit ? "brand" : "gray"}
        rounded="full"
        data-testid={`${testId}-tab-${tab}-count`}
      >
        {read.data.totalItems}
      </Badge>
    );
  };

  const searchLabel =
    shownTab === "others" ? t("restock.supplierPicker.searchOthers") : t("restock.supplierPicker.searchMine");

  // THE SEARCH IS THE SUPPLIERS' (owner, 2026-12-22) — it narrows the supplier list, so it sits in that panel.
  const searchBox = (
    <InputGroup startElement={<Icon as={Search} boxSize="4" />}>
      <Input
        value={q}
        bg="bg"
        placeholder={searchLabel}
        aria-label={searchLabel}
        data-testid={`${testId}-search`}
        onChange={(e) => {
          setQ(e.target.value);
          // A new search is a new question — it starts at page one, on the tab on screen.
          keepTheTab();
          setPage(1);
        }}
      />
    </InputGroup>
  );

  // THE TABS, as chips (owner, 2026-12-22; the-supplier-popup-has-my-supplier-and-other-supplier-tabs) — each with its
  // icon, the picked one solid in the main tone; full width on a phone. No tab is lit while the popup is still working
  // out which it opens on.
  const tabs = (
    <Tabs.Root
      value={shownTab}
      onValueChange={(e) => changeTab(e.value as SupplierTab)}
      variant="subtle"
      fitted={isMobile}
      data-testid={`${testId}-tabs`}
    >
      <Tabs.List>
        <Tabs.Trigger value="mine" whiteSpace="nowrap" data-testid={`${testId}-tab-mine`}>
          <Icon as={Factory} boxSize="4" />
          {t("restock.supplierPicker.tabMine")}
          {tabCount("mine")}
        </Tabs.Trigger>
        <Tabs.Trigger value="others" whiteSpace="nowrap" data-testid={`${testId}-tab-others`}>
          <Icon as={Globe} boxSize="4" />
          {t("restock.supplierPicker.tabOthers")}
          {tabCount("others")}
        </Tabs.Trigger>
      </Tabs.List>
    </Tabs.Root>
  );

  // Held to a few: why, where the tabs would be.
  const onlyHint = only && (
    <Text fontSize="sm" color="fg.muted" data-testid={`${testId}-only-hint`}>
      {only.hint}
    </Text>
  );

  // EACH SIDE ITS OWN GROUND (owner, 2026-12-22) — two greys, never a hue: the suppliers a shade darker, the stores a
  // shade lighter, so the two steps read as two places; the cards on them stay white.
  const panel = { p: "3", borderRadius: "l3", minW: "0" } as const;

  // SIDE BY SIDE on a desktop — the supplier and its stores read as one decision, each panel its own scroller under a
  // heading that stays, the search over the suppliers and the pager under them.
  const desktopBody = (
    <Stack gap="card" flex="1" minH="0">
      {only ? onlyHint : tabs}
      <SimpleGrid columns={2} gap="card" flex="1" minH="0" gridTemplateRows="minmax(0, 1fr)">
        <Stack gap="2" {...panel} minH="0" bg="bg.muted" data-testid={`${testId}-supplier-panel`}>
          {columnHeading(t("restock.supplierPicker.supplier"))}
          {!only && searchBox}
          <Box flex="1" minH="0" layerStyle="scrollList" me="-3" pe="3" data-testid={`${testId}-scroll`}>
            {only ? onlyList() : supplierList()}
          </Box>
          {!only && pager}
        </Stack>

        <Stack gap="2" {...panel} minH="0" bg="bg.subtle" data-testid={`${testId}-store-panel`}>
          {columnHeading(t("restock.supplierPicker.store"))}
          <Box flex="1" minH="0" layerStyle="scrollList" me="-3" pe="3">
            {storeList(true)}
          </Box>
        </Stack>
      </SimpleGrid>
    </Stack>
  );

  // TWO STEPS ON A PHONE (owner, 2026-12-22) — a drawer that shows one question at a time:
  //
  //   suppliers                              stores
  //   [ Supplier Saya 3 ][ Supplier Lain 9 ]  ┌ 🏭 Toko Sinar · Tim A      × ┐  ← × back to the suppliers
  //   [⌕ Cari supplier             ]          └─────────────────────────────┘
  //   ┌ Toko Sinar · Tim A · 🏪 2 ┐ ←tap      Toko
  //   └───────────────────────────┘            ┌ 🟧 Sinar Official  Shopee  ○ ┐
  //   ‹ ›                                      ┌ 🤝 Tanpa toko               ○ ┐
  //   [          Batal          ]             [       Gunakan Supplier       ]
  //
  // A tap on a supplier IS the step — no Lanjut; the step is whether a supplier is picked, so an opening with one already
  // named starts on its stores.
  const phoneStores = supplierId > 0n;
  const phoneBody = phoneStores ? (
    <Stack gap="card" flex="1" minH="0">
      {identity(() => {
        setSupplierId(0n);
        setPickedRow(null);
        setStoreChoice(null);
      })}
      {columnHeading(t("restock.supplierPicker.store"))}
      <Box flex="1" minH="0" layerStyle="scrollList" me="-6" pe="6" data-testid={`${testId}-store-panel`}>
        {storeList(false)}
      </Box>
    </Stack>
  ) : (
    <Stack gap="card" flex="1" minH="0">
      {only ? onlyHint : tabs}
      {!only && searchBox}
      <Box flex="1" minH="0" layerStyle="scrollList" me="-6" pe="6" data-testid={`${testId}-scroll`}>
        {only ? onlyList() : supplierList()}
      </Box>
      {!only && pager}
    </Stack>
  );

  const footer = isMobile ? (
    phoneStores ? (
      <Button colorPalette="brand" w="full" disabled={!canConnect} data-testid={`${testId}-confirm`} onClick={connect}>
        {t("restock.supplierPicker.connect")}
      </Button>
    ) : (
      // The suppliers' step has Batal alone (owner, 2026-12-22).
      <Button variant="outline" w="full" data-testid={`${testId}-cancel`} onClick={() => setOpen(false)}>
        {t("common.cancel")}
      </Button>
    )
  ) : (
    <Flex gap="2" justify="end" w="full">
      <Button variant="outline" data-testid={`${testId}-cancel`} onClick={() => setOpen(false)}>
        {t("common.cancel")}
      </Button>
      <Button colorPalette="brand" disabled={!canConnect} data-testid={`${testId}-confirm`} onClick={connect}>
        {t("restock.supplierPicker.connect")}
      </Button>
    </Flex>
  );

  return (
    <DialogSheet
      sheet={isMobile}
      open={open}
      onOpenChange={(next) => {
        if (next) seed();
        setOpen(next);
      }}
      trigger={
        trigger ?? (
          <Button type="button" size="xs" variant="outline" disabled={disabled}>
            <Icon as={Link2} boxSize="4" />
            {t("restock.supplierPicker.trigger")}
          </Button>
        )
      }
      triggerTestId={`${testId}-trigger`}
      title={title ?? t("restock.supplierPicker.title")}
      // Wider (owner, 2026-12-22) — two panels of cards side by side.
      size="xl"
      // A FIXED HEIGHT, AND ONLY THE LISTS SCROLL (a-picker-dialog-keeps-its-height — owner, on the restock form: a select's
      // popup keeps its height). It grew and shrank with each search and each supplier's stores, moving Connect from under
      // the pointer. A phone's drawer the same, at 88% of the screen.
      height="min(88dvh, 48rem)"
      sheetHeight="88dvh"
      contentTestId={`${testId}-dialog`}
      body={isMobile ? phoneBody : desktopBody}
      bodyProps={{ display: "flex", flexDirection: "column", minH: "0", overflow: "hidden" }}
      footer={footer}
    />
  );
}

/** An identity's tile — the picture, or the icon standing for it. */
function IdentityTile({ children }: { children: ReactNode }) {
  return (
    <Flex boxSize="9" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted" color="fg.muted">
      {children}
    </Flex>
  );
}

/** A pick's mark — a round box, ticked when picked (owner, 2026-12-22): one choice of several, said with a tick. */
function TickMark({ checked }: { checked: boolean }) {
  return (
    <Circle
      size="5"
      flexShrink={0}
      borderWidth="1px"
      borderColor={checked ? "brand.solid" : "border.emphasized"}
      bg={checked ? "brand.solid" : "bg"}
      color="brand.contrast"
      data-checked={checked ? "" : undefined}
      aria-hidden
    >
      {checked && <Icon as={Check} boxSize="3.5" strokeWidth={3} />}
    </Circle>
  );
}
