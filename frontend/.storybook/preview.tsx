import type { ReactNode } from "react";
import { useEffect, useMemo } from "react";

import { Box, ChakraProvider } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Decorator, Preview } from "@storybook/react-vite";
import { MINIMAL_VIEWPORTS } from "storybook/viewport";
import { MemoryRouter } from "react-router-dom";

import { PendingMarksProvider } from "../src/features/pending/PendingMarks";
import { Toaster } from "../src/components/feedback/Toaster";
import { AuthProvider } from "../src/features/auth/AuthContext";
import { clearToken, setToken } from "../src/features/auth/tokenStorage";
import {
  resetLiabilityPayments,
  resetLiabilityTerms,
  resetOrderNotes,
  resetSettlementImports,
  resetShipmentChannels,
  stubUploads,
} from "./stubTransport";
import { TeamProvider } from "../src/features/team/TeamContext";
import { RECENT_TEAMS_KEY } from "../src/layouts/teamSwitcherModel";
import { resetFinancialAccounts } from "./financialAccountStub";
import { resetSessionScenario } from "./sessionScenario";
import { resetDuplicateRefStub } from "./duplicateRefStub";
import { resetSettlementScenario } from "./settlementScenario";
import { resetOrderAnswerStub } from "./orderAnswerStub";
import { resetUserStub } from "./userStub";
import { resetTeamCodeStub } from "./teamCodeStub";
import { resetTeamMarkStub } from "./teamMarkStub";
import { resetSupplierStub } from "./supplierStub";
import { resetSupplierGoodsStub } from "./supplierGoodsStub";
import { resetShopStub } from "./shopStub";
import { resetShopEntries } from "./shopEntriesStub";
import { resetCategoryStub } from "./categoryStub";
import { resetProductStub } from "./productStub";
import { resetRestockStub } from "./restockStub";
import { resetWarehouseTransferStub } from "./warehouseTransferStub";
import { resetCustomShipmentStub } from "./customShipmentStub";
import { resetOpnameStub } from "./opnameStub";
import { resetFoundRequestStub } from "./foundRequestStub";
import { resetExpenseStub } from "./expenseStub";
import { resetWarehouseStockStub } from "./warehouseStockListStub";
import { resetProductReprintStub } from "./productReprintStub";
import { resetBundleStub } from "./bundleStub";
import { resetProductScenario } from "./productScenario";
import { resetRackStub } from "./rackStub";
import { resetBatchStub } from "./batchStub";
import { resetReturnConfigurationStub, resetReturnMapStub } from "./returnConfigurationStub";
import { resetWarehouseFeeStub } from "./warehouseFeeStub";
import { resetAppStub } from "./appStub";
import { resetAgentStub } from "./agentStub";
import { resetNotificationStub } from "./notificationStub";
import { fillsPhoneCss } from "../src/layouts/shell";
import { SYSTEM_FONT_STACK, system } from "../src/theme";
import i18n from "../src/i18n/config";
import type { Lang } from "../src/i18n/language";
import { configure } from "storybook/test";

// A FIND WAITS 5 s, NOT TESTING LIBRARY'S 1 s (#348). A wait right after a server read — a debounced search (250 ms,
// then the read), a scan's look-up — is met well inside a second on a quiet machine, but not under a full run's load:
// the 2026-12-09 full runs went red on supplier-discover's "Not the team's name" that way (3/3 alone), and holding
// every searched read for 1.5 s turned 81 stories red. A wait already met returns at once, so only a failing story pays
// the 5 s; a wait that must give up sooner says so itself (`{ timeout: N }`).
configure({ asyncUtilTimeout: 5000 });

// The toolbar's Language, as the app's Lang. Anything but "id" is English — the default every story's
// play() asserts against.
function langOf(globals: Record<string, unknown>): Lang {
  return globals.locale === "id" ? "id" : "en";
}

// The app shell, minus the app.
//
// A story renders a component inside the SAME providers main.tsx gives it — the real theme, a real
// QueryClient, the real i18n catalogues — because a component that only looks right under a
// story-only theme is a component whose story proves nothing.
//
// ⚠ THE HOOKS LIVE IN A COMPONENT, NOT IN THE DECORATOR. A Storybook decorator is a plain function
// that the renderer CALLS, not an element it mounts, so `useMemo`/`useEffect` written directly in a
// decorator body run with no React dispatcher and throw "Cannot read properties of null (reading
// 'useEffect')". The failure is also intermittent — it depends on whether the story happens to
// re-render — which makes it worth stating rather than rediscovering.
function StoryProviders({
  colorMode,
  font,
  lang,
  ownRouter,
  pageGutter,
  pendingMarks,
  children,
}: {
  colorMode: "light" | "dark";
  font: "lato" | "system";
  lang: Lang;
  ownRouter: boolean;
  pageGutter: boolean;
  pendingMarks: boolean;
  children: ReactNode;
}) {
  // A FRESH client per story. Sharing one would let a picker's options survive into the next story
  // and make a fetch that never happened look like it did — the cross-test leak that is hardest to
  // spot, because the story passes.
  //
  // The one deliberate difference from the app is `retry: false`. The app retries once so a dropped
  // connection is not an error the operator has to see; a story asserting the ERROR state would
  // otherwise sit through a pointless second attempt before the assertion could pass.
  const queryClient = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } }),
    [],
  );

  useEffect(() => () => queryClient.clear(), [queryClient]);

  // Color mode is one class on <html> (src/lib/colorMode.ts), so the toolbar switch runs the same
  // single line the app's own toggle does. Driving it from a global means every story can be
  // reviewed in both modes — something the hand-written gallery could not do.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", colorMode === "dark");
  }, [colorMode]);

  // The toolbar's Language drives i18n with the same `changeLanguage` the app's own switcher calls
  // (useLanguage, src/i18n/language.ts) — minus its localStorage write, so browsing in Indonesian
  // leaves no preference behind. Switching re-renders the open story in place; a NEW story is set
  // before it renders, in `beforeEach`.
  useEffect(() => {
    document.documentElement.lang = lang;
    void i18n.changeLanguage(lang);
  }, [lang]);

  // ⚠ TEMPORARY — a before/after switch while the typeface is being decided; remove it once Lato is
  // settled. "System" overrides the two font variables the theme emits with the old stack, inline on
  // <html> so it beats the `:root` rule; "Lato" removes the override and the theme applies again.
  useEffect(() => {
    const root = document.documentElement.style;

    if (font === "system") {
      root.setProperty("--chakra-fonts-body", SYSTEM_FONT_STACK);
      root.setProperty("--chakra-fonts-heading", SYSTEM_FONT_STACK);
    } else {
      root.removeProperty("--chakra-fonts-body");
      root.removeProperty("--chakra-fonts-heading");
    }
  }, [font]);

  // A PAGE gets the gutter the desktop shell gives it in the app (`p="page"` on DesktopLayout's
  // <main>), so a page story reads the way the screen does. Everything else is `fullscreen` (see
  // `parameters.layout`) — a shell fills the frame, and a component sits flush.
  //
  // It lives here, inside ChakraProvider, rather than in a decorator of its own: `p="page"` is a theme
  // token, and resolving it must not depend on the order decorators happen to wrap in.
  // ⚠ INSIDE THE GUTTER, so turning the marks off changes what is drawn and nothing about where.
  // Wrapping outside would leave the page's padding keyed to a subtree that may now render nothing.
  const marked = <PendingMarksProvider show={pendingMarks}>{children}</PendingMarksProvider>;

  // ⚠ THE PHONE SHELL'S GUTTER ON A PHONE — `card`, as MobileLayout's <main> has it — and `page` from `md` up, as
  // DesktopLayout's. A page story on a phone viewport used to get the desktop's 20px, and with a story's own
  // `layout: "padded"` (Storybook's 16px) on top it showed 36px a side where the app has 12 (owner). A page story never
  // sets `layout: "padded"`: the gutter is this.
  // The phone's bottom is deeper, as MobileLayout's: what a page keeps at the foot of the screen (PhoneFoot) reckons with it.
  // A page that fills the phone's screen fills the story's window, as it fills <main> in the app (shell.ts).
  const content = pageGutter ? (
    <Box p={{ base: "card", md: "page" }} pb={{ base: "12", md: "page" }} css={fillsPhoneCss("100dvh")}>
      {marked}
    </Box>
  ) : (
    marked
  );

  return (
    <ChakraProvider value={system}>
      <QueryClientProvider client={queryClient}>
        {/* Several shared components render a router Link in their `action` slot. A MemoryRouter
            costs nothing and turns "story crashed outside a Router" into a non-problem.

            ⚠ BUT IT IS THE WRONG ROUTER FOR SOME STORIES, AND THERE IS NO ROUTER THAT SUITS BOTH.
            `useBlocker` — the unsaved-work guard on the order form — needs a DATA router
            (createMemoryRouter + RouterProvider); the component `<MemoryRouter>` has no data-router
            context and the hook throws "useBlocker must be used within a data router". Nesting one
            inside the other is not an option either: react-router refuses with "You cannot render a
            <Router> inside another <Router>".

            So a story that needs the data router declares `parameters: { dataRouter: true }` and
            builds its own; this decorator then supplies NO router at all. Opt-in rather than
            default, for the same reason `signedIn` is: a data router means naming routes, and the
            ~40 stories that only render a Link should not have to. */}
        {ownRouter ? content : <MemoryRouter>{content}</MemoryRouter>}
        {/* Outside the router deliberately — a toast is chrome, it renders no Link, and keeping it
            out is what lets the branch above swap routers without moving it. */}
        <Toaster />
      </QueryClientProvider>
    </ChakraProvider>
  );
}

const withProviders: Decorator = (Story, context) => (
  <StoryProviders
    colorMode={context.globals.colorMode === "dark" ? "dark" : "light"}
    font={context.globals.font === "system" ? "system" : "lato"}
    lang={langOf(context.globals)}
    ownRouter={context.parameters.dataRouter === true}
    // Default ON, and the default is the one that matters — see `features/pending/PendingMarks`.
    pendingMarks={context.globals.pendingMarks !== "off"}
    // The live app's pages only — `Legacy/Pages/*` and `LegacyWarehouse/Pages/*` stay fullscreen.
    pageGutter={context.title.startsWith("Pages/")}
  >
    <Story />
  </StoryProviders>
);

// OPT-IN, via `parameters: { signedIn: true }` — not global, and that is the point.
//
// `useTeam()` THROWS outside a TeamProvider, so a component that reads the current team cannot be
// storied without one. But the provider chain is not free: AuthProvider does a CheckAccess on mount
// and TeamProvider then loads the caller's memberships, so every story would pay two requests and a
// `ready` gate for context all but one of them never touches.
//
// The token is planted before the providers mount because AuthProvider only calls CheckAccess when
// there IS one — with no token it settles as signed-out and TeamProvider yields no current team.
const withSignedIn: Decorator = (Story, context) => {
  if (!context.parameters.signedIn) {
    return <Story />;
  }

  setToken("storybook-token", false);

  return (
    <AuthProvider>
      <TeamProvider>
        <Story />
      </TeamProvider>
    </AuthProvider>
  );
};

// ── BIGINT ARGS BREAK THE CONTROLS PANEL ────────────────────────────────────────────────────────
//
// Storybook infers a control from the ARG'S VALUE. `bigint` is not one of the types it knows, so it
// falls back to the object control — and that control renders by calling `JSON.stringify`, which
// throws `TypeError: Do not know how to serialize a BigInt`. The throw is caught by the panel's error
// boundary, so the symptom is the whole Controls tab reading **"This addon has errors"** rather than
// anything naming the arg or the story.
//
// That is most of this design system: every id on the wire is a `uint64`, which protobuf-es maps to
// `bigint`, so `teamId`, `warehouseId`, `value: bigint[]` and friends are on nearly every picker.
//
// So the fix is global rather than per-story. An enhancer looks at each story's initial args and
// turns the CONTROL off for anything holding a bigint — the row still appears in the table with its
// type and description, it simply is not editable. Editing an opaque id by hand was never a useful
// thing to do anyway; what the panel is for here is showing what a story was given.
//
// ⚠ Do NOT "fix" this by making the args plain numbers. `Number` loses precision above 2^53 and the
// components genuinely take `bigint` — a story that lied about the type would be testing a different
// component from the one that ships.
function holdsBigInt(value: unknown, depth = 0): boolean {
  if (typeof value === "bigint") {
    return true;
  }

  // Two levels is enough for the shapes that actually occur (an array of ids, an object of ids) and
  // keeps a cyclic or huge arg from turning this into a deep walk on every story render.
  if (depth >= 2 || value === null || typeof value !== "object") {
    return false;
  }

  return Object.values(value as Record<string, unknown>).some((v) => holdsBigInt(v, depth + 1));
}

// ── THE REAL CLIPBOARD IS NOT AVAILABLE TO THE TEST RUNNER ──────────────────────────────────────
//
// `navigator.clipboard.writeText` requires the document to be FOCUSED and the clipboard-write
// permission. A headless Vitest browser reliably has neither, so every copy-to-clipboard component
// (RefIdBadge, CopyText, CopyNumber) rejects with `NotAllowedError` — and because zag fires the write
// from inside a state-machine action, nothing awaits that promise. It surfaces as an UNHANDLED
// REJECTION, which Vitest reports separately from the tests and explicitly warns "might cause false
// positive tests".
//
// So the runner gets a stub instead of the platform API. It does two jobs:
//
//  1. It RESOLVES, so the component reaches its copied state and the confirmation UI is testable at
//     all — with the real API rejecting, the check-mark branch could never be exercised.
//  2. It RECORDS the written value on `window.__copiedText`, which is what makes the rule worth
//     testing testable: CopyNumber renders "Rp 1,5jt" and must copy `1500000`. Asserting on the
//     rendered text proves nothing about what landed on the clipboard.
//
// It is reinstalled per story rather than once, so a value copied in one story cannot be read as
// this story's.
function stubClipboard() {
  const stub = {
    writeText: (text: string) => {
      (window as unknown as { __copiedText?: string }).__copiedText = text;
      return Promise.resolve();
    },
    readText: () => Promise.resolve((window as unknown as { __copiedText?: string }).__copiedText ?? ""),
  };

  (window as unknown as { __copiedText?: string }).__copiedText = undefined;
  // `navigator.clipboard` is a read-only accessor, so assignment silently does nothing in some
  // engines and throws in strict mode — it has to be redefined.
  Object.defineProperty(navigator, "clipboard", { value: stub, configurable: true, writable: true });
}

const preview: Preview = {
  // Applied right-to-left, so `withSignedIn` runs INSIDE the Chakra/query providers it depends on.
  decorators: [withProviders, withSignedIn],
  argTypesEnhancers: [
    (context) => {
      const argTypes = { ...context.argTypes };

      for (const [name, value] of Object.entries(context.initialArgs ?? {})) {
        if (holdsBigInt(value)) {
          argTypes[name] = { ...argTypes[name], name, control: false };
        }
      }

      return argTypes;
    },
  ],
  initialGlobals: {
    colorMode: "light",
    font: "lato",
    locale: "en",
    pendingMarks: "on",
  },
  globalTypes: {
    colorMode: {
      description: "The app's light/dark mode",
      toolbar: {
        title: "Color mode",
        icon: "circlehollow",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
        dynamicTitle: true,
      },
    },
    // The UI language, for reviewing a screen in Bahasa Indonesia.
    //
    // ⚠ ENGLISH IS THE DEFAULT, AND THE TESTS DEPEND ON IT: every play() asserts English text, and
    // `npm run test:stories` runs at the default. Browsing in Indonesian therefore shows those checks
    // FAILING in the Interactions panel — expected, and nothing to fix. The ~10 keys `id.json` lacks
    // fall back to English.
    locale: {
      description: "The app's UI language",
      toolbar: {
        title: "Language",
        icon: "globe",
        items: [
          { value: "en", title: "English" },
          { value: "id", title: "Bahasa Indonesia" },
        ],
        dynamicTitle: true,
      },
    },
    // THE BUILD-STATUS MARKS — the ⚠ badges and the folded strip above them (owner, 2026-09-29).
    //
    // ⚠ THIS IS THE ONLY PLACE THEY CAN BE TURNED OFF, and deliberately: the marks tell somebody that a
    // figure on their screen is invented, so a person using the warehouse must never be able to switch
    // that off. The audience for the switch is the person REVIEWING a layout, and a row of triangles is
    // the loudest thing on a table while being no part of the design.
    //
    // ⚠ SHOWN IS THE DEFAULT AND THE TESTS RUN AT IT. `npm run test:stories` asserts on marks in
    // several screens; browsing with them hidden shows those checks failing in the Interactions panel,
    // the same way browsing in Indonesian does.
    pendingMarks: {
      description: "The ⚠ marks for what a screen cannot do yet",
      toolbar: {
        title: "Pending marks",
        icon: "alert",
        items: [
          { value: "on", title: "Shown" },
          { value: "off", title: "Hidden" },
        ],
        dynamicTitle: true,
      },
    },
    // ⚠ TEMPORARY — see the font effect in StoryProviders.
    font: {
      description: "The app typeface — Lato, or the system stack it replaced",
      toolbar: {
        title: "Font",
        icon: "paragraph",
        items: [
          { value: "lato", title: "Lato" },
          { value: "system", title: "System (before)" },
        ],
        dynamicTitle: true,
      },
    },
  },
  async beforeEach(context) {
    // The language, set BEFORE the story renders. The Sidebar and MenuSheet stories carry the app's
    // real language switcher, which persists its choice — without this, a story that clicks it would
    // leave every later story in Indonesian.
    localStorage.removeItem("warehouse.lang");
    await i18n.changeLanguage(langOf(context.globals));
    // (The courier catalogue needs no reset here since #121: it is a query now, and every story gets a fresh
    // QueryClient — StoryProviders above.)
    // The persisted color-mode override: module and storage state survive between stories in one browser tab, so a
    // story that toggles the mode would otherwise decide the mode for every story that runs after it.
    localStorage.removeItem("wh-color-mode");
    // …and for the legacy sidebar's collapse preference, which is persisted on purpose (an operator
    // sets it once) and would otherwise leave every later sidebar story rendering collapsed.
    localStorage.removeItem("legacy-sidebar-collapsed");
    // …and the desktop sidebar's, persisted the same way (the-sidebar-collapses-to-its-icons).
    localStorage.removeItem("wh-sidebar-collapsed");
    // …and every Analytic report a story left remembered (the-last-report-is-remembered-on-the-device) — one per person
    // per team, so the next bare /analytic story would open it instead of the team's default.
    for (const name of Object.keys(localStorage)) if (name.startsWith("analytic.report.")) localStorage.removeItem(name);
    // …and the team switcher's teams used last (the-workspace-is-a-window-in-the-middle) — one list per person, so a story
    // that picks a team would otherwise open every later window with a *Terakhir dipakai* row of its own.
    for (const name of Object.keys(localStorage)) if (name.startsWith(RECENT_TEAMS_KEY)) localStorage.removeItem(name);
    // …and the print page's labels printed in the last day (a-printed-label-is-remembered-for-a-day): a story that prints
    // would otherwise open every later print page with those orders unticked — the list's stories open it too.
    localStorage.removeItem("print-receipts.printed.v1");
    // …and for the auth token, so a `signedIn` story cannot leave the next one authenticated. The
    // selected team is sessionStorage, and is cleared with it.
    clearToken();
    sessionStorage.clear();
    // The credit-terms table in the stub transport is WRITEABLE, so a story that freezes a team
    // would otherwise decide what every later story renders.
    resetLiabilityTerms();
    // The shipment channel table is writeable too — a story that deletes jne must not delete it for the next.
    resetShipmentChannels();
    // …and the order notes, which Add Note writes — a note added in one story must not be on the next one's order.
    resetOrderNotes();
    // …and the payments table, which a story that REJECTS a claim writes to. Without this, whether a
    // pending payment still offers Confirm/Reject would depend on story order.
    resetLiabilityPayments();
    // …and the imported-files table, which every story that runs an import adds a row to — and its
    // scenario flags (no primary CS, a wrong-shop file), which one story sets for itself alone.
    resetSettlementImports();
    // …and the financial accounts, whose ledger a transfer, a reconcile or an archive writes to.
    resetFinancialAccounts();
    // …and who is signed in — a story standing as a CS must not leave the next one a CS.
    resetSessionScenario();
    // …and the duplicate-ref lookup's extra orders, its failure switch and its call log (duplicateRefStub.ts).
    resetDuplicateRefStub();
    // …and the order page's settlement reads and their refusal switch (settlementScenario.ts).
    resetSettlementScenario();
    // …and OrderCreate's scripted answers — a held (slow) Create is dropped, so it never lands in the next story.
    resetOrderAnswerStub();
    resetUserStub();
    // …and the suppliers and their channels, which a create, an edit or a delete writes to.
    resetSupplierStub();
    resetSupplierGoodsStub();
    resetShopStub();
    // …and Shop Entries' book, which a Reverse writes to (shopEntriesStub.ts).
    resetShopEntries();
    // …and the category tree, which the category screen's create, edit and delete write to.
    resetCategoryStub();
    // …and the catalogue, which a product create, edit, archive or restore writes to.
    resetProductStub();
    // …and the restocks, which every create, edit, sign-for, accept, lost and cancel writes to.
    resetRestockStub();
    resetWarehouseTransferStub();
    // …and the custom shipments (and what their stub heard and said — customShipmentScenario.ts).
    resetCustomShipmentStub();
    // …and the stock count, which every count, send-back and finalize writes to.
    resetOpnameStub();
    // …and the found requests, which an Adjust found, an approval or a rejection writes to.
    resetFoundRequestStub();
    // …and the expenses, which a record, an adjust or a cancel writes to.
    resetExpenseStub();
    // …and the Stock screen's one switch — a warehouse that has held nothing.
    resetWarehouseStockStub();
    // …and the reprint of changed codes, which a story's Cetak writes to (backlog #151).
    resetProductReprintStub();
    // …and the bundles, which a create, an edit or a delete writes to — and any product a story locked or archived.
    resetBundleStub();
    resetProductScenario();
    // …and the shelves, which a move or a sample on Rack detail writes to.
    resetRackStub();
    // …and the batches, which a story may empty.
    resetBatchStub();
    // …and the return warehouses, which the settings card saves.
    resetReturnConfigurationStub();
    // …and the return maps, which every confirmed pick on the order form writes (the-map-is-written-when-it-is-picked).
    resetReturnMapStub();
    // …and the warehouses' fees, which the settings card saves.
    resetWarehouseFeeStub();
    resetAppStub();
    // …and the AI agents' connections and each team's switch, which a connect, a revoke or the switch writes.
    resetAgentStub();
    // …and the notification feed, which a tap or Tandai Semua Dibaca marks read (notificationStub.ts).
    resetNotificationStub();
    // …and the team codes a team code edit saved (#150), with the former codes it kept.
    resetTeamCodeStub();
    // …and the Prioritas / Riset marks a Teams page story set on a fixture team (#343).
    resetTeamMarkStub();
    // …and the upload store, so a file attached in one story is not still "uploaded" in the next. It
    // also installs the fetch shim that answers the signed-URL PUT in the middle of every upload.
    stubUploads();
    stubClipboard();
  },
  parameters: {
    // No frame padding by default — the `Pages/` gutter is added in StoryProviders instead.
    layout: "fullscreen",
    // Storybook's own sizes, plus the 1440 desktop a story pins a layout at (Finance's `FitsA1440Screen`).
    viewport: {
      options: {
        ...MINIMAL_VIEWPORTS,
        desktop1440: { name: "Desktop 1440", styles: { width: "1440px", height: "900px" }, type: "desktop" },
        // A 1024 screen — the narrow desktop a page beside the open sidebar is drawn at (the warehouse product page, #446).
        desktop1024: { name: "Desktop 1024", styles: { width: "1024px", height: "768px" }, type: "desktop" },
        // The restock warehouse page's table beside the open sidebar (`FitsBesideTheOpenSidebar`, backlog #48).
        desktop1600: { name: "Desktop 1600", styles: { width: "1600px", height: "900px" }, type: "desktop" },
        // The restock detail pages beside the open sidebar on a wide screen (the-delivery-card-stacks-when-the-page-is-narrow).
        desktop1920: { name: "Desktop 1920", styles: { width: "1920px", height: "1080px" }, type: "desktop" },
      },
    },
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
    options: {
      // The sidebar groups mirror `src/components/<group>/` one-for-one, so "where does this live?"
      // and "where do I find it?" have the same answer (CLAUDE.md's design-system rule).
      //
      // Ordered by how often the question gets asked, not alphabetically. Chrome — the app furniture
      // nobody reaches for twice — sits last.
      //
      // The SUBJECT groups lead — Orders, Products, Customers, Teams — and they are the ones
      // organised by what they are ABOUT rather than by kind. Those are the subjects this system is
      // made of, so they are what somebody is most likely to be about to re-implement. Grouping them
      // that way beats splitting them across Pickers and Entity, where a picker sat two folders from
      // the row renderer it mounts.
      //
      // Pages sit BELOW the components they are assembled from — a screen is read after its parts,
      // and the design-system groups are what somebody browses for reuse.
      storySort: {
        order: [
          "Components",
          [
            // The SUBJECT groups lead — an order, and the product, customer and team it is made of,
            // are what somebody is most likely to be about to re-implement. The by-kind groups follow.
            "Orders",
            "Products",
            "Customers",
            "Teams",
            "Pickers",
            "Date & Time",
            "Entity",
            "Badges",
            "Inputs",
            "Feedback",
            "Chrome",
            // ⚠ EVERY GROUP MUST BE LISTED ABOVE, and this is why the wildcard is here rather than
            // implied: a group missing from this list does not disappear, it lands silently at the
            // BOTTOM — below Chrome, past where anybody scrolls — and reads as a story that failed to
            // register. `Orders` spent its first hour there. The `*` at least names the bucket.
            "*",
          ],
          // The shell sits BETWEEN them, in assembly order: it is made of components, and every
          // page is mounted inside it.
          "Layouts",
          "Pages",
          [
            // THE PAGES FOLLOW THE APP'S MENU (owner, 2026-12-10: *"semuanya kepencar-pencar"*) — a team type first,
            // because each team type has a menu of its own (menuSectionsFor, src/layouts/nav.ts), then its menu groups
            // and their lines in the sidebar's order, then a line's screens: its list, one record, then what is done
            // from it. A screen every team has is kept once, under Every Team. The warehouse's order screens stay one
            // folder (the-warehouse-order-pages-share-one-folder), Warehouse › Orders.
            //
            // ⚠ Written out in full: Storybook reads this object STATICALLY from the file, so a shared constant here
            // would not be resolved. A line's screens not listed sort by their folder's path — Accept before List.
            "Warehouse",
            [
              "Products",
              ["List", "Detail", "Reprint Labels", "*"],
              "Orders",
              ["List", "Detail", "Print Labels", "Pick", "*"],
              "Inventories",
              [
                "Restock",
                ["List", "Detail", "Accept", "Labels", "*"],
                "Transfers",
                ["List", "Detail", "Accept", "Pick List", "Labels", "*"],
                "Custom Shipments",
                ["List", "Pick", "*"],
                "Returns",
                ["List", "Detail", "Accept", "*"],
                "Batches",
                ["List", "Detail", "*"],
                "Racks",
                ["List", "Detail", "*"],
                "Stock Opname",
                ["List", "Detail", "Count", "Finalize", "*"],
                "Found Stock",
                "*",
              ],
              "Statement",
              "*",
            ],
            "Selling",
            [
              "Products",
              [
                "My Product",
                ["List", "Detail", "Form", "*"],
                "Discover Product",
                ["List", "Detail", "*"],
                "Bundles",
                ["List", "Detail", "Edit", "*"],
                "Batches",
                ["List", "Detail", "*"],
                "*",
              ],
              "Inventories",
              [
                "Restock",
                ["List", "Detail", "Form", "Reshipping Form", "*"],
                "Transfers",
                ["List", "Detail", "Form", "*"],
                "Custom Shipments",
                ["List", "Detail", "Form", "Inbound", "*"],
                "*",
              ],
              "Suppliers",
              [
                "My Supplier",
                ["List", "Detail", "*"],
                "Discover Supplier",
                ["List", "Detail", "*"],
                "Supplier Report",
                "*",
              ],
              "Shops",
              ["List", "Detail", "*"],
              "Orders",
              ["List", "Detail", "Form", "Drafts", "*"],
              "Settlement",
              [
                "List",
                "Report",
                "Imports",
                ["Detail", "*"],
                "Shop Entries",
                // An order's own settlement — its ledger, as the order's page shows it.
                "Ledger Panel",
                "Add Entry",
                "On Order Detail",
                "Order Page",
                "*",
              ],
              "*",
            ],
            "Root",
            ["Teams", ["List", "Detail", "Warehouse Edit", "*"], "Categories", "Shipping", "Products", "Inventory", "*"],
            "Every Team",
            [
              "Notifications",
              "Analytic",
              "Accounts",
              ["List", "Detail", "Report", "Expenses", "Liability", ["List", "Detail", "*"], "*"],
              "Users",
              ["List", "Detail", "*"],
              "Settings",
              "Apps",
              "*",
            ],
            "Outside the Menu",
            "*",
          ],
          // ⚠ THE WORKBENCH IS THE LIVE APP ONLY (owner). `src/legacy/` and `src/legacy_warehouse/` —
          // the two adopted UIs — used to carry ~185 story files of their own and had their own
          // sections here. They are a staging area, not a design system: nobody reviewed them in the
          // workbench, and their stories made up two thirds of the test suite. The screens are still
          // routed and still compile; they simply have no stories any more, and a new one does not
          // belong there either.
          "*",
        ],
      },
    },
  },
};

export default preview;
