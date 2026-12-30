import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Avatar,
  Box,
  CloseButton,
  Dialog,
  Drawer,
  Flex,
  Icon,
  IconButton,
  Input,
  InputGroup,
  Kbd,
  Portal,
  SimpleGrid,
  Spinner,
  Stack,
  Tabs,
  Text,
} from "@chakra-ui/react";
import { Check, ChevronsUpDown, Search, SearchX, Users, X } from "lucide-react";
import { teamTypeAvatar, teamTypeKey, teamTypeLabel } from "../components/badges/TeamTypeBadge";
import { FilterChips } from "../components/chrome/FilterChips";
import { GrowingPager } from "../components/chrome/GrowingPager";
import { TeamItem } from "../components/entity/TeamItem";
import { EmptyHint } from "../components/feedback/EmptyHint";
import { useAuth } from "../features/auth/AuthContext";
import { useTeam } from "../features/team/TeamContext";
import { useTeamSearch } from "../features/teams/queries";
import type { TeamType } from "../gen/warehouse/team/v1/team_pb";
import { useDebounced } from "../lib/useDebounced";
import {
  allCount,
  allView,
  EVERY_TYPE,
  mineView,
  MONITORED_TYPES,
  parseRecent,
  recentKey,
  recentToShow,
  serializeRecent,
  TEAMS_PER_PAGE,
  withPick,
  type Chip,
  type Group,
  type Pages,
  type Reach,
  type SwitchTeam,
} from "./teamSwitcherModel";

// TeamSwitcher is the shell's current-team control — the WORKSPACE, in the owner's word: a card showing the active team
// (colour keyed to its type) that opens the teams to switch to. THE CURRENT TEAM IS THE SCOPE, so switching re-scopes the
// whole app. Collapsed, the trigger shrinks to just the colour chip; on the phone it is the tab bar's bubble.
//
// WHERE IT OPENS (owner, `the-workspace-is-a-window-in-the-middle` — *"when there many team, its chaos, hard to find
// team"*, then *"C"*):
//
//   | panel    | who                                   | it opens as                                                   |
//   | -------- | ------------------------------------- | ------------------------------------------------------------- |
//   | "window" | the desktop sidebar, open or collapsed | *Ganti Tim*, a window in the middle over the dimmed page — and |
//   |          |                                       | **Ctrl K** opens it from anywhere                             |
//   | "drawer" | the phone (the default)               | a drawer from the bottom, 75% of the screen, where the thumb  |
//   |          |                                       | is (`the-phone-opens-its-panels-from-the-bottom`)             |
//
//   ┌ Ganti Tim ────────────────────────────────────────── × ┐
//   │ Tim saya · 2   Semua tim · 124      (Root, the Administrator and the admin team only)
//   │ [⌕ Cari tim…                                   Ctrl K ] │   the cursor already in it
//   │ (Semua 24) (Warehouse 5) (Selling 19)                    │   a chip per type the tab holds
//   │ Terakhir dipakai                                         │   the last 4 picks — not while searching or a chip is on
//   │  TM Toko Melati ✓   GP Gudang Pusat    TK Toko Kamboja    │
//   │ Warehouse · 5                                    ‹ [1] › │   a group per type, A–Z, three to a row, 12 a page,
//   │  GB Gudang Blitar   GC Gudang Cabang   GM Gudang Malang   │   its own pager on its heading
//   └──────────────────────────────────────────────────────────┘
//
// Root and the Administrator reach every team, and the admin team READS every warehouse and selling team
// (the-switcher-offers-every-team, the-admin-team-monitors-read-only): they get two tabs, *Tim saya* and *Semua tim* —
// every team they are not in, searched on the SERVER, one read per type. The search, the chips and the groups work on
// the open tab, and EACH TYPE GROUP PAGES ON ITS OWN, 12 teams a page, ‹ [n] › at its heading's end (follow-up 2):
// *Tim saya* in the browser, *Semua tim* a server page per step. Picking a team from *Semua tim* acts there under a strip
// (a-non-member-root-acts-under-a-strip) — or reads it, for the admin team. No "not a member" badge: the tab says it
// (the-workspace-searches-one-section's badge row). Everyone else sees their own teams, searched in the browser.
//
// A pick is unchanged: the app reloads into that team and lands on Beranda (TeamContext.selectTeam, kept in #178).
export function TeamSwitcher({
  collapsed,
  panel = "drawer",
  bubble = false,
}: {
  collapsed?: boolean;
  panel?: "drawer" | "window";
  /**
   * The phone's use (`the-workspace-is-the-tab-bars-centre`): the trigger is a big round bubble of the team's avatar,
   * raised out of the middle of the tab bar, where the thumb is.
   */
  bubble?: boolean;
}) {
  const { t } = useTranslation();
  const { identity } = useAuth();
  const { teams, current, platformRole, monitorRole, selectTeam } = useTeam();
  const asWindow = panel === "window";

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("mine");
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<Chip>("all");
  // The page each type group is on (follow-up 2: each type group pages on its own) — on either tab; a search, a chip or a
  // tab change takes every group back to page 1 (⚠ my spec).
  const [pages, setPages] = useState<Pages>({});
  // The row ↑ ↓ light, in reading order; -1 is none.
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<SwitchTeam[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [windowEl, setWindowEl] = useState<HTMLDivElement | null>(null);
  const held = useHeldHeight(windowEl, open);

  // Root and the Administrator reach every team; the admin team reads every warehouse and selling team
  // (the-switcher-offers-every-team). Root's reach wins when somebody holds both.
  const reach: Reach = platformRole !== undefined ? "every" : monitorRole !== undefined ? "monitor" : "none";
  const everyType = reach === "monitor" ? MONITORED_TYPES : EVERY_TYPE;
  const members: SwitchTeam[] = teams.map((team) => ({
    id: team.teamId,
    name: team.teamName || `Team #${team.teamId}`,
    type: team.teamType,
    imageUrl: team.imageUrl,
  }));

  // *Semua tim* — `whole` unsearched, for its tab's count and its chips (read on opening, so the tab says its count
  // before it is opened); `found` what the box narrows it to, each type on its own page, only while its tab is open.
  // Unsearched on page 1, the two are the same reads, shared in the cache.
  const term = useDebounced(tab === "all" ? query.trim() : "");
  const whole = useTeamSearch({ q: "", types: everyType, pageSize: TEAMS_PER_PAGE, enabled: open && reach !== "none" });
  const found = useTeamSearch({
    q: term,
    types: everyType,
    pages,
    pageSize: TEAMS_PER_PAGE,
    enabled: open && reach !== "none" && tab === "all",
  });

  const recentKeyName = recentKey(identity?.identityId);

  const reset = () => {
    setTab("mine");
    setQuery("");
    setChip("all");
    setPages({});
    setActive(-1);
    setRecent(readRecent(recentKeyName));
  };

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      reset();
    }
  };

  // CTRL K OPENS IT FROM ANYWHERE (the decision's *opens from* row) — the desktop window only; a phone has no keyboard
  // to press it on. Pressed with it open, it puts the cursor back in the search. Unlike Ctrl B it is heard in a field
  // too: a field has no Ctrl K of its own, and "anywhere" is the point.
  const openRef = useRef(open);
  openRef.current = open;
  const resetRef = useRef(reset);
  resetRef.current = reset;
  useEffect(() => {
    if (!asWindow) {
      return;
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) {
        return;
      }
      e.preventDefault();
      if (openRef.current) {
        inputRef.current?.focus();
        inputRef.current?.select();

        return;
      }
      setOpen(true);
      resetRef.current();
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [asWindow]);

  // The lit row stays in sight as ↑ ↓ move it.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>("[data-active]")?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (teams.length === 0) {
    return null;
  }

  const name = current?.teamName || (current ? `Team #${current.teamId}` : t("shell.switchTeam"));
  const hasTabs = reach !== "none";
  const onAll = hasTabs && tab === "all";

  const mine = mineView(members, query, chip, pages);
  const every = allView(found, whole, members, term, chip, pages);
  const view = onAll ? every : mine;
  const everyCount = hasTabs ? allCount(whole, members) : undefined;

  // ⚠ My spec: *Terakhir dipakai* sits on *Tim saya*, at rest — hidden while a search is typed or a type chip is on.
  const recentShown = !onAll && query.trim() === "" && chip === "all" ? recentToShow(recent, members, reach) : [];
  // Every row in reading order — what ↑ ↓ walk and Enter picks.
  const flat = [...recentShown, ...view.groups.flatMap((g) => g.teams)];

  function pick(team: SwitchTeam) {
    writeRecent(recentKeyName, withPick(readRecent(recentKeyName), team));
    selectTeam(team.id);
    setOpen(false);
  }

  // A change of what is listed lights the first row while something is typed (Enter picks the first hit), none at rest.
  const relit = (typed: string) => setActive(typed.trim() === "" ? -1 : 0);

  const onType = (value: string) => {
    setQuery(value);
    setPages({});
    relit(value);
  };

  // The search keeps its text across the tabs; the chip goes back to Semua — the other tab may hold no such type.
  const onTab = (next: Tab) => {
    setTab(next);
    setChip("all");
    setPages({});
    relit(query);
    if (asWindow) {
      inputRef.current?.focus();
    }
  };

  const onChip = (next: string) => {
    setChip(next === "all" ? "all" : (view.chipTypes.find((type) => teamTypeKey(type) === next) ?? "all"));
    setPages({});
    relit(query);
    if (asWindow) {
      inputRef.current?.focus();
    }
  };

  // A step of one group's pager moves that group alone; ↑ ↓ walk the rows on screen, so the light starts over. In the
  // window the cursor goes back to the search, as after a chip or a tab, so ↑ ↓ Enter work on the new page at once
  // (#573); the phone's drawer leaves it where it is — a field taking the focus opens the keyboard over the list.
  const onPage = (type: TeamType, next: number) => {
    setPages((p) => ({ ...p, [type]: next }));
    relit(query);
    if (asWindow) {
      inputRef.current?.focus();
    }
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && flat.length > 0) {
      e.preventDefault();
      setActive((i) => Math.min(flat.length - 1, i + 1));
    } else if (e.key === "ArrowUp" && flat.length > 0) {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      const target = flat[active >= 0 ? active : query.trim() !== "" ? 0 : -1];

      if (target) {
        e.preventDefault();
        pick(target);
      }
    }
  };

  // ⚠ My spec: with text typed, Escape clears the search first; a second Escape closes.
  const onEscapeKeyDown = (e: KeyboardEvent) => {
    if (query !== "") {
      e.preventDefault();
      onType("");
    }
  };

  // While its window is open the card reads as pressed.
  const pressed = open && asWindow;

  const trigger = bubble ? (
    // THE BUBBLE — the team's avatar, round and large, and the team's NAME under it where a tab carries its label
    // (owner: *"heading timnya tidak butuh, kasih saja nama di bawah selectnya"*). The column is the tab's height and
    // ends where the tabs' labels end, and the 56px avatar above the name rises out of the bar; a ring in the bar's own
    // colour cuts it from the bar's top line. Bubble and name are ONE button.
    <Flex
      as="button"
      data-testid="team-switcher"
      aria-label={`${t("shell.switchTeam")}: ${name}`}
      direction="column"
      align="center"
      justify="flex-end"
      gap="0.5"
      w="full"
      h="full"
      pb="2"
      cursor="pointer"
      color="fg.muted"
      _hover={{ color: "brand.fg" }}
    >
      <Box
        display="flex"
        alignItems="center"
        justifyContent="center"
        boxSize="14"
        flexShrink={0}
        // ⚠ Pulled up by half its height, so the column stays a tab's height — without it the BAR grows to hold the
        // bubble instead of the bubble rising out of the bar.
        mt="-7"
        rounded="full"
        borderWidth="4px"
        borderColor="bg.subtle"
        bg="bg.subtle"
        shadow="md"
        transition="transform 120ms ease"
        _active={{ transform: "scale(0.95)" }}
      >
        <Avatar.Root shape="full" size="lg" {...teamTypeAvatar(current?.teamType)}>
          <Avatar.Fallback name={name} />
          <Avatar.Image src={current?.imageUrl || undefined} alt={name} />
        </Avatar.Root>
      </Box>
      <Text fontSize="2xs" fontWeight="semibold" lineClamp={1} maxW="full" data-testid="team-switcher-name">
        {name}
      </Text>
    </Flex>
  ) : (
    <Flex
      as="button"
      data-testid="team-switcher"
      align="center"
      gap="2.5"
      // ⚠ COLLAPSED, IT MUST NOT STRETCH. Full width is right in a sidebar, where the switcher
      // IS the row; in the mobile top bar the collapsed trigger sits beside the screen title and
      // a `w="full"` chip pushes that title out of the header entirely.
      w={collapsed ? "auto" : "full"}
      rounded="md"
      borderWidth="1px"
      borderColor={pressed ? "border.emphasized" : "border"}
      bg={pressed ? "bg.muted" : undefined}
      px="2.5"
      py="2"
      cursor="pointer"
      _hover={{ bg: "bg.muted" }}
      justify={collapsed ? "center" : "flex-start"}
    >
      <Avatar.Root
        shape="rounded"
        size="sm"
        // Tinted by team type from the ONE mapping (TeamTypeBadge) — this file used to keep its own
        // copy, and it had already drifted: the root team was rose here and gray in the team list.
        {...teamTypeAvatar(current?.teamType)}
        flexShrink={0}
      >
        <Avatar.Fallback name={name} />
        <Avatar.Image src={current?.imageUrl || undefined} alt={name} />
      </Avatar.Root>

      {!collapsed && (
        <>
          <Box textAlign="start" flex="1" minW="0">
            <Text fontSize="sm" fontWeight="medium" lineClamp={1}>
              {name}
            </Text>
            <Text fontSize="xs" color="fg.muted">
              {current ? teamTypeLabel(current.teamType) : ""}
            </Text>
          </Box>
          <Icon as={ChevronsUpDown} boxSize="4" color="fg.muted" flexShrink={0} />
        </>
      )}
    </Flex>
  );

  const placeholder = hasTabs
    ? t("shell.searchIn", { section: onAll ? t("shell.allTeams") : t("shell.myTeams") })
    : t("shell.searchTeams");

  // THE PINNED TOP — the tabs, the search and the chips stay put; only the list under them scrolls.
  const top = (
    <Stack gap="3" flexShrink={0}>
      {hasTabs && (
        <Tabs.Root value={tab} onValueChange={(e) => onTab(e.value as Tab)} size="sm" variant="line">
          <Tabs.List>
            <Tabs.Trigger value="mine" data-testid="team-tab-mine">
              {t("shell.myTeams")} · {members.length}
            </Tabs.Trigger>
            <Tabs.Trigger value="all" data-testid="team-tab-all">
              {t("shell.allTeams")}
              {everyCount !== undefined && ` · ${everyCount}`}
            </Tabs.Trigger>
          </Tabs.List>
        </Tabs.Root>
      )}

      <InputGroup
        startElement={<Icon as={Search} boxSize="4" color="fg.subtle" />}
        endElement={
          query !== "" ? (
            // A typed search clears from its own × (every-filter-clears-from-its-own-x).
            <IconButton
              size="2xs"
              variant="ghost"
              aria-label={t("shell.clearSearch")}
              onClick={() => {
                onType("");
                inputRef.current?.focus();
              }}
            >
              <Icon as={X} boxSize="3.5" />
            </IconButton>
          ) : asWindow ? (
            <Kbd size="sm">Ctrl K</Kbd>
          ) : undefined
        }
      >
        <Input
          ref={inputRef}
          placeholder={placeholder}
          data-testid="team-search"
          value={query}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={onKeyDown}
        />
      </InputGroup>

      {view.chipTypes.length > 0 && (
        <FilterChips
          value={chip === "all" ? "all" : teamTypeKey(chip)}
          onChange={onChip}
          all="all"
          allLabel={t("shell.allTypes")}
          allCount={view.total}
          options={view.chipTypes.map((type) => ({
            value: teamTypeKey(type),
            label: teamTypeLabel(type),
            count: view.countOf.get(type) ?? 0,
          }))}
          ariaLabel={t("shell.teamTypes")}
          // One row that scrolls sideways on a phone (FilterChips' own phone form).
          scroll={!asWindow}
          testId="team-chip"
        />
      )}
    </Stack>
  );

  // Three to a row in the window, one on the phone (the decision's *the phone* row).
  const columns = asWindow ? 3 : 1;
  let index = 0;
  // ⚠ My spec: a row of *Terakhir dipakai* is `team-recent-option-<id>`, so `team-option-<id>` stays ONE row per team —
  // its group's — and a test clicking it straight after opening never finds two.
  const rows = (list: SwitchTeam[], idPrefix = "team-option") => (
    <SimpleGrid columns={columns} columnGap="2" rowGap="0.5">
      {list.map((team) => {
        const at = index++;

        return (
          <TeamOption
            key={`${at}-${team.id}`}
            testId={`${idPrefix}-${team.id}`}
            team={team}
            selected={current?.teamId === team.id}
            active={at === active}
            onPick={pick}
          />
        );
      })}
    </SimpleGrid>
  );

  const heading = (text: ReactNode) => (
    <Text textStyle="xs" color="fg.muted" px="2.5" pt="2" pb="1">
      {text}
    </Text>
  );

  // A TYPE GROUP'S HEADING CARRIES ITS PAGER at the line's right end — ‹ [n] ›, 12 teams a page, on screen on one page
  // too, ‹ [1] › with both arrows off (follow-up 2; a-dialog-pager-is-one-number). A step of it moves that group alone.
  const groupHeading = (group: Group) => (
    <Flex align="center" justify="space-between" gap="3" pe="1">
      {heading(`${teamTypeLabel(group.type)} · ${group.count}`)}
      <Box flexShrink={0}>
        <GrowingPager
          compact
          page={group.page}
          onPageChange={(next) => onPage(group.type, next)}
          hasNext={group.hasNext}
          resetKey={`${tab}:${query}:${chip}`}
          pageSize={TEAMS_PER_PAGE}
          testId={`team-pager-${teamTypeKey(group.type)}`}
        />
      </Box>
    </Flex>
  );

  const loading = onAll && every.pending && every.groups.length === 0;

  // THE LIST — the only scroller, its bar on the panel's edge (`scrollList`, pulled out through the body's padding).
  const list = (
    <Box ref={listRef} flex="1" minH="0" layerStyle="scrollList" me="-6" pe="4" mt="2">
      {recentShown.length > 0 && (
        <Box data-testid="team-recent">
          {heading(t("shell.recentTeams"))}
          {rows(recentShown, "team-recent-option")}
        </Box>
      )}

      {view.groups.map((group) => (
        <Box key={group.type} data-testid={`team-group-${teamTypeKey(group.type)}`}>
          {groupHeading(group)}
          {rows(group.teams)}
        </Box>
      ))}

      {loading && <Spinner size="sm" colorPalette="brand" mx="2.5" my="3" />}

      {!loading && view.groups.length === 0 && (
        <Box pt="2">
          <EmptyHint size="sm" icon={query.trim() !== "" ? SearchX : Users} title={t("shell.noTeams")} />
        </Box>
      )}
    </Box>
  );

  if (asWindow) {
    return (
      <Dialog.Root
        open={open}
        onOpenChange={(e) => onOpenChange(e.open)}
        onEscapeKeyDown={onEscapeKeyDown}
        // The cursor already in the search — a dialog's field takes the focus this way, never by `autoFocus`. In the middle
        // of the screen, as every dialog opens (the theme's default, a-dialog-opens-in-the-middle).
        initialFocusEl={() => inputRef.current}
        lazyMount
        unmountOnExit
      >
        <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content
              ref={setWindowEl}
              w="full"
              maxW="760px"
              maxH="min(88dvh, 48rem)"
              // IT KEEPS THE HEIGHT IT REACHED while it is open — a search narrowing the list never shrinks the window
              // under the pointer (a-picker-dialog-keeps-its-height's reason), and a short list is not padded out to
              // the picker's full 48rem.
              minH={held > 0 ? `min(${held}px, 88dvh, 48rem)` : undefined}
              data-testid="team-switcher-window"
            >
              <Dialog.Header pb="3">
                <Dialog.Title>{t("shell.switchTeam")}</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body display="flex" flexDirection="column" minH="0" overflow="hidden">
                {top}
                {list}
              </Dialog.Body>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    );
  }

  // The phone: a drawer from the bottom, rounded at the top, never the whole screen — its content the window's, one team
  // to a row (the decision's ⚠ reading).
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(e) => onOpenChange(e.open)}
      onEscapeKeyDown={onEscapeKeyDown}
      // Not the search: a field taking the focus opens the phone's keyboard over the list on every opening. The drawer
      // itself, not its × — a focused × wears its ring on every opening.
      initialFocusEl={() => drawerRef.current}
      placement="bottom"
    >
      <Drawer.Trigger asChild>{trigger}</Drawer.Trigger>

      <Portal>
        <Drawer.Backdrop />
        <Drawer.Positioner>
          {/* ONE height, whatever it holds (`the-phone-workspace-keeps-its-size`) — three-quarters of the screen. */}
          <Drawer.Content ref={drawerRef} roundedTop="l3" h="75dvh" data-testid="team-switcher-drawer">
            <Drawer.Header>
              <Drawer.Title>{t("shell.switchTeam")}</Drawer.Title>
            </Drawer.Header>

            <Drawer.Body
              display="flex"
              flexDirection="column"
              minH="0"
              overflow="hidden"
              pb="calc(env(safe-area-inset-bottom) + var(--chakra-spacing-4))"
            >
              {top}
              {list}
            </Drawer.Body>

            <Drawer.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Drawer.CloseTrigger>
          </Drawer.Content>
        </Drawer.Positioner>
      </Portal>
    </Drawer.Root>
  );
}

type Tab = "mine" | "all";

// One team of the window — its avatar and name, no type badge (its group says it), the current team ✓, a long name cut
// with …; lit while ↑ ↓ stand on it.
function TeamOption({
  testId,
  team,
  selected,
  active,
  onPick,
}: {
  testId: string;
  team: SwitchTeam;
  selected: boolean;
  active: boolean;
  onPick: (team: SwitchTeam) => void;
}) {
  return (
    <Flex
      as="button"
      data-testid={testId}
      data-active={active ? "" : undefined}
      align="center"
      gap="2"
      w="full"
      minW="0"
      rounded="md"
      px="2.5"
      py="2"
      cursor="pointer"
      // A <button> centres its text — start-align it so the row reads avatar → name, left to right.
      textAlign="start"
      bg={active ? "bg.muted" : undefined}
      _hover={{ bg: "bg.muted" }}
      onClick={() => onPick(team)}
    >
      <Box flex="1" minW="0">
        <TeamItem
          size="xs"
          shape="full"
          team={{ teamName: team.name, teamType: team.type, teamId: team.id, imageUrl: team.imageUrl }}
        />
      </Box>
      {selected && <Icon as={Check} boxSize="4" color="brand.fg" flexShrink={0} />}
    </Flex>
  );
}

function readRecent(keyName: string): SwitchTeam[] {
  try {
    return parseRecent(window.localStorage.getItem(keyName));
  } catch {
    // Storage refused (a private window) — no teams used last.
    return [];
  }
}

function writeRecent(keyName: string, list: SwitchTeam[]) {
  try {
    window.localStorage.setItem(keyName, serializeRecent(list));
  } catch {
    // Storage refused — the pick still goes through; the list is not remembered.
  }
}

// The tallest the window has been since it opened — held as its least height until it closes.
function useHeldHeight(el: HTMLElement | null, open: boolean): number {
  const [held, setHeld] = useState(0);

  useEffect(() => {
    if (!open) {
      setHeld(0);

      return;
    }
    if (!el) {
      return;
    }

    const grow = () => setHeld((h) => Math.max(h, el.offsetHeight));
    const observer = new ResizeObserver(grow);
    observer.observe(el);
    grow();

    return () => observer.disconnect();
  }, [el, open]);

  return held;
}
