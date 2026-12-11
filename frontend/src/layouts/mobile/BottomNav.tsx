import { Fragment } from "react";
import type { ReactNode } from "react";
import { Box, Flex, Icon, Text } from "@chakra-ui/react";
import { Menu as MenuIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { useNotificationFeed } from "../../features/notifications/NotificationFeed";
import { UnreadDot } from "../../features/notifications/NotificationsMenuLine";
import { useTeam } from "../../features/team/TeamContext";
import { activeRoute, bottomBarFor } from "../nav";

// THE BOTTOM TAB BAR — the mobile shell's whole navigation surface, and the thumb's only one-tap
// reach. Three destinations for THIS team (see `bottomBarFor`) plus More, which opens the full menu.
//
// ⚠ THE ACTIVE TAB IS MATCHED AGAINST THE BAR, NOT AGAINST THE MENU. The same longest-prefix rule
// (nav.ts), run over these four items — so standing on /products/discover lights the Products tab
// even though the menu's winner there is a child route the bar does not carry. Running it over the
// whole menu instead would light nothing on any sub-route, and a tab bar with no lit tab reads as
// having fallen out of the app.
//
// MORE LIGHTS WHEN NOTHING ELSE DOES, so there is always exactly one lit tab: it is the tab that
// owns everywhere the other three do not.
//
// THE CENTRE IS THE WORKSPACE (owner, `the-workspace-is-the-tab-bars-centre`): `center` sits in the middle column,
// half the tabs either side of it — Beranda, Pesanan, [ the team ], Produk, Lainnya. It is not a tab: it lights nothing
// and is never lit.
export function BottomNav({
  menuOpen,
  onMenuOpen,
  center,
}: {
  menuOpen: boolean;
  onMenuOpen: () => void;
  /** The raised control in the middle column — the workspace bubble. */
  center?: ReactNode;
}) {
  const { current } = useTeam();
  const { t } = useTranslation();
  const location = useLocation();

  const items = bottomBarFor(current?.teamType, current?.role);
  const activeTo = activeRoute(items, location.pathname);

  // ☰ CARRIES A DOT WHILE A NOTIFICATION IS UNREAD (`the-bell-is-a-teams-notification-feed`, kept by
  // notifications-open-from-a-menu-item-and-their-page) — the phone has no top bar; the More sheet's first line opens
  // the Notifikasi page. From the shell's live feed (layouts/Layout.tsx,
  // backlog #333); a shell story that mounts no feed draws no dot.
  const notifications = useNotificationFeed();
  const unreadDot = (notifications?.unread ?? 0) > 0;

  const tabs = [
    ...items.map((item) => (
      <Tab key={item.to} to={item.to} label={t(item.label)} icon={item.icon} active={item.to === activeTo} />
    )),
    <Tab
      key="more"
      label={t("nav.more")}
      icon={MenuIcon}
      active={menuOpen || activeTo === undefined}
      expanded={menuOpen}
      dot={unreadDot}
      dotLabel={unreadDot ? t("notification.moreUnread", { more: t("nav.more") }) : undefined}
      testId="bottom-nav-more"
      onClick={onMenuOpen}
    />,
  ];
  // The middle of the row — with four tabs, after the second.
  const middle = Math.floor(tabs.length / 2);

  return (
    <Flex
      as="nav"
      data-testid="bottom-nav"
      flexShrink={0}
      borderTopWidth="1px"
      borderColor="border"
      bg="bg.subtle"
      // Above the page: the centre bubble rises out of the bar, over the bottom of <main>.
      position="relative"
      zIndex={1}
      // The iOS home indicator sits over the bottom of the viewport; without this the last row of
      // labels lives underneath it.
      pb="env(safe-area-inset-bottom)"
    >
      {tabs.map((tab, i) => (
        <Fragment key={i}>
          {center !== undefined && i === middle && (
            // A column as wide and as tall as a tab's; what is in it may rise above the bar.
            <Flex flex="1" minW="0" justify="center" align="stretch" data-testid="bottom-nav-center">
              {center}
            </Flex>
          )}
          {tab}
        </Fragment>
      ))}
    </Flex>
  );
}

// One tab — a link, or the More button, which are the same shape on purpose: More is a destination
// as far as the person tapping it is concerned.
//
// ⚠ THE WHOLE TAB IS THE TARGET. `flex="1"` on the anchor rather than on a wrapper is what makes the
// tap area the full column height and width; an icon-sized hit box in a bar this short is the
// difference between navigating and missing.
function Tab({
  to,
  label,
  icon,
  active,
  expanded,
  dot = false,
  dotLabel,
  testId,
  onClick,
}: {
  to?: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  expanded?: boolean;
  /** A mark on the icon's corner — More's, while a notification is unread. */
  dot?: boolean;
  /** The accessible name while the dot shows — the dot alone says nothing to a screen reader. */
  dotLabel?: string;
  testId?: string;
  onClick?: () => void;
}) {
  const body = (
    <Flex
      direction="column"
      align="center"
      justify="center"
      gap="1"
      py="2"
      // ⚠ `w="full"` IS LOAD-BEARING, and its absence is invisible to every assertion about text.
      // The tab is a flex row and this is its only child, so without a width it is shrink-to-fit and
      // packs to the START of the column — a 24px label sitting at the left edge of a 98px slot. The
      // `align="center"` below centres the icon over the label; it cannot centre this box in a column
      // it does not fill.
      w="full"
      h="full"
      textAlign="center"
      color={active ? "brand.fg" : "fg.muted"}
      _hover={{ color: "brand.fg" }}
    >
      {/* The dot rides the icon's corner — wrapped only when it shows, so a tab without one is drawn as it always was. */}
      {dot ? (
        <Box position="relative" lineHeight="0">
          <Icon as={icon} boxSize="5" />
          <UnreadDot />
        </Box>
      ) : (
        <Icon as={icon} boxSize="5" />
      )}
      <Text fontSize="2xs" fontWeight={active ? "semibold" : "medium"} lineClamp={1}>
        {label}
      </Text>
    </Flex>
  );

  // `data-active` on both branches, because the two are not otherwise comparable: a link says it is
  // current with `aria-current`, and More is a BUTTON — it opens a sheet rather than going anywhere,
  // so `aria-current="page"` on it would be a lie to a screen reader. One attribute both carry is what
  // lets "exactly one tab is lit" be asserted at all.
  const flag = active ? "" : undefined;

  if (to === undefined) {
    return (
      <Flex
        as="button"
        flex="1"
        minW="0"
        cursor="pointer"
        data-testid={testId}
        data-active={flag}
        aria-label={dotLabel ?? label}
        // ⚠ `expanded`, NOT `active`: More is also lit when the current screen has no tab of its own,
        // and announcing a shut sheet as expanded is a lie a screen reader cannot see past.
        aria-expanded={expanded}
        onClick={onClick}
      >
        {body}
      </Flex>
    );
  }

  // `asChild` rather than `as={Link}`: the router's own <Link> stays the element (and keeps its
  // props typed), and Chakra styles it — `as` would drop `to` from the prop types.
  return (
    <Flex asChild flex="1" minW="0">
      <Link
        to={to}
        data-testid={testId}
        data-active={flag}
        aria-current={active ? "page" : undefined}
      >
        {body}
      </Link>
    </Flex>
  );
}
