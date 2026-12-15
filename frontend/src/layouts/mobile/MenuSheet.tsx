import { useEffect, useState } from "react";
import {
  Avatar,
  Box,
  Button,
  CloseButton,
  Drawer,
  Flex,
  Icon,
  IconButton,
  Input,
  InputGroup,
  Portal,
  Stack,
  Text,
} from "@chakra-ui/react";
import { LogOut, Menu as MenuIcon, Search, UserPen, UserRound } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../features/auth/AuthContext";
import { useNotificationFeed } from "../../features/notifications/NotificationFeed";
import { NotificationsMenuLine } from "../../features/notifications/NotificationsMenuLine";
import { useCurrentRoleLabel, useTeam } from "../../features/team/TeamContext";
import { LanguageSwitch, ThemeSwitch } from "../PreferenceSwitches";
import { NOTIFICATIONS, PROFILE, activeRoute, flattenMenu, isMenuGroup, menuFor, menuSectionsFor } from "../nav";
import type { MenuGroup, MenuItem } from "../nav";

// THE MORE SHEET — the whole menu, behind the bottom bar's last tab.
//
// It is the mobile half that THINKS (the desktop's [Sidebar] is the other one): same menu from
// nav.ts, same longest-prefix highlight — but drawn for a thumb rather than a pointer:
//
//   | desktop sidebar                       | here                                              |
//   | ------------------------------------- | ------------------------------------------------- |
//   | groups are an ACCORDION, one open     | groups are always OPEN, nested — the sheet scrolls |
//   | the person and their preferences in a | their own VIEW of the sheet, a tap away            |
//   | Menu on the user card                 |                                                   |
//
// TWO VIEWS, ONE SWITCH AT THE FOOT (owner: *"tema, bahasa, dan keluar taruh di profile, jadi profile tidak masuk ke
// menu, menu ada search di bawah … di sebelah search ada pengubah tampilan"* — and *"di profile juga ada button edit
// profil, itu yang akan jadi pengganti menu profil tadi"*, `the-more-sheet-is-a-menu-and-a-profile`):
//
//   Menu                        ✕        Profil                      ✕
//   Beranda                              (A) ani
//   OPERASIONAL …                            Pemilik · Toko Melati
//   KEUANGAN …                           [✎ Edit Profil]
//   TIM …                                Tema    [☀ | ☾]
//                                        Bahasa  [ID | EN]
//                                        [⎋ Keluar]
//   [⌕ Cari menu         ] (👤)          [☰ Buka Menu         ] (👤)  ← the switch, lit
//
// The search and the switch sit at the foot, where the thumb is. Profil is no longer a menu line — Edit Profil in the
// profile view is its door. The sheet opens on the menu every time, its search empty.
//
// THE MENU IS IN THE SIDEBAR'S SECTIONS (owner A on #462's mock — the-sidebar-is-in-sections, its 2026-12-15 line): the
// same small uppercase headings (Operasional · Keuangan · Tim, the lead and Aplikasi headless), each group as an
// icon-and-name heading over its children, nested under a rail — so a top-level line after a group (Biaya after Akun
// Keuangan, biaya-is-a-menu-of-its-own) reads as a line of its section and not as the group's last row.
export function MenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { identity, logout } = useAuth();
  const { current } = useTeam();
  const roleText = useCurrentRoleLabel();
  const { t } = useTranslation();
  const location = useLocation();

  const [view, setView] = useState<"menu" | "profile">("menu");
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (open) {
      setView("menu");
      setQuery("");
    }
  }, [open]);

  // THE NOTIFICATIONS — the menu's first line, *Notifikasi (N)*, opening the Notifikasi page
  // (notifications-open-from-a-menu-item-and-their-page — it opened a list sheet of its own before), from the shell's live
  // feed (layouts/Layout.tsx, backlog #333). Drawn where the menu offers Notifikasi (nav.ts) and a feed is mounted; a
  // shell story that mounts no feed draws no line. The menu's own Notifikasi line is left out below — this is it.
  const notifications = useNotificationFeed();

  const menu = menuFor(current?.teamType, current?.role);
  const sections = menuSectionsFor(current?.teamType, current?.role);
  const activeTo = activeRoute(menu, location.pathname);
  const offersNotifications = flattenMenu(menu).some((item) => item.to === NOTIFICATIONS.to);

  // One row. EVERY link closes the sheet itself rather than leaving it to a route effect: tapping
  // the screen you are already on changes no route, and a sheet that stays open after a deliberate
  // tap reads as the tap not having registered.
  const row = (item: MenuItem, context?: string) => {
    const active = item.to === activeTo;

    return (
      <Link key={item.to} to={item.to} onClick={onClose} aria-current={active ? "page" : undefined}>
        <Flex
          align="center"
          gap="3"
          w="full"
          rounded="md"
          px="3"
          // 44px of height, which is the smallest target a finger hits reliably — the desktop
          // sidebar's `py="2"` rows are sized for a pointer that lands where it is aimed.
          py="2.5"
          fontSize="sm"
          fontWeight="medium"
          bg={active ? "brand.solid" : "transparent"}
          color={active ? "brand.contrast" : "fg.muted"}
        >
          <Icon as={item.icon} boxSize="4" flexShrink={0} />
          <Text flex="1">{t(item.label)}</Text>
          {/* A search result says where it lives — "Laporan" alone could be three screens. */}
          {context && (
            <Text fontSize="xs" color={active ? "brand.contrast" : "fg.subtle"}>
              {context}
            </Text>
          )}
        </Flex>
      </Link>
    );
  };

  // THE MENU IN THE SIDEBAR'S SECTIONS (the-sidebar-is-in-sections, its 2026-12-15 line — owner A on #462's mock)
  //
  //   Beranda · Analitik                ← the lead: no heading
  //   KEUANGAN                          ← the section heading, as the sidebar draws it
  //   ▣ Laporan Keuangan
  //   ▣ Akun Keuangan                   ← a group: its icon and name, a label (it is always open here — no chevron)
  //     │ ▣ Daftar Akun                 ← its children under a rail, a step in
  //     │ ▣ Laporan Akun
  //   ▣ Biaya                           ← a line of the section, flush with the group's heading
  //   (gap)
  //   ▣ Aplikasi                        ← a headless section after the lead: a small gap above, as in the sidebar
  //
  // A group's children keep their icons on the phone (a-submenu-item-has-no-icon, its *the phone* row). A group keeps its
  // sheet test id (`sheet-section-<label>`, now the group's whole block), so a section is `menu-sheet-section-<id>` —
  // the sidebar's `nav-section-<id>` naming.
  const nestedGroup = (group: MenuGroup) => (
    <Stack key={group.label} gap="1" data-testid={`sheet-section-${group.label}`}>
      <Flex
        align="center"
        gap="3"
        px="3"
        py="2"
        fontSize="sm"
        fontWeight="semibold"
        color="fg"
        data-testid={`sheet-group-heading-${group.label}`}
      >
        <Icon as={group.icon} boxSize="4" flexShrink={0} />
        <Text flex="1">{t(group.label)}</Text>
      </Flex>
      {/* The rail sits under the group's icon (12px of padding + half the 16px icon); the children step in from it. */}
      <Stack gap="1" ml="5" pl="2" borderLeftWidth="1px" borderColor="border" data-testid={`sheet-group-children-${group.label}`}>
        {group.children.map((child) => row(child))}
      </Stack>
    </Stack>
  );

  const sectionedMenu = (
    <Stack as="nav" gap="1">
      {sections.map((sec, index) => {
        // Notifikasi is the line above the menu (see THE NOTIFICATIONS), not a row of the lead.
        const shown = sec.entries.filter((entry) => isMenuGroup(entry) || entry.to !== NOTIFICATIONS.to);
        if (shown.length === 0) {
          return null;
        }
        const id = sec.label ?? sec.id ?? "lead";
        const gapAbove = !sec.label && index > 0;

        return (
          <Stack key={id} gap="1" pt={gapAbove ? "3" : undefined} data-testid={`menu-sheet-section-${id}`}>
            {sec.label && (
              <Text
                px="3"
                pt="3"
                pb="0.5"
                fontSize="xs"
                fontWeight="bold"
                color="fg.subtle"
                textTransform="uppercase"
                letterSpacing="wider"
                data-testid={`menu-sheet-heading-${sec.label}`}
              >
                {t(sec.label)}
              </Text>
            )}
            {shown.map((entry) => (isMenuGroup(entry) ? nestedGroup(entry) : row(entry)))}
          </Stack>
        );
      })}
    </Stack>
  );

  // THE SEARCH — every screen of the menu with where it lives: a group's child under its group's name (its own name is
  // only "Daftar" or "Laporan"), a top-level line under its section's. A word matches either, so "penyelesaian" finds
  // the three screens of that group.
  const searchable = sections.flatMap((sec) =>
    sec.entries.flatMap((entry) =>
      isMenuGroup(entry)
        ? entry.children.map((item) => ({ item, context: t(entry.label) }))
        : [{ item: entry, context: sec.label ? t(sec.label) : "" }],
    ),
  );
  const term = query.trim().toLowerCase();
  const results = term
    ? searchable.filter(({ item, context }) => `${t(item.label)} ${context}`.toLowerCase().includes(term))
    : [];

  const menuView = term ? (
    <Stack gap="1" data-testid="menu-sheet-results">
      {results.length === 0 ? (
        <Text fontSize="sm" color="fg.muted" px="3" py="2.5" data-testid="menu-sheet-no-match">
          {t("menu.noMatch")}
        </Text>
      ) : (
        results.map(({ item, context }) => row(item, context))
      )}
    </Stack>
  ) : (
    // ⚠ NOT the first `navigation` landmark on this screen — the bottom bar is, and it is earlier in the DOM. That is
    // the right order: the bar is the primary navigation and this is the overflow.
    <>
      {notifications && offersNotifications && (
        <NotificationsMenuLine feed={notifications} active={activeTo === NOTIFICATIONS.to} onOpen={onClose} />
      )}
      {sectionedMenu}
    </>
  );

  // THE PROFILE VIEW — who is signed in and as what here, the door to their profile, their preferences and the way
  // out. Laid out flat, one tap each: a popup menu inside a sheet would be a layer on the layer that IS the dismissal.
  const profileView = (
    <Stack gap="4" py="2" data-testid="menu-sheet-profile">
      <Flex align="center" gap="3" data-testid="menu-sheet-account">
        <Avatar.Root size="md" colorPalette="brand">
          <Avatar.Fallback name={identity?.username} />
        </Avatar.Root>
        <Box flex="1" minW="0">
          <Text fontWeight="bold" truncate data-testid="current-user">
            {identity?.username}
          </Text>
          <Text fontSize="sm" color="fg.muted" truncate>
            {[roleText, current?.teamName].filter(Boolean).join(" · ")}
          </Text>
        </Box>
      </Flex>

      <Button asChild variant="outline" w="full" data-testid="menu-sheet-edit-profile">
        <Link to={PROFILE.to} onClick={onClose}>
          <Icon as={UserPen} boxSize="4" />
          {t("menu.editProfile")}
        </Link>
      </Button>

      {/* TWO SWITCHES (owner: *"di tema … buat jadi switch icon matahari bulan, untuk bahasa switch ID dan EN"*,
          `the-more-sheet-switches-theme-and-language`) — the same switches the desktop's account menu draws. */}
      <Stack gap="2.5">
        <Flex align="center" justify="space-between" gap="3">
          <Text fontSize="sm" color="fg.muted">
            {t("menu.theme")}
          </Text>
          <ThemeSwitch />
        </Flex>
        <Flex align="center" justify="space-between" gap="3">
          <Text fontSize="sm" color="fg.muted">
            {t("menu.language")}
          </Text>
          <LanguageSwitch />
        </Flex>
      </Stack>

      <Button variant="outline" colorPalette="error" w="full" data-testid="sign-out" onClick={() => void logout()}>
        <Icon as={LogOut} boxSize="4" />
        {t("menu.signOut")}
      </Button>
    </Stack>
  );

  const onProfile = view === "profile";

  return (
    <>
      <Drawer.Root
        open={open}
        onOpenChange={(e) => {
          if (!e.open) {
            onClose();
          }
        }}
        // FROM THE BOTTOM, because that is the edge the trigger is on — a sheet that flies in from the
        // opposite side of the screen from the tab that opened it breaks the connection between them. A DRAWER, not the
        // whole screen (`the-phone-opens-its-panels-from-the-bottom`): the page stays visible above it.
        placement="bottom"
      >
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid="menu-sheet" data-view={view}>
              {/* The view's name and the way out — the person is the profile view's subject now, not the header. */}
              <Drawer.Header
                display="flex"
                alignItems="center"
                gap="2.5"
                borderBottomWidth="1px"
                borderColor="border"
                px="card"
                py="3"
              >
                <Drawer.Title flex="1" fontSize="md">
                  {onProfile ? t("menu.profile") : t("shell.menu")}
                </Drawer.Title>
                <Drawer.CloseTrigger asChild>
                  <CloseButton size="sm" />
                </Drawer.CloseTrigger>
              </Drawer.Header>

              <Drawer.Body px="card" py="2">
                {onProfile ? profileView : menuView}
              </Drawer.Body>

              {/* THE FOOT — the search (or, on the profile, the way back to the menu) and the switch beside it. */}
              <Drawer.Footer
                borderTopWidth="1px"
                borderColor="border"
                px="card"
                py="3"
                pb="calc(env(safe-area-inset-bottom) + var(--chakra-spacing-3))"
                gap="2"
              >
                {onProfile ? (
                  <Button flex="1" variant="outline" data-testid="menu-sheet-open-menu" onClick={() => setView("menu")}>
                    <Icon as={MenuIcon} boxSize="4" />
                    {t("menu.openMenu")}
                  </Button>
                ) : (
                  <InputGroup flex="1" startElement={<Icon as={Search} boxSize="4" color="fg.subtle" />}>
                    <Input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t("menu.searchPlaceholder")}
                      aria-label={t("menu.searchPlaceholder")}
                      data-testid="menu-sheet-search"
                    />
                  </InputGroup>
                )}
                {/* The switch stays where it is in both views — lit on the profile, so it reads as the way back too. */}
                <IconButton
                  variant={onProfile ? "subtle" : "outline"}
                  colorPalette={onProfile ? "brand" : "gray"}
                  aria-label={t(onProfile ? "menu.showMenu" : "menu.showProfile")}
                  aria-pressed={onProfile}
                  data-testid="menu-sheet-switch"
                  onClick={() => setView(onProfile ? "menu" : "profile")}
                >
                  <Icon as={UserRound} boxSize="4" />
                </IconButton>
              </Drawer.Footer>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    </>
  );
}
