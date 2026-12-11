import { LiveNotificationFeedProvider } from "../features/notifications/LiveNotificationFeed";
import { DesktopLayout } from "./desktop/DesktopLayout";
import { MobileLayout } from "./mobile/MobileLayout";
import { ShellPageTitle } from "./PageTitleProvider";
import { useIsMobile } from "./shell";

// THE APP SHELL, and the only thing it does is CHOOSE one.
//
// A phone is not a narrow desktop. The desktop shell is a persistent 258px sidebar beside the page,
// and the whole of it is wrong on a handset: the sidebar eats a third of the screen or hides behind a
// hamburger in the FURTHEST corner from a thumb, and the crew using this app hold the phone one-handed
// at a shelf with a scanner in the other. So the two shells are different STRUCTURES, not one
// structure with breakpoints:
//
//   | desktop            | mobile                                              |
//   | ------------------ | --------------------------------------------------- |
//   | sidebar, always on | bottom tab bar — the team's 3 destinations + More    |
//   | no top bar         | no top bar: the page's own title; notifications on the More tab |
//   | menu = the sidebar | menu = a full-screen sheet behind the More tab       |
//
// What they SHARE is everything that thinks: [nav.ts] builds the menu from the team's type and your
// role and answers "where am I", and [shell.ts] owns the breakpoint (no page has a canvas of its own —
// every-page-is-on-one-canvas). A rule that
// lived in one shell would be a rule the other one broke.
//
// ⚠ EXACTLY ONE MOUNTS — see the note on `useIsMobile`. This component has no story of its own for
// that reason: all it holds is a media query, and the story runner has one fixed viewport. Each shell
// is reviewed and tested directly, in desktop/ and mobile/.
//
// ABOVE whichever shell mounts: the team's NOTIFICATIONS (`the-bell-is-a-teams-notification-feed`, backlog #333) —
// the desktop's Notifikasi menu item and the phone's ☰ dot and More-sheet line read one feed
// (notifications-open-from-a-menu-item-and-their-page — the bell is gone), so a resize that swaps the shell keeps it, and
// the two never ask the server twice.
//
// …and the BROWSER TAB'S TITLE (the-browser-tab-names-the-page-and-its-record, backlog #373) — the menu item the sidebar
// lights, then the app's name, plus the record a detail page adds (ShellPageTitle, PageTitleProvider.tsx). Once, up
// here, so the desktop and the phone name a screen alike.
export function Layout() {
  const mobile = useIsMobile();

  return (
    <ShellPageTitle>
      <LiveNotificationFeedProvider>{mobile ? <MobileLayout /> : <DesktopLayout />}</LiveNotificationFeedProvider>
    </ShellPageTitle>
  );
}
