import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Flex,
  Heading,
  Icon,
  Stack,
  Table,
  Text,
} from "@chakra-ui/react";
import { FilePen, SearchX, Trash2 } from "lucide-react";
import { rpcError } from "../../api/clients";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import { ShopSelect } from "../../components/pickers/ShopSelect";
import { RowMenu, RowMenuButton, RowMenuDots } from "../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { Pagination } from "../../components/chrome/Pagination";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { toaster } from "../../components/feedback/Toaster";
import type { OrderDraft } from "../../gen/warehouse/selling/v1/order_draft_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { draftGaps } from "../../features/orderDrafts/draftReadiness";
import {
  useDeleteOrderDrafts,
  useOldestOrderDraft,
  useOrderDrafts,
} from "../../features/orderDrafts/queries";
import { CreatedCell, DateCell, OrderRefCell, OwnerCell, ReceiptCell } from "../../features/orders/OrderRowCells";
import { useShopOptions } from "../../features/shops/queries";
import { useActors } from "../../features/users/queries";
import { DraftSummary } from "./components/DraftSummary";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { useIsMobile } from "../../layouts/shell";
import { CompactActions } from "../../components/chrome/CompactActions";
import { personName } from "../../lib/users";
import { idCodec, textCodec, useUrlState } from "../../lib/urlState";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// OrderDraftsPage lists the CALLER'S OWN drafts (#195) — incomplete orders pushed in by a
// third-party app or saved from the order form, waiting for somebody here to finish them.
//
// A LIST OF ITS OWN (owner: *"draft perlu dipisahkan dari list pesanan, dia jadi list sendiri"*,
// `the-drafts-are-a-list-of-their-own`) — its own title, reached from the menu (Pesanan ▸ Daftar · Draf), no longer a
// tab of the order list. The ROW keeps the order list's grammar (`the-draft-list-is-the-drafts-tab` decided it): the
// reference with a second line under it, the resi, the shop, when it was written and by whom, a kebab. Only the columns a
// draft can honestly fill — no status, marketplace date, cost or marketplace total — so nothing on the row is invented.
// The resi joined them once the draft stored it (`order_drafts.receipt_code`, backlog #300 → #304).
//
// A row opens the draft IN THE ORDER FORM (`the-draft-opens-in-the-order-form`). The one thing the order table does
// not have: selection and bulk delete. Nothing expires, and an app pushing continuously fills this list far faster than
// a person finishes one, so pruning is load-bearing, not a convenience.
export function OrderDraftsPage() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { current } = useTeam();
  // A draft opens in the order FORM (a write route), so while the admin team monitors the team the list is read in
  // place: no ticks, no delete, no row that opens a form it cannot submit.
  const writable = canWrite(current);
  const navigate = useNavigate();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState<OrderDraft | null>(null);

  const teamId = current?.teamId;

  // A warehouse never has a draft — no summary, no marks and no filter bar for it, only the (empty) list.
  const warehouse = current?.teamType === TeamType.WAREHOUSE;

  // THE SEARCH AND THE SHOP (the-drafts-list-searches-and-filters-by-shop) — the order list's own two controls, kept in
  // the address under its parameter names (`q`, `shop`; a-lists-filters-live-in-the-url), so a refresh or Back from a
  // draft opens the same narrowed list. Both REACH THE SERVER: the list is paginated, and a client-side filter would narrow
  // the loaded page only while the pager and the summary still counted the whole set.
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [shopId, setShopId] = useUrlState("shop", 0n, idCodec);
  // A warehouse gets no bar, so nothing in its address may narrow what it is shown unseen.
  const filterable = !!current && !warehouse;
  // Typing waits as it does on the order list — one read once the typing stops, not one per letter. Settled by the
  // search box itself (SettledSearch, #501): a word is one read, and a key draws the box alone, never this page.
  const settledSearch = search.trim();
  const filters = {
    search: filterable ? settledSearch : "",
    shopId: filterable ? shopId : 0n,
  };

  // The summary cards follow the filters as the order list's do: the total and the ready count come off the filtered
  // list itself, and the oldest is the oldest of the filtered set.
  const query = useOrderDrafts({ teamId, page, pageSize, ...filters });
  const oldest = useOldestOrderDraft(teamId, filters);
  const remove = useDeleteOrderDrafts();

  const drafts = query.data?.drafts ?? [];
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending;
  const error = query.isError ? rpcError(query.error) : "";

  // Any filter change restarts at page 1: the page number belongs to the old result set, and page 4 of a narrower one is
  // usually empty — which reads as "nothing matched" when plenty did.
  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }

  // How many controls narrow the list — read off the live controls, so the bar's Clear appears the moment somebody types
  // instead of after the debounce; the phone's Filter button counts the same.
  const filterCount = [search.trim() !== "", shopId > 0n].filter(Boolean).length;

  function clearFilters() {
    refilter(() => {
      setSearch("");
      setShopId(0n);
    });
  }

  // The shop a draft was pushed for, and the person who wrote it — both real fields, both resolved in
  // one batched read each, like the order list does for its rows.
  //
  // The shop names come off the SAME two reads the bar's shop picker makes (its open shops, then its closed ones — every
  // shop of the team between them, ShopSelect `asFilter`), so the filter adds the screen one read, not two
  // (a-slice-fixes-the-speed-regression-it-caused). A warehouse has neither a bar nor a draft to name: no read.
  const openShops = useShopOptions({ teamId: teamId ?? 0n, status: "open", enabled: filterable });
  const closedShops = useShopOptions({ teamId: teamId ?? 0n, status: "closed", enabled: filterable });
  const shopOf = (id: bigint) =>
    openShops.data?.find((shop) => shop.id === id) ?? closedShops.data?.find((shop) => shop.id === id);
  const actors = useActors(drafts.map((d) => d.authorUserId));

  // The selection is held as ids rather than as a per-row flag so it survives a refetch — a delete
  // that reorders the page must not silently transfer a tick from one draft to another.
  const allOnPageSelected = drafts.length > 0 && drafts.every((d) => selected.has(d.id.toString()));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  }

  function toggleAllOnPage() {
    setSelected((prev) => {
      const next = new Set(prev);

      for (const draft of drafts) {
        const id = draft.id.toString();

        if (allOnPageSelected) {
          next.delete(id);
        } else {
          next.add(id);
        }
      }

      return next;
    });
  }

  async function deleteDrafts(ids: bigint[]) {
    if (!teamId) {
      return;
    }

    try {
      const res = await remove.mutateAsync({ teamId, draftIds: ids });

      setSelected((prev) => {
        const next = new Set(prev);

        for (const id of ids) {
          next.delete(id.toString());
        }

        return next;
      });
      toaster.create({
        type: "success",
        title: t("orderDrafts.deleted", { count: res.deleted }),
      });
    } catch (err) {
      toaster.create({ type: "error", title: rpcError(err) });
    }
  }

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("orderDrafts.title")}</Heading>
        <Text color="fg.muted" data-testid="order-drafts-no-team">
          {t("orderDrafts.selectTeamView")}
        </Text>
      </Stack>
    );
  }

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter">
      {/* ITS OWN TITLE, the subtitle under it (the-drafts-are-a-list-of-their-own) — no longer the order list's heading over
          a Drafts tab. */}
      <Flex align="flex-start" gap="card" wrap={isMobile ? "nowrap" : "wrap"}>
        <Stack gap="1" flex="1 1 16rem" minW="0">
          <Flex align="center" gap="2" wrap="wrap">
            <Heading size="md" data-testid="order-drafts-heading">
              {t("orderDrafts.title")}
            </Heading>
            <Badge colorPalette="brand">
              {current.teamName || t("orders.teamFallback", { id: current.teamId.toString() })}
            </Badge>
          </Flex>
          <Text color="fg.muted" fontSize="sm" data-testid="order-drafts-subtitle">
            {t("orderDrafts.intro")}
          </Text>
        </Stack>

        {/* ON A PHONE THE ACTIONS ARE ICONS, AND PAST TWO THEY FOLD INTO ⋯ (a-phone-header-action-is-an-icon) — labelled
            buttons wrapped onto rows of their own. The desktop keeps its labelled buttons. */}
        {!writable ? null : isMobile ? (
          <CompactActions
            menuLabel={t("orders.actions")}
            actions={[
              selected.size > 0 && {
                id: "delete",
                label: t("orderDrafts.deleteSelected", { count: selected.size }),
                icon: Trash2,
                danger: true,
                testId: "delete-selected-drafts",
                onClick: () => setConfirmOpen(true),
              },
            ]}
          />
        ) : (
          selected.size > 0 && (
            <Button
              size="xs"
              colorPalette="error"
              flexShrink={0}
              data-testid="delete-selected-drafts"
              onClick={() => setConfirmOpen(true)}
            >
              <Icon as={Trash2} boxSize="4" />
              {t("orderDrafts.deleteSelected", { count: selected.size })}
            </Button>
          )
        )}
      </Flex>

      {/* Under the title, as the order list keeps its summary — and, like it, controlling nothing. The cards come FIRST,
          the filter bar after them (owner, 2026-12-12: "change filter group after stat"). */}
      {!warehouse && !loading && (
        <DraftSummary total={totalItems} oldest={oldest.data} ready={query.data?.readyCount ?? 0} />
      )}

      {/* THE ORDER LIST'S FILTER BAR (the-drafts-list-searches-and-filters-by-shop) — its search box first, then its shop
          picker, both reused, never copied. Below the summary cards (the owner's order, 2026-12-12), right above the rows
          it narrows; the cards follow it all the same. A warehouse never has a draft, so it gets no bar. On a phone the
          search stays in the row and the shop moves into the bar's sheet behind Filter. */}
      {filterable && (
        <FilterBar active={filterCount > 0} count={filterCount} testId="order-drafts-filters" onClear={clearFilters}>
          <SettledSearch
            word={search}
            onSearch={(word) => refilter(() => setSearch(word))}
            placeholder={t("orderDrafts.searchPlaceholder")}
            testId="order-drafts-search"
          />

          {/* The team's shops, all by default — closed ones too, after the open, badged (report-filters-offer-closed-shops):
              a closed shop's drafts are still the team's to finish or clear. */}
          <FilterField testId="order-drafts-shop-filter">
            <ShopSelect
              asFilter
              teamId={current.teamId}
              value={shopId > 0n ? shopId : undefined}
              placeholder={t("orders.shopAll")}
              onChange={(id) => refilter(() => setShopId(id))}
            />
          </FilterField>
        </FilterBar>
      )}

      {error && (
        <Text color="error.fg" data-testid="order-drafts-error">
          {error}
        </Text>
      )}

      {/* The first load shows the table's shape and its rows fade in, once (motion-is-small-quick-and-shared). */}
      {loading ? (
        <ListSkeleton testId="order-drafts-loading" />
      ) : (
        <Box animationStyle="swap">
        <RefreshOverlay busy={query.isFetching && !query.isPending}>
          {/* A table scrolls inside its own box on a phone; the page never scrolls sideways. */}
          <Box overflowX="auto" w="full" maxW="full" minW="0">
            <Table.Root size="sm" data-testid="order-drafts-table">
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader width="1">
                    {writable && (
                    <Checkbox.Root
                      size="sm"
                      checked={allOnPageSelected}
                      onCheckedChange={toggleAllOnPage}
                      aria-label={t("orderDrafts.selectAll")}
                      data-testid="select-all-drafts"
                    >
                      <Checkbox.HiddenInput />
                      <Checkbox.Control />
                    </Checkbox.Root>
                    )}
                  </Table.ColumnHeader>
                  <Table.ColumnHeader>{t("orderDrafts.reference")}</Table.ColumnHeader>
                  {/* Where the order list has it — right after the reference (the-draft-list-is-the-drafts-tab). */}
                  <Table.ColumnHeader>{t("orders.receiptColumn")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("orders.shop")}</Table.ColumnHeader>
                  {/* "Dibuat", not the order list's "Dipesan" — nobody has ordered anything yet. */}
                  <Table.ColumnHeader>{t("orderDrafts.created")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("orderDrafts.updated")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("orderDrafts.lines")}</Table.ColumnHeader>
                  {/* No row has a button (#208): the column holds each row's ⋯, the one way into its menu. */}
                  <Table.ColumnHeader textAlign="end">{t("orders.actions")}</Table.ColumnHeader>
                </Table.Row>
              </Table.Header>

              <Table.Body>
                {drafts.map((d) => {
                  const gaps = draftGaps(d);
                  const author = personName(actors.data?.get(d.authorUserId.toString()));
                  // THE ROW'S MENU (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click):
                  // no button — a draft has no status steps — and *Lihat Detail* left it, since the row's click opens the
                  // draft. What remains is *Hapus Draf Pesanan*, risky, red; it asks first in the page's own dialog. The
                  // row's ⋯ opens it (a dropdown on a desktop, a sheet on a phone); a right-click opens nothing of ours.
                  const menuTitle = t("orderDrafts.rowMenuTitle", { ref: d.externalId || `#${d.id}` });
                  const menuItems: RowMenuItem[] = writable
                    ? [
                        {
                          id: "delete",
                          label: t("orderDrafts.deleteOneTitle"),
                          icon: Trash2,
                          danger: true,
                          testId: `draft-delete-${d.id}`,
                          onSelect: () => setDeleting(d),
                        },
                      ]
                    : [];

                  const row = (
                    <Table.Row
                      key={d.id.toString()}
                      cursor={writable ? "pointer" : undefined}
                      data-testid={`draft-row-${d.id}`}
                      onClick={writable ? () => navigate(`/orders/new?draft=${d.id}`) : undefined}
                    >
                      {/* ⚠ STOPS THE ROW'S NAVIGATE — ticking a box must not open the draft. */}
                      <Table.Cell onClick={(e) => e.stopPropagation()}>
                        {writable && (
                        <Checkbox.Root
                          size="sm"
                          checked={selected.has(d.id.toString())}
                          onCheckedChange={() => toggle(d.id.toString())}
                          aria-label={t("orderDrafts.selectOne", { id: d.id.toString() })}
                          data-testid={`select-draft-${d.id}`}
                        >
                          <Checkbox.HiddenInput />
                          <Checkbox.Control />
                        </Checkbox.Root>
                        )}
                      </Table.Cell>

                      {/* THE REFERENCE, and under it WHAT IS LEFT — where the order list puts the
                          stage. A draft has no stage; what somebody scanning forty of them decides on is
                          how much work each one still is. The first gap is named and the rest counted,
                          so the cell stays two lines; the full list is on the badge's title. */}
                      <Table.Cell data-testid={`open-draft-${d.id}`}>
                        <OrderRefCell
                          orderRefId={d.externalId}
                          statusBadge={
                            gaps.length === 0 ? (
                              <Badge colorPalette="success" size="sm" data-testid={`draft-ready-${d.id}`}>
                                {t("orderDrafts.ready")}
                              </Badge>
                            ) : (
                              <Badge
                                colorPalette="gray"
                                size="sm"
                                title={gaps.map((gap) => t(gap.key)).join(" · ")}
                                data-testid={`draft-gaps-${d.id}`}
                              >
                                {t(gaps[0]!.key)}
                                {gaps.length > 1 && ` +${gaps.length - 1}`}
                              </Badge>
                            )
                          }
                        />
                      </Table.Cell>

                      {/* THE DRAFT'S RESI (`receipt_code`, backlog #300 → #304) — the order list's own cell: copyable, the
                          courier's ↗ beside it when its courier has a tracking page, "—" when the draft has none. Both the
                          copy and the ↗ stop the row's click, so neither opens the draft. */}
                      <Table.Cell data-testid={`draft-receipt-${d.id}`}>
                        <ReceiptCell code={d.receiptCode} channelId={d.shipmentChannelId} />
                      </Table.Cell>

                      <Table.Cell>
                        <OwnerCell shop={d.shopId > 0n ? shopOf(d.shopId) : undefined} />
                      </Table.Cell>

                      <Table.Cell>
                        {/* `manual` is the build's form-made draft, not an app, so it names none
                            (the-draft-row-names-the-person-and-the-app). */}
                        <CreatedCell
                          unix={d.createdAtUnix}
                          by={author}
                          via={d.source === "manual" ? "" : d.source}
                          isOverride={d.isOverride}
                        />
                      </Table.Cell>

                      <Table.Cell>
                        <DateCell unix={d.updatedAtUnix} testId={`draft-updated-${d.id}`} />
                      </Table.Cell>

                      <Table.Cell>
                        {/* The line count only — a draft stores no mapping, so the list counts none
                            (the-drafts-list-counts-no-mapping). */}
                        <Text data-testid={`draft-lines-${d.id}`}>{d.itemCount}</Text>
                      </Table.Cell>

                      <Table.Cell textAlign="end">
                        {isMobile ? (
                          <RowMenuButton
                            title={menuTitle}
                            items={menuItems}
                            label={t("orders.actions")}
                            testId={`draft-actions-${d.id}`}
                            menuTestId={`draft-menu-${d.id}`}
                          />
                        ) : (
                          <RowMenuDots label={t("orders.actions")} testId={`draft-actions-${d.id}`} />
                        )}
                      </Table.Cell>
                    </Table.Row>
                  );

                  return isMobile ? (
                    row
                  ) : (
                    <RowMenu key={d.id.toString()} title={menuTitle} items={menuItems} testId={`draft-menu-${d.id}`}>
                      {row}
                    </RowMenu>
                  );
                })}
              </Table.Body>
            </Table.Root>
          </Box>
        </RefreshOverlay>
        </Box>
      )}

      {!loading && drafts.length === 0 && !error && (
        // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — nothing matches: the list's no-match state, whose
        // Clear Filters empties both controls and goes back to page 1; no filter at all: where drafts come from, as before.
        // Which of the two is decided by the answer on screen, not by the box (see `filtered` in useOrderDrafts).
        query.data?.filtered ? (
          <EmptyHint
            icon={SearchX}
            title={t("orderDrafts.noDraftsMatching")}
            description={t("emptyHint.noMatch")}
            action={
              <Button variant="outline" colorPalette="gray" data-testid="order-drafts-clear-filters" onClick={clearFilters}>
                {t("common.clearFilters")}
              </Button>
            }
            testId="order-drafts-empty"
          />
        ) : (
          <EmptyHint
            icon={FilePen}
            title={t("orderDrafts.noDrafts")}
            description={t("orderDrafts.noDraftsHint")}
            testId="order-drafts-empty"
          />
        )
      )}

      {!loading && (
        <Pagination
          count={totalItems}
          pageSize={pageSize}
          page={page}
          onPageChange={setPage}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageSizeChange={(n) => {
            setPageSize(n);
            setPage(1);
          }}
        />
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("orderDrafts.deleteTitle")}
        message={t("orderDrafts.deleteMessage", { count: selected.size })}
        confirmLabel={t("orderDrafts.deleteConfirm")}
        onConfirm={() => deleteDrafts([...selected].map((id) => BigInt(id)))}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => {
          if (!next) setDeleting(null);
        }}
        title={t("orderDrafts.deleteOneTitle")}
        message={t("orderDrafts.deleteOneMessage", { ref: deleting?.externalId ?? "" })}
        confirmLabel={t("orderDrafts.deleteConfirm")}
        onConfirm={async () => {
          if (deleting) await deleteDrafts([deleting.id]);
          setDeleting(null);
        }}
      />
    </Stack>
  );
}
