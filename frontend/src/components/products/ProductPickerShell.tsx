import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Circle,
  Flex,
  Icon,
  Input,
  InputGroup,
  Spinner,
  Grid,
  HStack,
  Stack,
  Table,
  Tabs,
  Text,
} from "@chakra-ui/react";
import { ListChecks, Package, Search, SearchX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { rpcError } from "../../api/clients";
import {
  productPickerSeedQuery,
  useProductPickerBadges,
  useProductPickerPage,
  useProductPickerSeed,
  useProductPickerTeamNames,
} from "../../features/products/pickerQueries";
import type { Product } from "../../gen/warehouse/product/v1/product_pb";
import { DialogSheet } from "../chrome/DialogSheet";
import { GrowingPager } from "../chrome/GrowingPager";
import { EmptyHint } from "../feedback/EmptyHint";
import { RefreshOverlay } from "../feedback/RefreshOverlay";
import { PRESSABLE } from "../../lib/motion";
import { ProductListItem, type ProductListItemProps } from "./ProductListItem";
import type { PickedProduct } from "./ProductSelect";
import { useIsMobile } from "../../layouts/shell";

// The DIALOG half of every product picker: the browse, the ticks, and the Confirm.
//
// It knows nothing about WHICH products it is showing. Four pickers sit on top of it, one per
// catalogue source, and the only thing they vary is a `load` function:
//
//                        product_service              inventory_service
//                        (a catalogue)                (one warehouse)
//     own                OwnProductPicker             OwnStockedProductPicker
//     all                AllProductPicker             AllStockedProductPicker
//
// This used to be ONE component with `catalogs`, `stockedOnly`, `teamId`-as-mode and `readyLens`
// interacting — `stockedOnly` silently switched off two of the others, and `stockWarehouseId` was
// required by a comment rather than by the type. The parts that are genuinely shared (ticks are a
// draft, a search is debounced, a page is ten rows) live here exactly once; the parts that differ
// are four small files where the difference is the whole file.

// PageFilter.limit is validated 1..200 — a dialog page stays small so the list never scrolls far.
export const PAGE_SIZE = 10;

// How many catalogue matches a search resolves before it is handed to inventory as a narrowing.
// Deliberately generous and deliberately FINITE: the request has a max_items, and a term matching
// more than this cannot be answered exactly — so the dialog says the search was capped rather than
// quietly answering about the first 200 products it happened to see.
export const SEARCH_RESOLVE_LIMIT = 200;

// What a picker emits for one product. ONE definition, used by both the page load and the seeded-id
// resolve — they used to build the snapshot inline and separately, which is how the cover could
// reach the caller from one path and not the other.
export function pickedOf(p: Product): PickedProduct {
  return {
    id: p.id,
    productCode: p.productCode,
    name: p.name,
    defaultImageUrl: p.defaultImageUrl,
    defaultImageThumbnailUrl: p.defaultImageThumbnailUrl,
  };
}

/** One page of results, as a picker's `load` answers it. */
export interface PickerPage {
  products: Product[];
  /** Total across every page, for the pager. */
  total: number;
  /** The search matched more than it could resolve — surfaced to the person, never swallowed. */
  capped?: boolean;
  /**
   * READY stock per product id, when the SOURCE already knows it.
   *
   * The stocked pickers fill this because the figure is the number their list was built from — asking
   * again would be a second answer to a settled question, and the two could disagree. The catalogue
   * pickers leave it undefined and use `loadBadges` instead.
   */
  ready?: Map<string, bigint>;
  /**
   * ONGOING per product id, when the source reads it with its page — the own-stocked picker does, as the restock's
   * column (bought and not yet accepted, every warehouse). Undefined: none read, the column says "—".
   */
  ongoing?: Map<string, bigint>;
}

/** The stock badges for a loaded page, for pickers whose source cannot supply them. */
export interface PickerBadges {
  ready?: Map<string, bigint>;
  ongoing?: Map<string, bigint>;
}

/**
 * One CATALOGUE the dialog can show, as a tab.
 *
 * Several sources become a tab strip, and the tab changes WHICH RPC runs — so the search and the
 * pager below always describe the catalogue named above them.
 *
 * ⚠ TICKS SURVIVE THE SWITCH, and that is the whole reason tabs live INSIDE this component rather
 * than as three sibling pickers a page arranges. A tick is a set of ids, not a filter over the loaded
 * page — the same property that already makes it survive paging and searching. Three separate pickers
 * would be three dialogs, and the selection would die every time somebody crossed a tab.
 */
export interface PickerSource {
  /** Stable identity — the tab's value, and the part of the load key that changes with it. */
  key: string;
  label: string;
  load: (args: { page: number; q: string }) => Promise<PickerPage>;
  loadBadges?: (products: Product[]) => Promise<PickerBadges>;
  /** Extra controls beside the search box, for THIS tab only. */
  filters?: ReactNode;
}

export interface ProductPickerShellProps {
  /**
   * The team the CALL is authorized as — a scope, not a filter. `<= 0n` renders the no-team state
   * rather than calling with a zero, because a missing team must never silently widen a browse.
   */
  scopeTeamId: bigint;
  /** Copy for the no-team state — the two catalogues word it differently. */
  noTeamMessage: string;
  /**
   * What the answer depends on — part of every read's cache key, and a change starts the browse over at page 1.
   *
   * ⚠ A KEY RATHER THAN THE FUNCTION'S IDENTITY, deliberately. `load` is a closure a variant rebuilds
   * every render, so keying on it would re-fetch forever; keying on nothing would serve one warehouse's
   * answer for another. The key is the variant stating what its answer actually depends on.
   */
  loadKey: string;
  /** The single source. Ignored when `sources` is given — the active tab supplies its own. */
  load?: (args: { page: number; q: string }) => Promise<PickerPage>;
  /** Fetch READY/ONGOING for the loaded page. Omitted when `load` already returned `ready`. */
  loadBadges?: (products: Product[]) => Promise<PickerBadges>;
  /** Extra controls beside the search box — the owner-team filter, on the all-teams picker. */
  filters?: ReactNode;
  /**
   * SEVERAL catalogues, as tabs. Supersedes `load`/`loadBadges`/`filters`, which then come from
   * whichever tab is active. One entry renders no tab strip — a single catalogue does not need a tab
   * announcing that it is the only one.
   */
  sources?: PickerSource[];
  /**
   * The rows ARE a warehouse's stock — the stocked pickers, whose list is what a building holds and carries READY with
   * it. Read always fresh (a stale shelf is not cosmetic, HARD RULE 10), where a catalogue page is a picker feed read
   * through `referenceQuery`. See features/products/pickerQueries.ts.
   */
  stocked?: boolean;
  /**
   * How a row is drawn.
   *
   * - `"list"` (default) — one tappable row per product, the stock figures riding as BADGES on
   *   `ProductListItem`. Compact, and right when the numbers are context for a name.
   * - `"table"` — product, on-the-way and ready as their own COLUMNS. Right when the numbers are
   *   what the decision rests on and rows get compared down a column, which is what buying is.
   *
   * ⚠ The two disagree about ZERO, deliberately. A badge reading "Ongoing 0" on every row is
   * noise, so the list hides it; a table cell left blank is a HOLE — it reads as "we did not check",
   * which is a different claim. So the table prints 0 and reserves "—" for genuinely unknown.
   */
  layout?: "list" | "table";
  /**
   * Each row's OWNING TEAM as a badge — default on. Off where every row is the caller's own (the own-stocked picker): a
   * badge naming your own team on every row says nothing, and its names are not read at all.
   */
  showTeam?: boolean;
  /**
   * The empty hint's title when nothing was searched — a variant's own words for "nothing here" (the own-stocked picker
   * says it is YOUR stock the building lacks). Defaults to the catalogue's, or the stocked pickers' building-wide one.
   */
  emptyTitle?: string;
  /** The ticked product ids. Re-seeds the draft every time the dialog opens. */
  value: bigint[];
  /** Applied on Confirm with the WHOLE ticked set. An empty array means "cleared" — a legitimate
   * outcome, not an invalid state. */
  onChange: (products: PickedProduct[]) => void;
  disabled?: boolean;
  /** Overrides the default trigger button. */
  trigger?: ReactNode;
}

// Stable empties, so a memo or effect keyed on them is not re-run by a fresh `[]` / `new Map()` each render.
const NO_PRODUCTS: Product[] = [];
const NO_FIGURES: Map<string, bigint> = new Map();

export function ProductPickerShell({
  scopeTeamId,
  noTeamMessage,
  loadKey,
  load,
  loadBadges,
  filters,
  sources,
  stocked = false,
  layout = "list",
  showTeam = true,
  emptyTitle,
  value,
  onChange,
  disabled,
  trigger,
}: ProductPickerShellProps) {
  const { t } = useTranslation();
  const client = useQueryClient();

  const [open, setOpen] = useState(false);
  // A drawer from the bottom on a phone, a dialog otherwise.
  const isMobile = useIsMobile();
  // A PHONE READS THE ROWS AS A LIST (owner, 2026-12-22) — the product at full width, its figures as badges under it;
  // the table's columns are for a desktop.
  const rowLayout = isMobile ? "list" : layout;

  // WHICH CATALOGUE the dialog is showing right now. Held as the source's key rather than an index,
  // so a source list that gains or loses a tab (Priority, once a team has the feature) cannot silently
  // change which tab is selected.
  const [tab, setTab] = useState<string>(sources?.[0]?.key ?? "");

  // The active source, falling back to the first — a `tab` naming a source that has since disappeared
  // must land somewhere real rather than rendering an empty dialog.
  const active = sources?.find((s) => s.key === tab) ?? sources?.[0];

  // One resolved set of behaviour, whether this picker has tabs or not, so everything below is
  // written once. `loadKey` gains the tab, which is what makes a tab change a different read and
  // start the paging over — the same as a changed warehouse.
  const activeLoad = active?.load ?? load;
  const activeLoadBadges = active?.loadBadges ?? loadBadges;
  const activeFilters = active?.filters ?? filters;
  const activeKey = active ? `${loadKey}:${active.key}` : loadKey;

  // The draft: ticked ids ONLY. Keeping ids (not a filter over the loaded page) is what lets a tick
  // survive paging and searching — page 2 replaces the rows, never `ticked`.
  const [ticked, setTicked] = useState<Set<string>>(new Set());

  // Everything we have ever seen: id -> its sku/name snapshot. Grows from every loaded page; it outlives paging,
  // searching, and closing, so a tick can always be emitted with real data once its product has been seen ONCE.
  const [known, setKnown] = useState<Map<string, PickedProduct>>(new Map());

  // The whole product behind each id seen, and READY as a stocked page brought it — what the picked window draws its rows
  // and figures from, for products no longer on the page.
  const [seen, setSeen] = useState<Map<string, Product>>(new Map());
  const [seenReady, setSeenReady] = useState<Map<string, bigint>>(new Map());
  const [seenOngoing, setSeenOngoing] = useState<Map<string, bigint>>(new Map());

  // THE PICKED WINDOW (owner, 2026-12-22) — *Lihat n Dipilih* opens what is ticked, to untick from.
  const [pickedOpen, setPickedOpen] = useState(false);

  const [input, setInput] = useState("");
  const [q, setQ] = useState("");

  // THE PAGE, held with the question it was turned on. Another tab, source or search term is a different list, so the
  // page is 1 again on the SAME render — derived, not reset by an effect a render late, which would first send a read
  // for page 4 of the new list.
  const [paged, setPaged] = useState({ question: "", page: 1 });
  const question = `${activeKey}|${q}`;
  const page = paged.question === question ? paged.page : 1;
  const setPage = (next: number) => setPaged({ question, page: next });

  // The seeded ids no page had shown when the dialog opened — captured AT OPEN, so the browse filling `known` while the
  // resolve is in flight does not change what it asks.
  const [seed, setSeed] = useState<bigint[]>([]);

  // THE ONE SCROLLER (owner). Held so a new page can be shown from its FIRST row — see below.
  const rowsRef = useRef<HTMLDivElement>(null);

  const noTeam = scopeTeamId <= 0n;
  // Only while open — a closed dialog costs nothing.
  const reading = open && !noTeam;

  // ── THE READS — through the query cache (features/products/pickerQueries.ts, #121) ─────────────────────────────
  //
  // The page: a catalogue page is a picker feed (referenceQuery — a reopened dialog draws it with no request), a
  // stocked page is stock (always fresh). A page turn or a new term keeps the rows on screen while the next answer
  // loads, under RefreshOverlay; another tab or source is a first load.
  const pageQuery = useProductPickerPage({
    scopeTeamId,
    source: activeKey,
    stocked,
    q,
    page,
    enabled: reading,
    load: activeLoad,
  });
  const pageData = pageQuery.data;
  const products = pageData?.products ?? NO_PRODUCTS;
  const totalItems = pageData?.total ?? 0;
  // Whether the last search matched more products than it could resolve — surfaced, never swallowed.
  const searchCapped = pageData?.capped === true;
  const loading = reading && activeLoad !== undefined && pageQuery.isPending;
  const error = pageQuery.isError ? rpcError(pageQuery.error) : "";

  // READY and ONGOING for the products ON THIS PAGE (owner) — for the pickers whose list did not carry them. A source
  // that already knows READY says so (`ready` on its page), and nothing asks again.
  const badgesQuery = useProductPickerBadges({
    scopeTeamId,
    source: activeKey,
    products,
    enabled: reading && pageData !== undefined && !pageData.ready,
    loadBadges: activeLoadBadges,
  });

  // productId -> READY at the picker's warehouse, and -> ONGOING across every warehouse. MAPS, not a lookup on the
  // product: 0n is falsy, so "has the id" is the only way to tell a real zero (→ "Out of stock") from unknown (→ no
  // badge). A source that knows READY brings it and no ONGOING; a source with neither the figure nor a badge reader
  // shows NONE — never the previous tab's figures beside a different catalogue's rows, which is the worst of the three
  // states. An empty map from the badge read is "the read failed or was never made": no badge, not a fabricated 0.
  const onHand = pageData?.ready ?? (activeLoadBadges ? (badgesQuery.data?.ready ?? NO_FIGURES) : NO_FIGURES);
  // A source that reads ONGOING with its page brings it too (the own-stocked picker).
  const ongoing =
    pageData?.ongoing ??
    (pageData?.ready || !activeLoadBadges ? NO_FIGURES : (badgesQuery.data?.ongoing ?? NO_FIGURES));

  // The owning team's NAME for the row badge, one batch per page — it never gates `loading`: rows draw with
  // ProductListItem's "Team #<id>" fallback and upgrade in place when the names land. No badge, no read.
  const teamsQuery = useProductPickerTeamNames({ products, enabled: reading && showTeam });
  const teamNameOf = (teamId: bigint) => teamsQuery.data?.[teamId.toString()]?.name;

  // A seeded id has no sku/name until its product is loaded. Resolved on open (ProductByIds, ONE call — whoever owns
  // them, so a cross-team tick resolves too), so a selection the user never scrolls to still Confirms with a real
  // snapshot instead of a blank one. An id that does not come back is preserved as a tick regardless (confirm()).
  const seedQuery = useProductPickerSeed({ scopeTeamId, ids: seed, enabled: reading });

  // Every product we render is one we can now describe — remember it for Confirm.
  useEffect(() => {
    if (!pageData) {
      return;
    }

    setKnown((prev) => {
      const next = new Map(prev);
      for (const p of pageData.products) {
        next.set(p.id.toString(), pickedOf(p));
      }

      return next;
    });
    setSeen((prev) => {
      const next = new Map(prev);
      for (const p of pageData.products) next.set(p.id.toString(), p);

      return next;
    });
    const ready = pageData.ready;
    if (ready) {
      setSeenReady((prev) => new Map([...prev, ...ready]));
    }
    const coming = pageData.ongoing;
    if (coming) {
      setSeenOngoing((prev) => new Map([...prev, ...coming]));
    }
  }, [pageData]);

  // A seeded tick resolved on open is a product seen too.
  useEffect(() => {
    const resolved = seedQuery.data;
    if (!resolved || resolved.length === 0) return;

    setSeen((prev) => {
      const next = new Map(prev);
      for (const p of resolved) next.set(p.id.toString(), p);

      return next;
    });
  }, [seedQuery.data]);

  // Server-side search, debounced, >= 2 characters — mirroring ProductSelect. Below the threshold the
  // term is dropped rather than sent, so the dialog falls back to BROWSING the catalogue (q: "")
  // instead of going blank: a picker with nothing in it is useless. A new term is a new question, so
  // the page goes back to 1 with it (`page` above).
  useEffect(() => {
    const term = input.trim();
    const effective = term.length >= 2 ? term : "";

    if (effective === q) {
      return;
    }

    const timer = setTimeout(() => setQ(effective), 250);

    return () => clearTimeout(timer);
  }, [input, q]);

  // A NEW SET OF ROWS IS SHOWN FROM ITS FIRST ROW.
  //
  // The rows scroll inside their own box now, and a browser preserves a container's scrollTop across a
  // content swap — so turning the page from halfway down page 1 opened page 2 halfway down, with rows
  // 1..n above the fold nobody had scrolled past. Reading a list from the middle looks like the list
  // starting there.
  //
  // Keyed on `products` rather than on page/q/tab: it is the arrival of the new rows that has to be
  // scrolled to the top, and one dependency covers a page turn, a search and a tab crossing alike. And
  // on `open`: a reopened dialog can draw the very rows it closed on, from the cache.
  useEffect(() => {
    rowsRef.current?.scrollTo({ top: 0 });
  }, [products, open]);

  // Opening re-seeds the draft from `value` and resets the browse — so a draft discarded by Cancel
  // never leaks into the next open.
  function handleOpenChange(next: boolean) {
    if (next) {
      if (disabled) {
        return;
      }

      setTicked(new Set(value.map((id) => id.toString())));
      setInput("");
      setQ("");
      setPaged({ question: "", page: 1 });
      setSeed(value.filter((id) => id > 0n && !known.has(id.toString())));
    }

    setPickedOpen(false);
    setOpen(next);
  }

  function toggle(id: bigint, checked: boolean) {
    const key = id.toString();

    setTicked((prev) => {
      const next = new Set(prev);

      if (checked) {
        next.add(key);
      } else {
        next.delete(key);
      }

      return next;
    });
  }

  const [confirming, setConfirming] = useState(false);

  // Confirm is ALWAYS available — including at zero ticks, which means "cleared". An id we never
  // managed to resolve is still emitted (id only): the caller asked for it, so dropping it here would
  // quietly delete their selection.
  //
  // It waits for the on-open resolve first. Without that, a click landing while those lookups are in
  // flight emits {sku:"", name:""} for ids that were ABOUT to resolve, and the caller cannot tell
  // that apart from a genuinely unresolvable one — so it overwrites a good snapshot with blanks,
  // decided purely by click timing. The wait is `fetchQuery` on the SAME entry, so it joins the request in flight
  // instead of sending a second; a failure is caught and the ticks go out id-only, so it always settles and the
  // button only shows a spinner while it lands.
  async function confirm() {
    let resolved: Product[] = seedQuery.data ?? [];

    if (!noTeam && seed.length > 0 && seedQuery.data === undefined) {
      setConfirming(true);

      try {
        resolved = await client.fetchQuery(productPickerSeedQuery(scopeTeamId, seed));
      } catch {
        // Deleted, or a scope that cannot see them. The ticks survive; only their labels are unknown.
        resolved = [];
      } finally {
        setConfirming(false);
      }
    }

    const lookup = new Map(known);
    for (const p of resolved) {
      lookup.set(p.id.toString(), pickedOf(p));
    }

    const picked = [...ticked].map(
      (key) => lookup.get(key) ?? { id: BigInt(key), productCode: "", name: "" },
    );

    onChange(picked);
    setOpen(false);
  }

  const count = ticked.size;

  // THE SEARCH CARRIES ITS ICON (owner, 2026-12-22) — a magnifier at its start, as every search box.
  const search = (
    <InputGroup startElement={<Icon as={Search} boxSize="4" />}>
      <Input
        placeholder={t("products.searchPlaceholder")}
        value={input}
        disabled={noTeam}
        data-testid="product-picker-search"
        onChange={(e) => setInput(e.target.value)}
      />
    </InputGroup>
  );

  // ON A PHONE THE ROWS HAVE NO BOX, so the search says what a tap does (owner, 2026-12-22).
  const searchBlock = isMobile ? (
    <Stack gap="1.5">
      {search}
      <Text fontSize="xs" color="fg.muted" data-testid="product-picker-tap-hint">
        {t("productPicker.tapToAdd")}
      </Text>
    </Stack>
  ) : (
    search
  );

  // ⚠ `.has()` then `.get()`, never `.get() ?? undefined`. 0n is a REAL answer ("out of stock") and a
  // missing entry is "we did not manage to ask", and both layouts below render those two
  // differently. Collapsing them is how a failed read starts reading as an empty shelf.
  const readyOf = (key: string) => (onHand.has(key) ? onHand.get(key) : undefined);
  const ongoingOf = (key: string) => (ongoing.has(key) ? ongoing.get(key) : undefined);

  // ── THE PICKED WINDOW'S ROWS — every tick, the product seen behind it, else its snapshot, else its id ────────────
  const pickedRows: RowProduct[] = [...ticked].map(
    (key) => seen.get(key) ?? known.get(key) ?? { id: BigInt(key), productCode: "", name: "" },
  );
  const pickedProducts = [...ticked].flatMap((key) => {
    const p = seen.get(key);
    return p ? [p] : [];
  });
  // Their figures, asked while the window is open — a tick from another page has none on this one.
  const pickedBadges = useProductPickerBadges({
    scopeTeamId,
    source: `${activeKey}:picked`,
    products: pickedProducts,
    enabled: pickedOpen && !noTeam,
    loadBadges: activeLoadBadges,
  });
  const pickedTeams = useProductPickerTeamNames({ products: pickedProducts, enabled: pickedOpen && showTeam });
  const pickedReady = activeLoadBadges ? (pickedBadges.data?.ready ?? NO_FIGURES) : seenReady;
  const pickedOngoing = activeLoadBadges ? (pickedBadges.data?.ongoing ?? NO_FIGURES) : seenOngoing;

  const rows = (
    <PickerRows
      layout={rowLayout}
      phone={isMobile}
      showTeam={showTeam}
      products={products}
      checkedOf={(key) => ticked.has(key)}
      onToggle={toggle}
      readyOf={readyOf}
      ongoingOf={ongoingOf}
      teamNameOf={(p) => (p.teamId !== undefined ? teamNameOf(p.teamId) : undefined)}
      testId="product-picker"
    />
  );

  // ── THE OVERFLOW RULE: ONLY THE TABLE SCROLLS (owner) ──────────────────────────────────────
  // The dialog is a fixed PANEL, and the rows are the one thing inside it that moves:
  //
  //   ┌ header ─────────────────────────┐  pinned
  //   │ tabs · [team ▾][search] · notes │  pinned — a filter you cannot see cannot be cleared
  //   │ ╭ rows ───────────────── ▲ ╮    │  THE ONLY SCROLLER, both axes
  //   │ ╰──────────────────────── ╯    │
  //   │ ‹ [3] ›                         │  pinned — paging never means scrolling first
  //   └ Cancel  Confirm ────────────────┘  pinned
  //
  // `scrollBehavior="inside"` alone gave the whole Body one scrollbar, which scrolled the search
  // box, the tab strip and the pager away with the rows: refining a search meant scrolling back
  // up to find the box, and turning a page meant scrolling down to find the pager.
  //
  // The height is CONSTANT rather than fitted to the rows, and that is the deliberate half. A page
  // holds ten rows and the last page holds however many are left, so a fitted dialog changed
  // height on the page turn — the footer, and the Confirm button in it, moving out from under the
  // cursor that had just clicked Next. A browse surface that keeps its shape is worth the empty
  // space a two-row catalogue leaves.
  //
  // ON A PHONE, A DRAWER FROM THE BOTTOM (owner, 2026-12-22) — the same panel at 88% of the screen, and no Batal at its
  // foot: the × at its top is the way out.
  const body = (
    <Stack gap="card" flex="1" minH="0">
      {/* THE CATALOGUE TABS. The tab changes WHICH RPC runs, so the search and the pager
          below always describe the catalogue named above them — and the ticks cross with
          you (see PickerSource).

          One source renders no strip: a tab announcing that it is the only tab is chrome
          that says nothing. */}
      {sources && sources.length > 1 && (
        <Tabs.Root value={tab} onValueChange={(e) => setTab(e.value)}>
          <Tabs.List>
            {sources.map((s) => (
              <Tabs.Trigger key={s.key} value={s.key} data-testid={`product-picker-tab-${s.key}`}>
                {s.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </Tabs.Root>
      )}

      {/* THE FILTER ROW — ONE THIRD to the filter, TWO THIRDS to the search (owner). Today only AllProductPicker brings
          a filter, and this is its row: narrow by WHO owns it, narrow by WHAT it is called. Not equal halves — the search
          is typed on nearly every visit, the filter an occasional narrowing. One column below `sm`, where a third of a
          phone is not a usable select. */}
      {activeFilters ? (
        <Grid templateColumns={{ base: "1fr", sm: "1fr 2fr" }} gap="card">
          <Box data-testid="product-picker-filters">{activeFilters}</Box>
          {searchBlock}
        </Grid>
      ) : (
        searchBlock
      )}

      {/* A search that matched more than it could resolve says so. The alternative is a
          dialog that quietly answers about the first 200 products it happened to see and
          looks, to the person searching, exactly like "we do not stock that". */}
      {searchCapped && (
        <Text fontSize="xs" color="warning.fg" data-testid="product-picker-search-capped">
          {t("productPicker.searchCapped", { limit: SEARCH_RESOLVE_LIMIT })}
        </Text>
      )}

      {noTeam ? (
        <Text color="fg.muted" data-testid="product-picker-no-team">
          {noTeamMessage}
        </Text>
      ) : (
        <>
          {/* THE SCROLLER. Every state the browse can be in lives inside it — rows, the
              spinner, the empty line, an error — so the box keeps its place in the layout
              whichever one is showing, and the pager below never moves. */}
          <Box
            ref={rowsRef}
            flex="1"
            minH="0"
            overflowX="auto"
            // The gap between the rows and the bar, and the reserved gutter that stops the
            // list shifting when a search narrows it — see `scrollList` in theme.ts.
            layerStyle="scrollList"
            // ⚠ THE BAR RIDES THE PANEL'S EDGE (owner). The scroller is pulled OUT through the
            // panel's 24px padding — a dialog's and a drawer's alike — and given the same amount back
            // as its own padding: the scrollbar lands on the panel's right edge while every row stays
            // exactly where it was.
            me="-6"
            pe="6"
            data-testid="product-picker-scroll"
          >
            {error && (
              <Text color="error.fg" data-testid="product-picker-error">
                {error}
              </Text>
            )}

            {loading && <Spinner colorPalette="brand" />}

            {/* NOTHING HERE IS THE EMPTY HINT (owner, 2026-12-22; an-empty-list-shows-a-hint) — no match for
                a search, or a catalogue with nothing in it, each with its icon. */}
            {!loading && !error && products.length === 0 && (
              <EmptyHint
                size="sm"
                icon={q ? SearchX : Package}
                title={
                  q
                    ? t("products.empty")
                    : (emptyTitle ?? t(stocked ? "productPicker.emptyStockedTitle" : "productPicker.emptyTitle"))
                }
                description={
                  q ? t("productPicker.noMatchHint") : t(stocked ? "productPicker.emptyStockedHint" : "productPicker.emptyHint")
                }
                testId="product-picker-empty"
              />
            )}

            {/* KEPT ROWS SAY SO (HARD RULE 10): a page turn or a new term keeps the last answer on screen while the
                next one loads, dimmed under the bar once the wait passes 150ms and unclickable meanwhile — a tick
                landing on the old row 3 would tick whatever row 3 turns out to be. */}
            {!loading && !error && products.length > 0 && (
              <RefreshOverlay busy={pageQuery.isFetching && !pageQuery.isPending}>{rows}</RefreshOverlay>
            )}
          </Box>

          {/* EVERY PAGE NUMBERED, 1 2 3 … n — the read gives its total, so every page is known (owner,
              2026-12-22; 🔄 a-dialog-pager-is-one-number, ‹ [2] ›). One page whole: no pager. */}
          <GrowingPager
            page={page}
            onPageChange={setPage}
            // Unknown while the page is still answering — a kept page says nothing about the next one.
            hasNext={pageQuery.isFetching || loading ? undefined : page * PAGE_SIZE < totalItems}
            total={pageData ? totalItems : undefined}
            resetKey={`${activeKey}:${q}`}
            pageSize={PAGE_SIZE}
            testId="product-picker-pager"
          />
        </>
      )}
    </Stack>
  );

  // LIHAT n DIPILIH SITS ON THE LEFT, AWAY FROM THE OTHER TWO (owner, 2026-12-22 — it was Kosongkan). It opens the ticks
  // as rows, whichever page they were ticked on — including a seeded id this scope cannot show at all — to untick from,
  // or Reset them all; the picker's ticks change only on its Ubah.
  const footer = (
    <>
      {/* ON A PHONE THE TWO SHARE THE FOOT'S WIDTH (owner, 2026-12-22) — half each, under the thumb; Lihat n Dipilih
          outlined there, so half the foot reads as a button and not as loose words. */}
      <Button
        variant={isMobile ? "outline" : "ghost"}
        flex={isMobile ? "1" : undefined}
        disabled={count === 0}
        data-testid="product-picker-view-picked"
        onClick={() => setPickedOpen(true)}
      >
        <Icon as={ListChecks} boxSize="4" />
        {t("productPicker.viewPicked", { count })}
      </Button>

      <Flex gap="3" flex={isMobile ? "1" : undefined}>
        {/* No Batal on a phone's drawer (owner, 2026-12-22) — its × is the way out. */}
        {!isMobile && (
          <Button variant="outline" data-testid="product-picker-cancel" onClick={() => handleOpenChange(false)}>
            {t("common.cancel")}
          </Button>
        )}

        {/* Never disabled by `count` — confirming zero ticks is how a selection gets cleared.
            `confirming` only shows a spinner while the on-open resolve lands: that always
            settles, so it cannot become the dead end this component was rolled back for once
            already. */}
        {/* TAMBAHKAN n — the count in a circle on the button (owner, 2026-12-22). */}
        <Button
          colorPalette="brand"
          flex={isMobile ? "1" : undefined}
          onClick={() => void confirm()}
          loading={confirming}
          data-testid="product-picker-confirm"
        >
          {t("productPicker.add")}
          <Circle
            size="5"
            bg="brand.contrast"
            color="brand.solid"
            fontSize="xs"
            fontWeight="bold"
            data-testid="product-picker-confirm-count"
          >
            {count}
          </Circle>
        </Button>
      </Flex>
    </>
  );

  return (
    <DialogSheet
      sheet={isMobile}
      open={open}
      onOpenChange={handleOpenChange}
      trigger={trigger ?? <Button variant="outline" disabled={disabled}>{t("productPicker.trigger")}</Button>}
      triggerTestId="product-picker-trigger"
      title={t("productPicker.title")}
      // A row carries a lot now — cover, name, SKU, team, and two stock badges — and at `md` the name
      // was the only part that could give way, so it clipped while the badges kept their width.
      size="xl"
      // `min()` and not a bare `dvh`: tall enough for a full page of ten on a laptop, and never
      // taller than the viewport, where `dvh` is also what survives the address bar sliding away mid-scroll.
      height="min(88dvh, 48rem)"
      sheetHeight="88dvh"
      contentTestId="product-picker-dialog"
      // The body itself must NOT scroll — it only divides its height between the pinned chrome and the rows box.
      // `minH="0"` is what allows that box to be shorter than its content; without it a flex child refuses to shrink
      // below its intrinsic height and the overflow pops back out to the body, which is the bug this whole layout is about.
      body={body}
      bodyProps={{ display: "flex", flexDirection: "column", minH: "0", overflow: "hidden" }}
      bodyTestId="product-picker-body"
      footer={footer}
      footerProps={{ justifyContent: "space-between", gap: "3" }}
    >
      {/* Mounted only while open, so each opening starts on every tick. */}
      {pickedOpen && (
        <PickedDialog
          open
          sheet={isMobile}
          onClose={() => setPickedOpen(false)}
          rows={pickedRows}
          layout={rowLayout}
          showTeam={showTeam}
          readyOf={(key) => (pickedReady.has(key) ? pickedReady.get(key) : undefined)}
          ongoingOf={(key) => (pickedOngoing.has(key) ? pickedOngoing.get(key) : undefined)}
          teamNameOf={(p) => (p.teamId !== undefined ? pickedTeams.data?.[p.teamId.toString()]?.name : undefined)}
          onApply={(kept) => setTicked(new Set(kept))}
        />
      )}
    </DialogSheet>
  );
}

/**
 * A PHONE ROW'S FIGURES, under its SKU — the ready stock always (*Stok habis* at none: out of stock is the case worth
 * seeing), what is ongoing only when some is coming. Nothing while neither is known.
 */
function PhoneFigures({ id, ready, ongoing }: { id: bigint; ready: bigint | undefined; ongoing: bigint | undefined }) {
  const { t } = useTranslation();
  const coming = ongoing !== undefined && ongoing > 0n;
  if (ready === undefined && !coming) return null;

  return (
    <HStack gap="1.5" wrap="wrap">
      {ready !== undefined && (
        <Badge size="sm" colorPalette={ready > 0n ? "success" : "error"} data-testid={`product-list-item-stock-${id}`}>
          {ready > 0n ? t("productPicker.stockLeft", { n: ready.toString() }) : t("productListItem.outOfStock")}
        </Badge>
      )}
      {coming && (
        <Badge size="sm" colorPalette="info" variant="subtle" data-testid={`product-list-item-ongoing-${id}`}>
          {t("productPicker.ongoingBadge", { n: ongoing.toString() })}
        </Badge>
      )}
    </HStack>
  );
}

/** A row's product — whatever is known of it: the whole product, its snapshot, or its id alone. */
type RowProduct = ProductListItemProps["product"] & { id: bigint };

// A column of numbers, right-aligned so the digits line up down the page — and an em dash for
// unknown, which is a different claim from 0.
const figure = (n: bigint | undefined) => (n === undefined ? "—" : n.toString());

/**
 * THE ROWS — the browse's page, and the picked window's ticks, drawn alike. The SKU copies on a click (owner, 2026-12-22),
 * which neither ticks the row nor opens anything.
 */
function PickerRows({
  layout,
  phone = false,
  showTeam = true,
  products,
  checkedOf,
  onToggle,
  readyOf,
  ongoingOf,
  teamNameOf,
  testId,
}: {
  layout: "list" | "table";
  /** A phone: no team badge, and the figures under the SKU in the picker's own words. */
  phone?: boolean;
  /** The owning team's badge — never on a phone, and never where every row is the caller's own. */
  showTeam?: boolean;
  products: RowProduct[];
  checkedOf: (key: string) => boolean;
  onToggle: (id: bigint, checked: boolean) => void;
  readyOf: (key: string) => bigint | undefined;
  ongoingOf: (key: string) => bigint | undefined;
  teamNameOf: (p: RowProduct) => string | undefined;
  /** `<testId>-list`, `<testId>-option-<id>`, `<testId>-ongoing-<id>`, `<testId>-ready-<id>`. */
  testId: string;
}) {
  const { t } = useTranslation();

  if (layout === "list") {
    return (
      <Stack gap={phone ? "2" : "1"} data-testid={`${testId}-list`}>
        {products.map((p) => {
          const key = p.id.toString();
          const checked = checkedOf(key);

          return (
            <Checkbox.Root
              key={key}
              checked={checked}
              onCheckedChange={(e) => onToggle(p.id, !!e.checked)}
              data-testid={`${testId}-option-${p.id}`}
              w="full"
              {...(phone
                ? {
                    // ON A PHONE NO BOX — the ROW is what is picked (owner, 2026-12-22): a bordered block a tap picks,
                    // lit in the main tone while picked, as a phone's picked restock card. Still a checkbox to a screen
                    // reader and the keyboard: the hidden input stays.
                    px: "3",
                    py: "2.5",
                    borderWidth: "1px",
                    borderRadius: "md",
                    "data-picked": checked || undefined,
                    ...PRESSABLE,
                    // Over PRESSABLE's grey: a phone keeps the hover of the last touch, which would hide the colour.
                    ...(checked
                      ? { bg: "brand.subtle", borderColor: "brand.solid", _hover: { bg: "brand.subtle" }, _active: { bg: "brand.subtle", scale: "0.99" } }
                      : {}),
                  }
                : { px: "2", py: "1", borderRadius: "md", cursor: "pointer", _hover: { bg: "bg.subtle" } })}
            >
              {/* Checkbox.Root is the row's <label>, so the WHOLE row toggles; the Control LEADS the
                  row rather than trailing it (#110 review): ticking down a list is a vertical scan of
                  the boxes, and a box parked after each product's name lands somewhere different on
                  every row. */}
              <Checkbox.HiddenInput />
              <Flex align="center" gap="card" w="full">
                {!phone && <Checkbox.Control flexShrink={0} />}
                {/* ON A PHONE (owner, 2026-12-22): no team badge, and the figures UNDER THE SKU — *Stok habis* or
                    *Sisa stok n*, and *Ongoing n* when some is coming — so the name keeps the row's width. */}
                <ProductListItem
                  product={p}
                  stock={phone ? undefined : readyOf(key)}
                  ongoing={phone ? undefined : ongoingOf(key)}
                  teamName={teamNameOf(p)}
                  showTeam={showTeam && !phone}
                  below={phone ? <PhoneFigures id={p.id} ready={readyOf(key)} ongoing={ongoingOf(key)} /> : undefined}
                  productCodeCopyable
                />
              </Flex>
            </Checkbox.Root>
          );
        })}
      </Stack>
    );
  }

  // THE TABLE LAYOUT — product, ongoing, ready (owner).
  //
  // The two figures stop being decoration on a name and become COLUMNS, because that is how the
  // decision is actually made: buying scans down "what is already coming" and "what is already
  // here", comparing rows against each other rather than reading each row on its own.
  //
  // ⚠ A <label> cannot wrap a <tr>, so the whole-row-toggles behaviour the list layout gets for free
  // has to be wired by hand — see the row's onClick. The checkbox stays a real, focusable control so
  // keyboard use is unaffected.
  // The header rides along at the top of the rows box as it scrolls. A column of bare numbers whose
  // heading has scrolled away is two columns that cannot be told apart — and "ongoing" and "ready"
  // are exactly the pair that must never be confused for one another.
  //
  // ⚠ ON THE CELLS, not on `Table.Header`. A sticky `<thead>` is honoured unevenly, and the background
  // has to be painted by whatever is sticky or the rows show through it as they pass under.
  const stickyHead = { position: "sticky", top: "0", zIndex: 1, bg: "bg.panel" } as const;

  return (
    // No scroller of its own — the box around it owns BOTH axes, so the horizontal bar sits at the bottom
    // of the visible rows instead of at the bottom of a table that is mostly below the fold.
    <Box>
      <Table.Root size="sm" data-testid={`${testId}-list`}>
        <Table.Header>
          <Table.Row>
            {/* The tick column carries no label — the checkbox says what it is. */}
            <Table.ColumnHeader w="0" {...stickyHead} />
            <Table.ColumnHeader {...stickyHead}>{t("productPicker.colProduct")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end" {...stickyHead}>{t("productPicker.colOngoing")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end" {...stickyHead}>{t("productPicker.colReady")}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>

        <Table.Body>
          {products.map((p) => {
            const key = p.id.toString();
            const checked = checkedOf(key);

            return (
              <Table.Row
                key={key}
                data-testid={`${testId}-option-${p.id}`}
                cursor="pointer"
                _hover={{ bg: "bg.subtle" }}
                onClick={(e) => {
                  // The checkbox already toggles on its own click. Without this guard the two fire
                  // in the same gesture and cancel out, so ticking a row by its box does nothing —
                  // a bug that looks like a broken checkbox rather than a duplicated handler.
                  if ((e.target as HTMLElement).closest("[data-scope='checkbox']")) {
                    return;
                  }

                  onToggle(p.id, !checked);
                }}
              >
                <Table.Cell>
                  <Checkbox.Root
                    checked={checked}
                    onCheckedChange={(e) => onToggle(p.id, !!e.checked)}
                    aria-label={p.name || p.productCode || key}
                  >
                    <Checkbox.HiddenInput />
                    <Checkbox.Control />
                  </Checkbox.Root>
                </Table.Cell>

                {/* No `stock`/`ongoing` passed: they have their own columns now, and the badges
                    would say the same thing twice on one row. */}
                <Table.Cell>
                  <ProductListItem product={p} teamName={teamNameOf(p)} showTeam={showTeam} productCodeCopyable />
                </Table.Cell>

                <Table.Cell textAlign="end" data-testid={`${testId}-ongoing-${p.id}`}>
                  {figure(ongoingOf(key))}
                </Table.Cell>

                <Table.Cell textAlign="end" data-testid={`${testId}-ready-${p.id}`}>
                  {figure(readyOf(key))}
                </Table.Cell>
              </Table.Row>
            );
          })}
        </Table.Body>
      </Table.Root>
    </Box>
  );
}

/**
 * THE PICKED WINDOW (owner, 2026-12-22) — what *Lihat n Dipilih* opens: every ticked product, the browse's rows without
 * its search and its pager, as tall as they are. A product unticked here leaves the picker's ticks when **Ubah** is
 * pressed; with nothing unticked the button is **OK** and only closes. **Reset** unticks them all, here, for Ubah to apply.
 */
function PickedDialog({
  open,
  sheet,
  onClose,
  rows,
  layout,
  showTeam,
  readyOf,
  ongoingOf,
  teamNameOf,
  onApply,
}: {
  open: boolean;
  /** A drawer from the bottom — on a phone, as the picker itself. */
  sheet: boolean;
  onClose: () => void;
  rows: RowProduct[];
  layout: "list" | "table";
  showTeam: boolean;
  readyOf: (key: string) => bigint | undefined;
  ongoingOf: (key: string) => bigint | undefined;
  teamNameOf: (p: RowProduct) => string | undefined;
  onApply: (kept: Set<string>) => void;
}) {
  const { t } = useTranslation();
  // Mounted afresh each time it opens (its key), so it starts on every tick.
  const [kept, setKept] = useState<Set<string>>(() => new Set(rows.map((r) => r.id.toString())));
  const changed = kept.size !== rows.length;

  function toggle(id: bigint, checked: boolean) {
    setKept((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id.toString());
      else next.delete(id.toString());

      return next;
    });
  }

  // NO FIXED HEIGHT — as tall as its rows, the body scrolling only past the window's own height; a drawer on a phone.
  return (
    <DialogSheet
      sheet={sheet}
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t("productPicker.pickedTitle", { count: rows.length })}
      size="lg"
      contentTestId="product-picker-picked-dialog"
      body={
        <PickerRows
          layout={layout}
          phone={sheet}
          showTeam={showTeam}
          products={rows}
          checkedOf={(key) => kept.has(key)}
          onToggle={toggle}
          readyOf={readyOf}
          ongoingOf={ongoingOf}
          teamNameOf={teamNameOf}
          testId="product-picker-picked"
        />
      }
      footer={
        <>
          {/* On a phone the two share the foot's width, Reset outlined — as the picker's own foot; on a desktop Reset sits
              just left of OK, the two together at the foot's end (owner, 2026-12-22). */}
          <Button
            variant={sheet ? "outline" : "ghost"}
            flex={sheet ? "1" : undefined}
            disabled={kept.size === 0}
            data-testid="product-picker-picked-reset"
            onClick={() => setKept(new Set())}
          >
            {t("common.reset")}
          </Button>

          <Button
            colorPalette="brand"
            flex={sheet ? "1" : undefined}
            data-testid="product-picker-picked-apply"
            onClick={() => {
              if (changed) onApply(kept);
              onClose();
            }}
          >
            {changed ? t("productPicker.pickedApply") : t("productPicker.pickedOk")}
          </Button>
        </>
      }
      footerProps={{ justifyContent: sheet ? "space-between" : "flex-end", gap: "3" }}
    />
  );
}
