import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Box, Flex, Heading, Icon, Stack, Text } from "@chakra-ui/react";
import { create } from "@bufbuild/protobuf";
import { ShieldAlert, Store, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { TeamSelect } from "../../components/teams/TeamSelect";
import { TeamSchema, TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../layouts/shell";
import { roleLabel } from "../../lib/roles";
import { TeamProvider, useTeam } from "./TeamContext";
import { actsForEveryTeam, teamPickIn, withTeamPick } from "./rootTeamReach";

// THE ROOT TEAM ACTS IN A TEAM IT PICKS, FROM ITS OWN MENU (the-root-team-picks-a-selling-team-to-manage-its-products,
// the-root-team-products-prototype-is-accepted). One layout route over a family of screens — Produk's list, archive,
// product page and form today; Akun and Biaya next (#177) — each the LIVE page, unchanged:
//
//   in any team but the root team      the screens themselves (an <Outlet/>), nothing added
//   Root / the Administrator, no pick  the bar with the picker, the title, its lead and a prompt to pick
//   … after a pick (`?team=12`)        the *Not a member — acting as Root.* strip carrying the picker, and under it the
//                                      PICKED team's screen exactly as inside that team
//
// THE PICKED TEAM IS THE CURRENT TEAM OF EVERYTHING UNDER THE STRIP: a second TeamProvider, entered by id the way the
// switcher's *All teams* enters a team (TeamProvider's `teamId` — a team Root is not in comes back `notMember`, Root's own
// role). Every request a page sends then carries the picked team's id, and the server takes each write as Root's
// override there (an-override-is-stamped-in-every-service). The shell around it stays the root team's — its menu, its
// switcher card, no shell strip — and the session's team key is never touched.
//
// THE PICK LIVES IN THE ADDRESS, on every screen of the family (`/products?team=12`, `/products/9171/edit?team=12`), as
// the Inventory page's warehouse (a-lists-filters-live-in-the-url): a refresh or a pasted link opens the same team.
// Every link inside writes it through ONE helper, useScopedPath — the list's rows, its Arsip and Produk Baru, a page's
// back arrow, the form's way back and its "opened from the product's page" check. A screen reached WITHOUT it (a hand-typed
// `/products/9171`) shows the prompt: nothing is read until a team is named.
//
//   ┌ the scope bar ─────────────────────────────────────────────────────────────────────────────────────────────┐
//   │ before a pick   🏪 Tim penjual                                                    [Pilih tim penjual ⌄]  │
//   │ after a pick    ⚠ Bukan anggota tim ini — bertindak sebagai Root.   Tim penjual  [Toko Melati ⌄]        │
//   └────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
//
// The bar sits where the shell draws its *Not a member* strip and says the same words (`shell.notMember`): the shell's
// strip reads the shell's team — the root team, where Root IS a member — so it draws nothing here.
//
// A FAMILY WHOSE DEFAULT IS THE ROOT TEAM'S OWN (#177, the-root-team-manages-its-own-and-every-teams-money — Akun and
// Biaya): the root team holds money of its own, so no pick is not a prompt — it is the root team's own screens, exactly
// as #176 built them, under the bar whose picker reads *Root team*; picking a selling team or a warehouse enters it as
// above, and picking *Root team* again (or clearing the field) drops the pick from the address.
//
//   ┌ the scope bar — a default family ──────────────────────────────────────────────────────────────────────────┐
//   │ no pick         🏛 Tim                                                            [Tim Root  Root ⌄]        │
//   │ after a pick    ⚠ Bukan anggota tim ini — bertindak sebagai Root.   Tim          [Gudang Pusat  Gudang ⌄]  │
//   └────────────────────────────────────────────────────────────────────────────────────────────────────────────┘

/** One family of screens the root team manages for another team: who it picks, what its page says, its test ids. */
export interface RootTeamScopeSpec {
  /** The team type the picker offers (TeamSelect's `teamType`) — the one that owns these records. */
  teamType?: TeamType;
  /** SEVERAL team types offered, instead of `teamType` — Akun and Biaya: a selling team or a warehouse (#177). */
  teamTypes?: TeamType[];
  /**
   * The root team's OWN records are the default (#177): no pick draws the root team's screens as they are, under a bar
   * whose picker leads with *Root team* (this i18n key's words) — never a pick prompt. Produk has none: the root team
   * owns no products.
   */
  rootTeamEntry?: string;
  /**
   * Where a pick opens: the family's list, from the top, with none of the last team's filters — or, per screen, the
   * screen's own top (#177: Biaya stays on Biaya, the report on the report, an account's page goes to the list).
   */
  home: string | ((pathname: string) => string);
  /** The bar's icon before a pick — Produk's shop by default. */
  icon?: LucideIcon;
  /** The data-testid prefix — `<prefix>-page`, `-scope-bar`, `-team-picker`, `-acting-as`, `-heading`, `-pick-team`. */
  testId: string;
  /** i18n keys — the page's title, its lead, the picker's label and placeholder, and the prompt before a pick. A family
   *  whose default is the root team's own has no page of its own to title: its prompt (a pick naming no team it offers)
   *  is the bar and the prompt alone. */
  heading?: string;
  lead?: string;
  teamLabel: string;
  pickPlaceholder: string;
  pickPrompt: string;
}

// The pick, for the links under the strip — 0n outside a scope (every other team, and the root team before a pick).
const TeamPickContext = createContext<bigint>(0n);

/** The team types a family's picker offers. */
function offeredTypes(spec: RootTeamScopeSpec): TeamType[] {
  return spec.teamTypes ?? (spec.teamType !== undefined ? [spec.teamType] : []);
}

/** Where a pick opens from the screen at `pathname`. */
function homeOf(spec: RootTeamScopeSpec, pathname: string): string {
  return typeof spec.home === "function" ? spec.home(pathname) : spec.home;
}

/**
 * THE ONE HELPER A SCOPED SCREEN'S LINKS GO THROUGH: `to("/products/new")` is `/products/new?team=12` under the root
 * team's pick, and `/products/new` everywhere else — so a selling team's own links are exactly what they were.
 */
export function useScopedPath(): (path: string) => string {
  const pick = useContext(TeamPickContext);

  return (path: string) => withTeamPick(path, pick);
}

/**
 * The root team's pick itself — 0n outside a scope. For a screen that must know it is read THROUGH the root team
 * rather than inside the team: Laporan Keuangan links a line only to a page of this family under a pick, since a page
 * outside it would read the root team, not the picked one.
 */
export function useTeamPick(): bigint {
  return useContext(TeamPickContext);
}

/** The layout route over a family of screens: the screens themselves in any team but the root team's, else the scope. */
export function RootTeamScope({ spec }: { spec: RootTeamScopeSpec }) {
  const { current, ready } = useTeam();
  const { search } = useLocation();

  // WHOSE SCREENS THESE ARE DEPENDS ON THE SHELL'S OWN TEAM, which is null until the memberships answer. An address
  // naming a pick is the root team's: nothing until it has settled. Any other is drawn as it always was — each screen
  // waits for its team its own way (ProductsPage draws nothing, a product's page its skeleton).
  if (!ready) {
    return teamPickIn(search) > 0n ? null : <Outlet />;
  }

  if (!actsForEveryTeam(current?.teamType, current?.role)) {
    return <Outlet />;
  }

  return <PickedScope spec={spec} />;
}

function PickedScope({ spec }: { spec: RootTeamScopeSpec }) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const location = useLocation();
  const navigate = useNavigate();
  const pick = teamPickIn(location.search);
  const offered = offeredTypes(spec);

  // THE ROOT TEAM'S OWN ENTRY (a default family): the shell's own team, named *Root team*, offered first. No pick — or
  // a pick naming the root team itself — is its own screens.
  const rootTeamId = current?.teamId ?? 0n;
  const ownEntry =
    spec.rootTeamEntry !== undefined
      ? create(TeamSchema, { id: rootTeamId, type: TeamType.ROOT, name: t(spec.rootTeamEntry), teamCode: "ROOT", imageUrl: current?.imageUrl ?? "" })
      : undefined;
  const own = ownEntry !== undefined && (pick === 0n || pick === rootTeamId);

  // Another team is another catalogue: its list, from the top. Cleared, the prompt on the family's list — or, in a
  // default family, the root team's own screen, the pick gone from the address (as is *Root team* picked).
  const choose = (teamId: bigint) => {
    void navigate(withTeamPick(homeOf(spec, location.pathname), ownEntry && teamId === rootTeamId ? 0n : teamId));
  };

  const picker = (
    <TeamSelect
      value={own ? rootTeamId : pick > 0n ? pick : undefined}
      onChange={choose}
      teamType={spec.teamTypes ? undefined : spec.teamType}
      teamTypes={spec.teamTypes}
      leadingTeams={ownEntry ? [ownEntry] : undefined}
      // One type offered: the badge would only repeat what the field is for. Several: it tells a seller from a warehouse.
      showType={offered.length > 1}
      placeholder={t(spec.pickPlaceholder)}
    />
  );
  const actingAs = t("shell.notMember", { role: roleLabel(current?.role) });

  return (
    <Stack gap="section" data-testid={`${spec.testId}-page`}>
      {own ? (
        // The root team's own screens, as they are — the shell's team, no second provider, links with no pick.
        <>
          <ScopeBar spec={spec} picker={picker} />
          <Outlet />
        </>
      ) : pick === 0n ? (
        <PickPrompt spec={spec} picker={picker} />
      ) : (
        // A fresh provider per team: nothing read for the last one survives into the next.
        <TeamProvider key={pick.toString()} teamId={pick}>
          <PickedTeam spec={spec} pick={pick} picker={picker} actingAs={actingAs} />
        </TeamProvider>
      )}
    </Stack>
  );
}

/** Before a pick — or a pick that names no team of the family's type: the bar, the title, its lead, the prompt. */
function PickPrompt({ spec, picker }: { spec: RootTeamScopeSpec; picker: ReactNode }) {
  const { t } = useTranslation();

  return (
    <>
      <ScopeBar spec={spec} picker={picker} />
      {spec.heading !== undefined && (
        <Stack gap="1">
          <Heading size="md" data-testid={`${spec.testId}-heading`}>
            {t(spec.heading)}
          </Heading>
          {spec.lead !== undefined && (
            <Text color="fg.muted" fontSize="sm">
              {t(spec.lead)}
            </Text>
          )}
        </Stack>
      )}
      <Text color="fg.muted" data-testid={`${spec.testId}-pick-team`}>
        {t(spec.pickPrompt)}
      </Text>
    </>
  );
}

/**
 * The picked team's screen under the strip, once that team has settled in the inner provider. ⚠ my build detail: an
 * address naming a team that is not of the family's type (a hand-edited `?team=` of a warehouse, or of nobody — the
 * provider then falls back to the person's own first team) draws the prompt, never another team's screen.
 */
function PickedTeam({ spec, pick, picker, actingAs }: { spec: RootTeamScopeSpec; pick: bigint; picker: ReactNode; actingAs: string }) {
  const { current, ready } = useTeam();

  if (ready && (current?.teamId !== pick || !offeredTypes(spec).includes(current.teamType))) {
    return <PickPrompt spec={spec} picker={picker} />;
  }

  return (
    <>
      {/* ⚠ my build detail: Root who also holds a role in the picked team acts there as that member — no strip. */}
      <ScopeBar spec={spec} picker={picker} actingAs={ready && !current?.notMember ? undefined : actingAs} />
      {ready && (
        <TeamPickContext.Provider value={pick}>
          <Outlet />
        </TeamPickContext.Provider>
      )}
    </>
  );
}

/** The picker's bar: neutral before a pick; once a team is picked, the *Not a member — acting as …* strip around it. */
function ScopeBar({ spec, picker, actingAs }: { spec: RootTeamScopeSpec; picker: ReactNode; actingAs?: string }) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const tone = actingAs ? "warning" : "gray";

  return (
    <Flex
      direction={isMobile ? "column" : "row"}
      align={isMobile ? "stretch" : "center"}
      gap={isMobile ? "2" : "card"}
      px="card"
      py="2"
      bg={actingAs ? "warning.subtle" : "bg.muted"}
      color={actingAs ? "warning.fg" : "fg"}
      borderWidth="1px"
      borderColor={`${tone}.muted`}
      rounded="l2"
      data-testid={`${spec.testId}-scope-bar`}
    >
      {actingAs ? (
        <Flex align="center" gap="2" flex="1" minW="0">
          <Icon as={ShieldAlert} boxSize="4" flexShrink={0} />
          <Text textStyle="sm" data-testid={`${spec.testId}-acting-as`}>
            {actingAs}
          </Text>
        </Flex>
      ) : (
        <Flex align="center" gap="2" flex="1" minW="0">
          <Icon as={spec.icon ?? Store} boxSize="4" flexShrink={0} color="fg.muted" />
          <Text textStyle="sm" fontWeight="bold">
            {t(spec.teamLabel)}
          </Text>
        </Flex>
      )}
      <Flex align="center" gap="2" flexShrink={0}>
        {actingAs && !isMobile && (
          <Text textStyle="sm" fontWeight="bold" color="fg">
            {t(spec.teamLabel)}
          </Text>
        )}
        <Box w={isMobile ? "full" : "16rem"} data-testid={`${spec.testId}-team-picker`}>
          {picker}
        </Box>
      </Flex>
    </Flex>
  );
}
