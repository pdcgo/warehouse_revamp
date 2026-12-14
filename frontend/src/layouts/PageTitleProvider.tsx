import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";

import { useTeam } from "../features/team/TeamContext";
import { APP_TITLE, composePageTitle, releaseClaim, shellPageTitle } from "./pageTitle";
import type { PageClaim, PagePart } from "./pageTitle";

// THE BROWSER TAB'S TITLE — the React half (owner, the-browser-tab-names-the-page-and-its-record). The rule itself is
// pageTitle.ts; this file only writes it to `document.title`:
//
//   | piece            | mounted by                              | the tab reads                                   |
//   | ---------------- | --------------------------------------- | ----------------------------------------------- |
//   | ShellPageTitle   | Layout — above BOTH shells              | the menu's section + the page's part           |
//   | PageTitleFrame   | router.tsx, around /login, /connect-agent | the page's part alone                          |
//   | usePageTitle     | a PAGE                                  | adds its heading and/or its record              |
//
// ⚠ ONLY A FRAME WRITES THE TITLE. A page's usePageTitle with no frame above it does nothing — that is how San Warehouse
// Extension's side panel can mount the web app's LoginPage and keep its own *San Warehouse Extension* tab, and how a
// page's own story leaves the workbench's tab alone.

interface Claims {
  claim(token: number, part: PagePart): void;
  release(token: number): void;
}

const PageTitleContext = createContext<Claims | null>(null);

// The part the current page claimed, and the claim/release pair a page reaches through the context.
function usePageClaims(): [PagePart, Claims] {
  const [current, setCurrent] = useState<PageClaim | null>(null);
  const claims = useMemo<Claims>(
    () => ({
      claim: (token, part) => setCurrent({ token, part }),
      release: (token) => setCurrent((now) => releaseClaim(now, token)),
    }),
    [],
  );

  return [current?.part ?? {}, claims];
}

// Writes the title while the frame is mounted, and gives the tab back the app's name when it goes — a frame that
// unmounts (sign out: the shell goes, /login comes) never leaves its last page's name behind.
function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);

  useEffect(
    () => () => {
      document.title = APP_TITLE;
    },
    [],
  );
}

/**
 * The shell's title — the current team's menu item at this address (nav.ts `activeTitle`, the item the sidebar lights),
 * in the app's language, plus what the page added. Layout mounts it once, above whichever shell mounts.
 */
export function ShellPageTitle({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const { pathname } = useLocation();
  const [part, claims] = usePageClaims();

  useDocumentTitle(shellPageTitle(t, current?.teamType, current?.role, pathname, part));

  return <PageTitleContext.Provider value={claims}>{children}</PageTitleContext.Provider>;
}

/** A page with no menu over it (/login, /connect-agent) — the tab reads its own heading, or the app's name. */
export function PageTitleFrame({ children }: { children: ReactNode }) {
  const [part, claims] = usePageClaims();

  useDocumentTitle(composePageTitle(part));

  return <PageTitleContext.Provider value={claims}>{children}</PageTitleContext.Provider>;
}

let lastToken = 0;

/**
 * What a page adds to the browser tab's title. The shell names the section by itself — a list page calls nothing.
 *
 *   // a detail page — "Pesanan ORD-1234 · PDC Warehouse" once loaded; the section alone while it loads, fails or is
 *   // not found (pass `undefined` then)
 *   usePageTitle({ record: order?.ref });
 *
 *   // a record's sub-page (edit, accept, count, finalize, labels …) — "<its heading> RS-0042 · PDC Warehouse"
 *   usePageTitle({ heading: t("restock.accept.title"), record: restock?.code });
 *
 *   // a page outside the menu — "Profil Saya · PDC Warehouse"
 *   usePageTitle({ heading: t("account.myProfile") });
 *
 * The record's label is its CODE or REF where it has one, else its NAME — never a buyer's name or phone: a tab title
 * lands in the browser's history. Pass the heading through `t()`: it follows the app's language like the section.
 * Outside a frame (ShellPageTitle / PageTitleFrame) it does nothing.
 */
export function usePageTitle({ heading, record }: PagePart): void {
  const claims = useContext(PageTitleContext);
  const [token] = useState(() => ++lastToken);

  useEffect(() => {
    if (claims === null) {
      return;
    }
    claims.claim(token, { heading, record });
  }, [claims, token, heading, record]);

  // Given back only when the page goes (its own effect, so a record arriving re-claims without a release in between).
  useEffect(() => {
    if (claims === null) {
      return undefined;
    }

    return () => claims.release(token);
  }, [claims, token]);
}
