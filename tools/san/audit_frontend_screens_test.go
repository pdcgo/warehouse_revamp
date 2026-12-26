package main

import (
	"path/filepath"
	"strings"
	"testing"
)

// The screen table names screens the app really has: every page directory exists, every address is a route
// router.tsx renders that page on, every role is signed in by the seed, every ready test id is drawn by the app, and
// (#556) every test id a step or typing field finds is one the app can draw — over the REAL checkout, so a route
// renamed, a page moved or a field's id renamed fails here before a run reads it as "never usable" or a timed-out
// field. P1's ten keep their names and order (their baseline entries wait on the tester), and P4 adds the daily
// screens.
func TestAuditScreenTableMatchesTheApp(t *testing.T) {
	root, err := testRoot()
	if err != nil {
		t.Fatal(err)
	}

	problems, err := auditScreenProblems(root, auditScreens)
	if err != nil {
		t.Fatal(err)
	}

	for _, p := range problems {
		t.Error(p)
	}

	first := []string{"rack-detail", "restock-edit", "restock-new", "product-edit", "liability-detail", "profile",
		"warehouse-edit", "shop-detail", "order-create", "team-detail"}

	names := auditScreenNames()
	if len(names) < len(first)+35 {
		t.Fatalf("%d screens, want P1's %d and at least 35 daily ones", len(names), len(first))
	}

	if got := strings.Join(names[:len(first)], " "); got != strings.Join(first, " ") {
		t.Errorf("P1's screens moved: %s", got)
	}

	for _, s := range auditDailyScreens {
		if s.Phase != "P4" || s.Rows != "#126" {
			t.Errorf("%s: a daily screen names its phase and row (%q, %q)", s.Name, s.Phase, s.Rows)
		}
	}
}

// The check itself names each way a screen can miss the app: a route the page is not rendered on, a page directory
// that is not there, a ready test id the app never draws, a role nobody signs in as, a name used twice — and passes a
// screen behind a route component (RestockRoute picks the page by team type), the index route, and a query string.
func TestAuditScreenProblemsNamesWhatDoesNotMatch(t *testing.T) {
	root := fakeRepo(t, map[string]string{
		"frontend/src/router.tsx": `import { lazy } from "react";
const HomePage = lazy(() => import("./pages/home").then((m) => ({ default: m.HomePage })));
const OrdersPage = lazy(() => import("./pages/orders").then((m) => ({ default: m.OrdersPage })));
const RestockSellingPage = lazy(() => import("./pages/restock-selling").then((m) => ({ default: m.RestockSellingPage })));
const RestockWarehousePage = lazy(() => import("./pages/restock-warehouse").then((m) => ({ default: m.RestockWarehousePage })));
function RestockRoute() {
  return current ? <RestockWarehousePage /> : <RestockSellingPage />;
}
export const router = createBrowserRouter([
  { path: "/", element: <AppShell />, children: [
      { index: true, element: <HomePage /> },
      { path: "orders", element: <OrdersPage /> },
      { path: "orders/:orderId", element: <OrdersPage /> },
      { path: "inventories/restock", element: <RestockRoute /> },
  ] },
]);
`,
		"frontend/src/pages/home/index.tsx":              `export function HomePage() { return <p data-testid="home-team" />; }` + "\n",
		"frontend/src/pages/orders/index.tsx":            `export function OrdersPage() { return <div data-testid="orders-table" />; }` + "\n",
		"frontend/src/pages/orders/index.stories.tsx":    `export const S = <div data-testid="orders-ghost" />;` + "\n",
		"frontend/src/pages/restock-selling/index.tsx":   `export function RestockSellingPage() { return <div data-testid={"restock-selling-page"} />; }` + "\n",
		"frontend/src/pages/restock-warehouse/index.tsx": `export function RestockWarehousePage() { return null; }` + "\n",
		"frontend/src/pages/order-form/index.tsx":        `export const F = <div data-testid={edit ? "order-edit-page" : "order-new-page"} />;` + "\n",
	})

	screens := []auditScreenDef{
		{Name: "home", Page: "home", Route: "/", Role: "seller", Ready: `[data-testid="home-team"]`},
		{Name: "orders", Page: "orders", Route: "/orders?tab=all", Role: "seller", Ready: `[data-testid="orders-table"]`},
		{Name: "order", Page: "orders", Route: "/orders/{order}", Role: "seller", Ready: "main"},
		{Name: "restock-selling", Page: "restock-selling", Route: "/inventories/restock", Role: "seller"},
		{Name: "order-new", Page: "orders", Route: "/orders", Role: "seller", Ready: `[data-testid="order-new-page"]`},
		{Name: "wrong-route", Page: "orders", Route: "/order", Role: "seller", Ready: "main"},
		{Name: "no-page", Page: "drafts", Route: "/orders", Role: "seller", Ready: "main"},
		{Name: "restock-warehouse", Page: "restock-warehouse", Route: "/inventories/restock", Role: "wh_owner"},
		{Name: "a-story-id", Page: "orders", Route: "/orders", Role: "seller", Ready: `[data-testid="orders-ghost"]`},
		{Name: "nobody", Page: "home", Route: "/", Role: "picker", Ready: "main"},
		{Name: "home", Page: "home", Route: "/", Role: "seller", Ready: "main"},
	}

	problems, err := auditScreenProblems(root, screens)
	if err != nil {
		t.Fatal(err)
	}

	want := []string{
		"wrong-route: route /order is none of the routes router.tsx renders pages/orders on",
		"no-page: no page frontend/src/pages/drafts/index.tsx",
		`restock-warehouse: its usable rule waits on test id "restock-warehouse-page"`,
		`a-story-id: its usable rule waits on test id "orders-ghost"`,
		`nobody: role "picker" is no role the seed signs in`,
		"home: a second screen of that name",
	}

	if len(problems) != len(want) {
		t.Fatalf("%d problem(s), want %d:\n%s", len(problems), len(want), strings.Join(problems, "\n"))
	}

	for i, w := range want {
		if !strings.HasPrefix(problems[i], w) {
			t.Errorf("problem %d: %q, want it to start %q", i, problems[i], w)
		}
	}
}

// Every test id a screen's steps and typing fields find is one the app draws (#556) — over the files main.tsx
// reaches (the router's lazy pages, a barrel's re-export; never a story, a story kit or legacy/): a data-testid or an
// object's test-id key as written (the trailing `${suffix}` of `home-action-move${suffix}` may be empty); a template,
// its value written as a {placeholder} or a number; and an id HANDED to a component — a prop, a component's own
// default (`idPrefix = "order-line"`), a `const id`, a local helper's argument (picker("home-pick-products")), an
// arrow (`optionTestId={(team) => …}`) — only as that component draws it: as it is, or with the suffixes it builds on
// that very prop, through every component it hands it on to (Picker's `${testId}-list` to Rows' `-option-`). Named: a
// word renamed before or after a placeholder, a value replaced by a word or left out, a letter glued on, another
// component's suffix (accept-courier-memo: Memo draws `-memo` on the id IT is handed), a suffix on a data-testid
// (home-page-note), an id used only as a condition or as another id's member (`item.testId`), an id handed to a
// library's component, and an id only a story, a story kit or legacy/ draws.
func TestAuditStepIDsAreOnesTheAppDraws(t *testing.T) {
	bt := func(s string) string { return strings.ReplaceAll(s, "~", "`") }

	root := fakeRepo(t, map[string]string{
		"frontend/src/main.tsx": `import { router } from "./router";` + "\n",
		"frontend/src/router.tsx": `import { lazy } from "react";
const HomePage = lazy(() => import("./pages/home").then((m) => ({ default: m.HomePage })));
export const router = createBrowserRouter([
  { path: "/", element: <AppShell />, children: [{ index: true, element: <HomePage /> }] },
]);
`,
		"frontend/src/pages/home/index.tsx": bt(`import { LineCard } from "./LineCard";
import { Count } from "../../components";
import { Memo } from "../../components/Memo";
import { NoteDialog } from "../../components/NoteDialog";
import { OrderLine } from "../../components/OrderLine";
import { Picker } from "../../components/Picker";
import { ProblemBlock } from "../../components/ProblemBlock";
import { Silent } from "../../components/Silent";
import { TeamSelect } from "../../components/TeamSelect";
import { Toggle } from "../../components/Toggle";

export function HomePage({ pid }: { pid: number }) {
  const picker = (testId: string) => <Picker testId={testId} />;
  const acts = (suffix = "") => [{ testId: ~home-action-move${suffix}~ }];
  return (
    <main data-testid="home-page">
      {picker("home-pick-products")}
      <LineCard index={0} />
      <ProblemBlock testId={~accept-problem-block-${pid}~} noteTestId={~accept-problem-note-${pid}~} />
      <Count testId={~accept-broken-${pid}~} />
      <NoteDialog testId="accept-courier" />
      <Memo testId="memo-box" />
      <Toggle testId="accept" value={pid} />
      <TeamSelect optionTestId={(team) => ~team-select-option-${team.teamCode}~} />
      <Silent testId="home-silent" />
      <Lib.Widget testId="home-widget" />
      <OrderLine index={0} />
      <section data-testid="home-section" />
    </main>
  );
}
`),
		"frontend/src/pages/home/LineCard.tsx": bt(`export function LineCard({ index }: { index: number }) {
  const id = ~restock-line-${index}~;
  return <textarea data-testid={~${id}-note~} />;
}
`),
		"frontend/src/components/index.ts":  `export { Count } from "./Count";` + "\n",
		"frontend/src/components/Count.tsx": `export const Count = ({ testId }) => <input data-testid={testId} />;` + "\n",
		"frontend/src/components/Memo.tsx": bt(
			`export const Memo = ({ testId }) => <i data-testid={~${testId}-memo~} />;` + "\n"),
		"frontend/src/components/NoteDialog.tsx": bt(
			`export const NoteDialog = ({ testId }) => <textarea data-testid={testId ? ~${testId}-note~ : undefined} />;` + "\n"),
		"frontend/src/components/OrderLine.tsx": bt(`import { Count } from "./Count";
export function OrderLine({ index, idPrefix = "order-line" }) {
  return <Count testId={~${idPrefix}-qty-${index}~} />;
}
`),
		"frontend/src/components/Picker.tsx": bt(`import { Rows } from "./Rows";
export function Picker({ testId }) {
  return (
    <>
      <button data-testid={testId} />
      <Rows testId={~${testId}-list~} />
    </>
  );
}
`),
		"frontend/src/components/Rows.tsx": bt(
			`export const Rows = ({ testId, p }) => <li data-testid={~${testId}-option-${p.id}~} />;` + "\n"),
		"frontend/src/components/ProblemBlock.tsx": bt(`export const ProblemBlock = ({ testId, noteTestId }) => (
  <>
    <button data-testid={~${testId}-edit~}>Don't</button>
    <textarea data-testid={noteTestId} />
  </>
);
`),
		"frontend/src/components/Silent.tsx": `export const Silent = ({ testId, item }) => <b data-testid={item.testId} />;` + "\n",
		"frontend/src/components/TeamSelect.tsx": `export function TeamSelect({ optionTestId }) {
  return <li data-testid={optionTestId?.(team)} />;
}
`,
		"frontend/src/components/Toggle.tsx": bt(
			`export const Toggle = ({ testId, value }) => <b data-testid={~${testId}-${value}~} />;` + "\n"),
		"frontend/src/components/Times.tsx":        bt(`export const Times = ({ n }) => <b>{~${n}x~}</b>;` + "\n"),
		"frontend/src/legacy/pages/old/index.tsx":  `export const Old = () => <div data-testid="legacy-only" />;` + "\n",
		"frontend/src/pages/home/stories/kit.tsx":  `export const K = <div data-testid="home-kit-ghost" />;` + "\n",
		"frontend/src/features/home/storyHome.ts":  `export const args = { testId: "home-story-ghost" };` + "\n",
		"frontend/src/pages/home/Home.stories.tsx": `export const S = <div data-testid="home-stories-ghost" />;` + "\n",
	})

	screens := []auditScreenDef{{
		Name: "home", Page: "home", Route: "/", Role: "seller",
		Save: &auditInteraction{
			Name:  "save",
			Setup: []auditStep{stepClick("home-action-move"), stepClick("team-select-option-{warehouse_code}")},
			Steps: []auditStep{
				stepClick("accept-problem-block-{p}-edit"), stepClick("home-kit-ghost"),
				stepClickAt(`[data-testid="accept-courier-note"] textarea`), stepClickAt(`[data-testid^="home-"]`),
			},
		},
		Probes: []auditInteraction{{Name: "pick", Steps: []auditStep{
			stepClick("home-pick-products"), stepWait("restock-line-0-note"), stepEscape(), stepClick("home-story-ghost"),
			stepClick("home-stories-ghost"),
		}}},
		Typing: []auditTypingField{
			{Name: "broken", TestID: "accept-broken-{p}"},
			{Name: "note", TestID: "accept-problem-note-{p}", Setup: []auditStep{stepClick("accept-problem-block-{p}-edti")}},
			{Name: "renamed", TestID: "accept-recieved-{p}"},
			{Name: "a word for the value", TestID: "accept-broken-count"},
			{Name: "a letter for the value", TestID: "accept-broken-x"},
			{Name: "the value left out", TestID: "accept-broken-"},
			{Name: "a letter glued on", TestID: "home-action-movex"},
			{Name: "courier", TestID: "accept-courier-note"},
			{Name: "the toggle", TestID: "accept-{p}"},
			{Name: "the toggle's word", TestID: "accept-open"},
			{Name: "another component's suffix", TestID: "accept-courier-memo"},
			{Name: "the memo's own", TestID: "memo-box-memo"},
			{Name: "a suffix on a data-testid", TestID: "home-page-note"},
			{Name: "a data-testid", TestID: "home-section"},
			{Name: "a condition only", TestID: "accept-courier"},
			{Name: "handed to nothing that draws it", TestID: "home-silent"},
			{Name: "handed to a library's component", TestID: "home-widget"},
			{Name: "a default handed on", TestID: "order-line-qty-0"},
			{Name: "handed on with a suffix", TestID: "home-pick-products-list-option-{p}"},
			{Name: "a legacy screen's", TestID: "legacy-only"},
		},
	}}

	problems, err := auditScreenProblems(root, screens)
	if err != nil {
		t.Fatal(err)
	}

	want := []string{
		`home: the save's step 2 (click) finds test id "home-kit-ghost"`,
		`home: probe "pick"'s step 4 (click) finds test id "home-story-ghost"`,
		`home: probe "pick"'s step 5 (click) finds test id "home-stories-ghost"`,
		`home: typing field "note"'s setup step 1 (click) finds test id "accept-problem-block-{p}-edti"`,
		`home: typing field "renamed" finds test id "accept-recieved-{p}"`,
		`home: typing field "a word for the value" finds test id "accept-broken-count"`,
		`home: typing field "a letter for the value" finds test id "accept-broken-x"`,
		`home: typing field "the value left out" finds test id "accept-broken-"`,
		`home: typing field "a letter glued on" finds test id "home-action-movex"`,
		`home: typing field "the toggle's word" finds test id "accept-open"`,
		`home: typing field "another component's suffix" finds test id "accept-courier-memo"`,
		`home: typing field "a suffix on a data-testid" finds test id "home-page-note"`,
		`home: typing field "a condition only" finds test id "accept-courier"`,
		`home: typing field "handed to nothing that draws it" finds test id "home-silent"`,
		`home: typing field "handed to a library's component" finds test id "home-widget"`,
		`home: typing field "a legacy screen's" finds test id "legacy-only"`,
	}

	if len(problems) != len(want) {
		t.Fatalf("%d problem(s), want %d:\n%s", len(problems), len(want), strings.Join(problems, "\n"))
	}

	for i, w := range want {
		if !strings.HasPrefix(problems[i], w) {
			t.Errorf("problem %d: %q, want it to start %q", i, problems[i], w)
		}
	}
}

// --files reaches every screen of the table through its own page (the REAL checkout's imports, `san test affected`'s
// mapping): a change to a daily screen's page is judged on that screen, a page two screens share on both — and a
// backend handler reaches a daily screen through the RPC its measured requests call.
func TestAuditFilesReachEveryScreenThroughItsPage(t *testing.T) {
	root, err := testRoot()
	if err != nil {
		t.Fatal(err)
	}

	base := map[string]auditMeasure{
		"expenses": {Screen: "expenses", ByMethod: map[string]int{"ExpenseService/ExpenseList": 1}},
	}

	fx, err := newAuditFileIndex(root, auditScreens, base)
	if err != nil {
		t.Fatal(err)
	}

	for _, s := range auditScreens {
		f := "frontend/src/pages/" + s.Page + "/index.tsx"

		r := fx.file(f)
		if !contains(r.Screens, s.Name) {
			t.Errorf("%s does not reach %s (it reaches %v — %s)", f, s.Name, r.Screens, r.How)
		}
	}

	shared := fx.file("frontend/src/pages/products/index.tsx")
	if !contains(shared.Screens, "products") || !contains(shared.Screens, "warehouse-products") {
		t.Errorf("the products page reaches both of its screens: %v", shared.Screens)
	}

	queue := fx.file("frontend/src/pages/pick-queue/index.tsx")
	if strings.Join(queue.Screens, " ") != "warehouse-orders" {
		t.Errorf("the warehouse's order queue reaches only its screen: %v (%s)", queue.Screens, queue.How)
	}

	// Aplikasi and an app's own page (#387): the connector's screen, under pages/apps/detail, reaches the app's page.
	connector := fx.file("frontend/src/pages/apps/detail/ConnectorAppScreen.tsx")
	if !contains(connector.Screens, "app-detail") {
		t.Errorf("the MCP app's page reaches the app-detail screen: %v (%s)", connector.Screens, connector.How)
	}

	// …and the download page an uploaded app draws (#392) reaches app-detail-upload.
	download := fx.file("frontend/src/pages/apps/detail/AppDetailPage.tsx")
	if !contains(download.Screens, "app-detail-upload") {
		t.Errorf("an uploaded app's page reaches the app-detail-upload screen: %v (%s)", download.Screens, download.How)
	}

	handler := fx.file("backend/services/expense_service/expense_v1/expense_list.go")
	if !contains(handler.Screens, "expenses") {
		t.Errorf("ExpenseList's handler reaches the expenses screen: %v (%s)", handler.Screens, handler.How)
	}
}

// The template is rebuilt when ANY of the seed's Go files changes — P1's and P4's daily ground — and never for a test
// beside them.
func TestAuditTemplateFingerprintTakesEverySeedFile(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "tools", "san")
	daily := filepath.Join(dir, "audit_frontend_seed_daily.go")
	test := filepath.Join(dir, "audit_frontend_seed_daily_test.go")

	writeFile(t, filepath.Join(dir, "audit_frontend_seed.go"), "package main\n")
	writeFile(t, daily, "package main\n")
	writeFile(t, test, "package main\n")

	fp := func() string {
		got, err := auditTemplateFingerprint(root)
		if err != nil {
			t.Fatal(err)
		}

		return got
	}

	first := fp()

	writeFile(t, test, "package main // changed\n")

	if fp() != first {
		t.Fatal("a test beside the seed moved the fingerprint")
	}

	writeFile(t, daily, "package main // more orders\n")

	if fp() == first {
		t.Fatal("changing the daily seed did not move the fingerprint")
	}
}

// Every screen's address and steps are built from the seed's own ids — none left a {placeholder} once the seed made
// its ground — and the daily screens open the ids P4 seeded: the first order on the seller's page, the second on the
// crew's (its save moves that order on), the second open restock on the accept form (restock-edit saves the first),
// and the built-in MCP app the seed read back by its key (#387) and the uploaded app AppCreate answered (#392), and
// Terima Retur the returned parcel with its first line typed in (#431), that line's ids keyed by its product (#554) —
// a typed field's test id and its setup's too.
func TestAuditPlaceholdersFillEveryScreen(t *testing.T) {
	ids := &auditSeedIDs{WarehouseTeam: 2, SellingTeam: 3, OpenRestock: 4, Racks: map[string]uint64{"A": 1, "B": 2},
		Users: map[string]string{"cs1": "auditcs1"}, UserIDs: map[string]uint64{"cs1": 12},
		Products: []uint64{21, 22}, Shops: []uint64{31}, Accepted: []uint64{41}, Open: []uint64{4, 5},
		Suppliers: []uint64{61}, Accounts: []uint64{71},
		Daily: &auditDailyIDs{Orders: []uint64{81, 82}, Batch: 91, OpnameSession: 92, MCPApp: 93, UploadApp: 94,
			ReturnOrder: 95, ReturnItems: []uint64{96, 97}, ReturnProducts: []uint64{98, 99}}}

	values := auditPlaceholders(ids)

	want := map[string]string{"order": "81", "warehouse_order": "82", "open_restock_2": "5", "accepted_restock": "41",
		"supplier": "61", "account": "71", "cs1_id": "12", "batch": "91", "opname_session": "92", "mcp_app": "93",
		"upload_app": "94", "return_order": "95", "return_product": "98"}

	for k, v := range want {
		if values[k] != v {
			t.Errorf("{%s} = %q, want %q", k, values[k], v)
		}
	}

	seat := &auditSeat{APIPort: 8251, UIPort: 5251}
	plan := buildAuditPlan(seat, auditScreens, ids, map[string]string{}, 1, false)

	for _, s := range plan.Screens {
		left := []string{s.URL}
		if s.Save != nil {
			for _, st := range s.Save.Steps {
				left = append(left, st.TestID, st.Selector)
			}
		}

		for _, f := range s.Typing {
			left = append(left, f.TestID)

			for _, st := range f.Setup {
				left = append(left, st.TestID, st.Selector, st.Value)
			}
		}

		for _, x := range left {
			if auditPlaceholderRe.MatchString(x) {
				t.Errorf("%s: %q keeps a placeholder", s.Name, x)
			}
		}
	}
}

// A screen's first History row names the phase that added it — P1's ten "first baseline (P1)", P4's daily screens
// "(P4)" — so the md says when the screen joined the audit.
func TestAuditFirstHistoryRowNamesThePhase(t *testing.T) {
	m := auditMeasure{Screen: "orders", RequestsScreen: 13}

	if got := historyRow(m, nil, "P4").Change; got != "first baseline (P4)" {
		t.Errorf("a daily screen's first row: %q", got)
	}

	if got := historyRow(m, nil, "").Change; got != "first baseline (P1)" {
		t.Errorf("a P1 screen's first row: %q", got)
	}

	prev := m
	if got := historyRow(m, &prev, "P4").Change; got != "no change past a threshold" {
		t.Errorf("a later row names what changed, not the phase: %q", got)
	}
}
