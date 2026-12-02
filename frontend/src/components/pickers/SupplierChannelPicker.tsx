import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  CloseButton,
  Dialog,
  Flex,
  HStack,
  Icon,
  Input,
  InputGroup,
  Portal,
  RadioCard,
  SimpleGrid,
  Spinner,
  Stack,
  Tabs,
  Text,
} from "@chakra-ui/react";
import { Link2, Search, Store } from "lucide-react";

import { rpcError } from "../../api/clients";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { SupplierListScope } from "../../gen/warehouse/supplier/v1/supplier_pb";
import { type DiscoverSupplier, useDiscoverSupplier, useDiscoverSuppliers } from "../../features/suppliers/discover";
import { useSupplierChannels } from "../../features/suppliers/queries";
import { useDebounced } from "../../lib/useDebounced";
import { MarketplaceBadge } from "../badges/MarketplaceBadge";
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
}

const PAGE_SIZE = 8;
const NO_STORE = "none";

/** The popup's two tabs (the-supplier-popup-has-my-supplier-and-other-supplier-tabs). */
type SupplierTab = "mine" | "others";

export const description =
  "Dialog that connects something to ANY team's supplier and, optionally, one of its stores (a-line-connects-to-any-teams-supplier-from-a-popup). Two tabs above one search — My Supplier (the team's own) and Other Supplier (every other team's), each with the number the current search finds in it (the-supplier-popup-has-my-supplier-and-other-supplier-tabs); it opens on the tab holding the current pick, else My Supplier, else — the team keeping none while other teams keep some — Other Supplier; with no supplier anywhere it stays on My Supplier. My Supplier with nothing in it links to Create Supplier (a new tab) and reads again on return, whether or not other teams keep some. Searched on the server, debounced; each row shows the supplier, the team that keeps it and how many live stores it has. Picking a supplier lists its live stores (marketplace badge + name) plus an explicit \"No store — bought offline\" choice, pre-chosen when the supplier has no store at all; the pick stays across a tab change. Connect emits { supplierId, supplierChannelId } — 0n for no store; Cancel emits nothing. The dialog keeps one height and only its lists scroll (a-picker-dialog-keeps-its-height); the suppliers page with one number, ‹ [2] › (a-dialog-pager-is-one-number).";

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
}: SupplierChannelPickerProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  // On a phone the stores sit UNDER a page of suppliers — a pick brings them into view, or the next step is off-screen.
  const storesRef = useRef<HTMLDivElement>(null);
  const [scrollToStores, setScrollToStores] = useState(false);

  // The draft.
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  // The tab the PERSON chose — or, until they act (a tab, a search, a page, a pick), null: the popup then shows the tab
  // it opens on, worked out from what it has read (`openingTab` below).
  const [chosenTab, setChosenTab] = useState<SupplierTab | null>(null);
  const [supplierId, setSupplierId] = useState<bigint>(0n);
  // The row the supplier was picked from — its name and team, without a second read. Absent when the draft
  // was SEEDED from `value`, which is when `useDiscoverSupplier` below fills in.
  const [pickedRow, setPickedRow] = useState<DiscoverSupplier | null>(null);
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
  const mine = useDiscoverSuppliers({
    teamId: scope,
    scope: SupplierListScope.OWN,
    q: term,
    channelType: Marketplace.UNSPECIFIED,
    ownerTeamId: 0n,
    page: chosenTab === "mine" ? page : 1,
    pageSize: PAGE_SIZE,
    rereadOnReturn,
  });
  const others = useDiscoverSuppliers({
    teamId: scope,
    scope: SupplierListScope.OTHER_TEAMS,
    q: term,
    channelType: Marketplace.UNSPECIFIED,
    ownerTeamId: 0n,
    page: chosenTab === "others" ? page : 1,
    pageSize: PAGE_SIZE,
  });

  // The picked supplier's LIVE stores — its whole list (a supplier has a handful), read for whichever supplier
  // is picked, so a seeded pick shows its stores even when it is not on the current page of results.
  const stores = useSupplierChannels({ teamId: scope, supplierId });
  const storeRows = stores.data ?? [];

  // Name and team for a supplier seeded from `value` — it may be nowhere on the search's first page.
  const seeded = useDiscoverSupplier({ teamId: scope && !pickedRow ? scope : undefined, supplierId });
  const picked = pickedRow ?? seeded.data ?? null;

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

  // A supplier with NO store has one possible answer, so it is chosen for the person.
  const choice = storeChoice ?? (stores.isSuccess && storeRows.length === 0 ? NO_STORE : null);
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
    const row = rows.find((s) => s.id.toString() === id) ?? null;
    if (!row) return;

    keepTheTab();
    setSupplierId(row.id);
    setPickedRow(row);
    // A different supplier's stores are a different question.
    setStoreChoice(null);
    if (isMobile) setScrollToStores(true);
  }

  useEffect(() => {
    if (!scrollToStores) return;
    storesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setScrollToStores(false);
  }, [scrollToStores]);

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
        <RadioCard.Root
          size="sm"
          value={supplierId > 0n ? supplierId.toString() : null}
          onValueChange={(e) => e.value && pickSupplier(e.value)}
          aria-label={t("restock.supplierPicker.supplier")}
        >
          <Stack gap="2" data-testid={`${testId}-suppliers`}>
            {rows.map((s) => (
              <RadioCard.Item key={s.id.toString()} value={s.id.toString()} data-testid={`${testId}-supplier-${s.id}`}>
                <RadioCard.ItemHiddenInput />
                <RadioCard.ItemControl>
                  <RadioCard.ItemContent minW="0">
                    <RadioCard.ItemText lineClamp={1}>{s.name}</RadioCard.ItemText>
                    <RadioCard.ItemDescription>
                      {/* No "your team" badge — the tab says whose it is. */}
                      <HStack gap="2" wrap="wrap">
                        <Text as="span" lineClamp={1}>
                          {teamLabel(s)}
                        </Text>
                        <HStack as="span" gap="1" data-testid={`${testId}-supplier-${s.id}-stores`}>
                          <Icon as={Store} boxSize="3" />
                          {s.channels.length === 0
                            ? t("restock.supplierPicker.noStores")
                            : t("restock.supplierPicker.storeCount", { count: s.channels.length })}
                        </HStack>
                      </HStack>
                    </RadioCard.ItemDescription>
                  </RadioCard.ItemContent>
                  <RadioCard.ItemIndicator />
                </RadioCard.ItemControl>
              </RadioCard.Item>
            ))}
          </Stack>
        </RadioCard.Root>
      </RefreshOverlay>
    );
  }

  function storeList() {
    if (supplierId === 0n) {
      return (
        <Text fontSize="sm" color="fg.muted" data-testid={`${testId}-pick-supplier-first`}>
          {t("restock.supplierPicker.pickSupplierFirst")}
        </Text>
      );
    }

    if (stores.isPending) {
      return <Spinner size="sm" colorPalette="brand" />;
    }

    return (
      <Stack gap="card">
        {picked && (
          <Stack gap="0" data-testid={`${testId}-picked`}>
            <Text fontWeight="bold" lineClamp={1}>
              {picked.name}
            </Text>
            <Text fontSize="xs" color="fg.muted">
              {teamLabel(picked)}
            </Text>
          </Stack>
        )}

        {stores.isError && (
          <Text fontSize="sm" color="error.fg">
            {rpcError(stores.error)}
          </Text>
        )}

        <RadioCard.Root
          size="sm"
          value={choice}
          onValueChange={(e) => e.value && setStoreChoice(e.value)}
          aria-label={t("restock.supplierPicker.store")}
        >
          <Stack gap="2" data-testid={`${testId}-stores`}>
            {storeRows.map((c) => (
              <RadioCard.Item key={c.id.toString()} value={c.id.toString()} data-testid={`${testId}-store-${c.id}`}>
                <RadioCard.ItemHiddenInput />
                <RadioCard.ItemControl alignItems="center">
                  <RadioCard.ItemContent minW="0">
                    <HStack gap="2" minW="0">
                      <MarketplaceBadge marketplace={c.channelType} />
                      <RadioCard.ItemText lineClamp={1}>{c.name}</RadioCard.ItemText>
                    </HStack>
                  </RadioCard.ItemContent>
                  <RadioCard.ItemIndicator />
                </RadioCard.ItemControl>
              </RadioCard.Item>
            ))}

            <RadioCard.Item value={NO_STORE} data-testid={`${testId}-no-store`}>
              <RadioCard.ItemHiddenInput />
              <RadioCard.ItemControl>
                <RadioCard.ItemContent>
                  <RadioCard.ItemText>{t("restock.supplierPicker.noStore")}</RadioCard.ItemText>
                  <RadioCard.ItemDescription>{t("restock.supplierPicker.noStoreHelp")}</RadioCard.ItemDescription>
                </RadioCard.ItemContent>
                <RadioCard.ItemIndicator />
              </RadioCard.ItemControl>
            </RadioCard.Item>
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

  // ONE NUMBER, ALWAYS ON SCREEN (a-dialog-pager-is-one-number, the-pager-is-always-on-screen) — ‹ [2] ›; a new search
  // or another tab starts it over.
  const pager = (
    <GrowingPager
      compact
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

    return (
      <Badge size="xs" variant="subtle" data-testid={`${testId}-tab-${tab}-count`}>
        {read.data.totalItems}
      </Badge>
    );
  };

  const searchLabel =
    shownTab === "others" ? t("restock.supplierPicker.searchOthers") : t("restock.supplierPicker.searchMine");

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(e) => {
        if (e.open) seed();
        setOpen(e.open);
      }}
      size="lg"
      scrollBehavior="inside"
    >
      <Dialog.Trigger asChild data-testid={`${testId}-trigger`}>
        {trigger ?? (
          <Button type="button" size="xs" variant="outline" disabled={disabled}>
            <Icon as={Link2} boxSize="4" />
            {t("restock.supplierPicker.trigger")}
          </Button>
        )}
      </Dialog.Trigger>

      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          {/* A FIXED HEIGHT, AND ONLY THE LISTS SCROLL (a-picker-dialog-keeps-its-height — owner, on the restock form:
              *"ingat, buat modal heightnya fix kalau bentuknya select, ini supplier tidak fix, tidak konsisten"*). It
              grew and shrank with each search and each supplier's stores, moving Connect from under the pointer. */}
          <Dialog.Content data-testid={`${testId}-dialog`} h="min(88dvh, 48rem)">
            <Dialog.Header>
              <Dialog.Title>{t("restock.supplierPicker.title")}</Dialog.Title>
            </Dialog.Header>

            <Dialog.Body display="flex" flexDirection="column" minH="0" overflow="hidden">
              <Stack gap="card" flex="1" minH="0">
                {/* THE TABS, above the one search (the-supplier-popup-has-my-supplier-and-other-supplier-tabs) — full
                    width on a phone. No tab is lit while the popup is still working out which it opens on. */}
                <Tabs.Root
                  value={shownTab}
                  onValueChange={(e) => changeTab(e.value as SupplierTab)}
                  fitted={isMobile}
                  data-testid={`${testId}-tabs`}
                >
                  <Tabs.List>
                    <Tabs.Trigger value="mine" whiteSpace="nowrap" data-testid={`${testId}-tab-mine`}>
                      {t("restock.supplierPicker.tabMine")}
                      {tabCount("mine")}
                    </Tabs.Trigger>
                    <Tabs.Trigger value="others" whiteSpace="nowrap" data-testid={`${testId}-tab-others`}>
                      {t("restock.supplierPicker.tabOthers")}
                      {tabCount("others")}
                    </Tabs.Trigger>
                  </Tabs.List>
                </Tabs.Root>

                <InputGroup startElement={<Icon as={Search} boxSize="4" />}>
                  <Input
                    value={q}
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

                {/* Side by side from `md` — the supplier and its stores read as one decision, each column its own
                    scroller under a heading that stays, the pager pinned under the suppliers. Stacked on a phone, where
                    the stores follow the supplier they belong to in ONE scroller. Either way the scroller is pulled out
                    through the body's padding, so its bar rides the dialog's edge (layerStyle scrollList). */}
                {isMobile ? (
                  <Box flex="1" minH="0" layerStyle="scrollList" me="-6" pe="6" data-testid={`${testId}-scroll`}>
                    <Stack gap="section">
                      <Stack gap="2" minW="0">
                        {columnHeading(t("restock.supplierPicker.supplier"))}
                        {supplierList()}
                        {pager}
                      </Stack>
                      <Stack gap="2" minW="0" ref={storesRef}>
                        {columnHeading(t("restock.supplierPicker.store"))}
                        {storeList()}
                      </Stack>
                    </Stack>
                  </Box>
                ) : (
                  <SimpleGrid columns={2} gap="section" flex="1" minH="0" gridTemplateRows="minmax(0, 1fr)">
                    <Stack gap="2" minW="0" minH="0">
                      {columnHeading(t("restock.supplierPicker.supplier"))}
                      <Box flex="1" minH="0" layerStyle="scrollList" data-testid={`${testId}-scroll`}>
                        {supplierList()}
                      </Box>
                      {pager}
                    </Stack>

                    <Stack gap="2" minW="0" minH="0" ref={storesRef}>
                      {columnHeading(t("restock.supplierPicker.store"))}
                      <Box flex="1" minH="0" layerStyle="scrollList" me="-6" pe="6">
                        {storeList()}
                      </Box>
                    </Stack>
                  </SimpleGrid>
                )}
              </Stack>
            </Dialog.Body>

            <Dialog.Footer>
              <Flex gap="2" justify="end" w="full">
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline" data-testid={`${testId}-cancel`}>
                    {t("common.cancel")}
                  </Button>
                </Dialog.ActionTrigger>
                <Button
                  colorPalette="brand"
                  disabled={!canConnect}
                  data-testid={`${testId}-confirm`}
                  onClick={connect}
                >
                  {t("restock.supplierPicker.connect")}
                </Button>
              </Flex>
            </Dialog.Footer>

            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
