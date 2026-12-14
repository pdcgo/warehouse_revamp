package main

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
)

// The e2e layout in folders (backlog #161): a tree mixing a flat spec, specs in feature folders, helpers in shared/
// (imported as ../shared/x) and at the root, a suite-setup helper in shared/, the fixtures, and run lists naming
// `<folder>/<file>`.
func folderTree(t *testing.T, extra map[string]string) string {
	t.Helper()

	files := map[string]string{
		"proto/warehouse/inventory/v1/rack.proto": `syntax = "proto3";
package warehouse.inventory.v1;
service RackService {
  rpc RackList(RackListRequest) returns (RackListResponse);
  rpc RackCreate(RackCreateRequest) returns (RackCreateResponse);
}
`,
		// flat, at e2e/'s root — as every spec is today
		"frontend/e2e/orders.spec.ts": "import { pickTeam } from \"./shared/pickers\";\n" +
			"test(\"lists\", async () => {});\n",
		"frontend/e2e/inventory.spec.ts":   "test(\"a\", async () => {});\n",
		"frontend/e2e/inventory_x.spec.ts": "test(\"a\", async () => {});\n",
		// in feature folders
		"frontend/e2e/inventory/order_selling_wants_to_cancel.spec.ts": "import { ROOT } from \"../shared/global-setup\";\n" +
			"import { call } from \"../shared/restock_helpers\";\nimport { cell } from \"../xlsx\";\n" +
			"test(\"cancels\", async () => {});\n",
		"frontend/e2e/inventory/orders.spec.ts":                            "test(\"o\", async () => {});\n",
		"frontend/e2e/inventory/restock.spec.ts":                           "test(\"r\", async () => {});\n",
		"frontend/e2e/inventory/restock_warehouse_wants_to_accept.spec.ts": "test(\"r\", async () => {});\n",
		"frontend/e2e/app/auth.spec.ts": "import { ROOT } from \"../shared/global-setup\";\n" +
			"test(\"signs in\", async () => {});\n",
		// helpers: shared/ and the root; restock_helpers imports pickers from its OWN folder
		"frontend/e2e/shared/restock_helpers.ts": "import { pickTeam } from \"./pickers\";\n" +
			"export async function call() { await rpc(\"inventory.v1.RackService/RackCreate\"); }\n",
		"frontend/e2e/shared/pickers.ts": "export function pickTeam() {}\n",
		// a suite-setup helper keeps its rule by name in shared/: its RPC is not folded into the specs
		"frontend/e2e/shared/global-setup.ts": "export const ROOT = 1;\n" +
			"export async function setup() { await rpc(\"inventory.v1.RackService/RackList\"); }\n",
		"frontend/e2e/xlsx.ts":              "export function cell() {}\n",
		"frontend/e2e/fixtures/regions.csv": "id,name\n",
		"frontend/e2e/.auth/root.json":      "{}\n",
		"frontend/e2e/.auth/not_a.spec.ts":  "test(\"never\", async () => {});\n",
		"frontend/e2e/smoke.txt": "## sign in\napp/auth.spec.ts › signs in\n## place an order\n" +
			"inventory/order_selling_wants_to_cancel.spec.ts › cancels\n",
		"frontend/e2e/affected.txt": "frontend/src/lib/money.ts -> inventory/order_selling_wants_to_cancel.spec.ts, " +
			"orders.spec.ts  # the money helper\n",
		"frontend/e2e/coupled.txt": "inventory/restock.spec.ts inventory/restock_warehouse_wants_to_accept.spec.ts  # one db\n",
	}

	for p, c := range extra {
		if c == "" {
			delete(files, p)

			continue
		}

		files[p] = c
	}

	root := fakeRepo(t, files)

	// fakeRepo's own flat auth.spec.ts and smoke.txt: this tree's sign-in spec sits in app/.
	_, keep := extra["frontend/e2e/auth.spec.ts"]
	if !keep {
		err := os.Remove(filepath.Join(root, "frontend", "e2e", "auth.spec.ts"))
		if err != nil {
			t.Fatal(err)
		}
	}

	return root
}

func TestSpecFilesListsTheFoldersByKey(t *testing.T) {
	root := folderTree(t, nil)

	specs, err := specFiles(filepath.Join(root, "frontend"))
	if err != nil {
		t.Fatal(err)
	}

	// Run order: a folder's specs together where its name sorts — inventory/ before inventory.spec.ts and
	// inventory_x.spec.ts (Playwright's walk) — fixtures/, shared/ and .auth/ list nothing.
	want := []string{
		"app/auth.spec.ts",
		"inventory/order_selling_wants_to_cancel.spec.ts",
		"inventory/orders.spec.ts",
		"inventory/restock.spec.ts",
		"inventory/restock_warehouse_wants_to_accept.spec.ts",
		"inventory.spec.ts",
		"inventory_x.spec.ts",
		"orders.spec.ts",
	}

	if strings.Join(specs, " ") != strings.Join(want, " ") {
		t.Errorf("specFiles:\n  got  %v\n  want %v", specs, want)
	}
}

func TestSpecFilesRefusesASpecInSharedOrFixtures(t *testing.T) {
	for _, stray := range []string{"frontend/e2e/shared/pickers.spec.ts", "frontend/e2e/fixtures/old/x.spec.ts"} {
		root := folderTree(t, map[string]string{stray: "test(\"x\", async () => {});\n"})

		_, err := specFiles(filepath.Join(root, "frontend"))
		if err == nil || !strings.Contains(err.Error(), "holds no specs") {
			t.Errorf("%s: want a refusal naming it, got %v", stray, err)
		}
	}
}

func TestRunOrderOnTheFlatTreeIsNameOrder(t *testing.T) {
	// The flat tree's order is exactly the byte order san always batched in — whatever the names.
	flat := []string{"orders.spec.ts", "orders_x.spec.ts", "Orders.spec.ts", "restock.spec.ts", "restock_a.spec.ts",
		"a-b.spec.ts", "a.spec.ts", "a_b.spec.ts", "the_x.spec.ts", "statement.spec.ts", "statement2.spec.ts", "1.spec.ts"}

	got := append([]string(nil), flat...)
	sortSpecs(got)

	want := append([]string(nil), flat...)
	sort.Strings(want)

	if strings.Join(got, " ") != strings.Join(want, " ") {
		t.Errorf("flat run order:\n  got  %v\n  want %v", got, want)
	}

	// The live tree (flat today, folders after #162): sortSpecs agrees with sort.Strings while it is flat.
	live, err := findRepoRoot()
	if err != nil {
		return
	}

	specs, err := specFiles(filepath.Join(live, "frontend"))
	if err != nil {
		t.Fatal(err)
	}

	byName := append([]string(nil), specs...)
	sort.Strings(byName)

	for _, s := range specs {
		if strings.Contains(s, "/") {
			return
		}
	}

	if strings.Join(specs, " ") != strings.Join(byName, " ") {
		t.Error("the flat live tree's specs are not in name order")
	}
}

func TestSpecLessPlacesAFolderWherePlaywrightWalksIt(t *testing.T) {
	// Playwright 1.61 listed this tree (s161 probe) as: a_b, a, app/sign_in, B, inventory/order_selling…, inventory/order,
	// inventory_z, inventory — a folder's specs together, at its name's place. san keeps byte order INSIDE a folder
	// (B and a_b move), and the same folder placement.
	keys := []string{"inventory.spec.ts", "inventory_z.spec.ts", "inventory/order.spec.ts", "a.spec.ts", "B.spec.ts",
		"inventory/order_selling_wants_to_cancel.spec.ts", "app/sign_in.spec.ts", "a_b.spec.ts"}
	sortSpecs(keys)

	want := "B.spec.ts a.spec.ts a_b.spec.ts app/sign_in.spec.ts inventory/order.spec.ts " +
		"inventory/order_selling_wants_to_cancel.spec.ts inventory.spec.ts inventory_z.spec.ts"
	if strings.Join(keys, " ") != want {
		t.Errorf("run order:\n  got  %s\n  want %s", strings.Join(keys, " "), want)
	}
}

func TestPlaywrightsReportsReadAsKeys(t *testing.T) {
	// A --list path as Playwright writes it: with backslashes on Windows, posix on Linux (the e2e PC).
	for _, listed := range []string{`inventory\order.spec.ts`, "inventory/order.spec.ts"} {
		got := specKey(listed)
		if got != "inventory/order.spec.ts" {
			t.Errorf("specKey of the --list path %s = %q", listed, got)
		}
	}

	keys := []string{"order.spec.ts", "inventory/order.spec.ts", "inventory/broken.spec.ts"}

	// An error's absolute location: a Windows run's, and the e2e PC's runner's (its checkout at /work).
	for p, want := range map[string]string{
		`D:\pdcgo\warehouse_revamp\frontend\e2e\inventory\broken.spec.ts`: "inventory/broken.spec.ts",
		`D:\pdcgo\warehouse_revamp\frontend\e2e\inventory\order.spec.ts`:  "inventory/order.spec.ts",
		"/work/frontend/e2e/order.spec.ts":                                "order.spec.ts",
		"/work/frontend/e2e/inventory/broken.spec.ts":                     "inventory/broken.spec.ts",
		"/work/frontend/e2e/inventory/order.spec.ts":                      "inventory/order.spec.ts",
		`D:\pdcgo\warehouse_revamp\frontend\e2e\shared\global-setup.ts`:   "",
		"/work/frontend/e2e/shared/global-setup.ts":                       "",
		`D:\x\frontend\e2e\xinventory\broken.spec.ts`:                     "",
		"/x/frontend/e2e/xinventory/broken.spec.ts":                       "",
	} {
		got := specKeyIn(p, keys)
		if got != want {
			t.Errorf("specKeyIn(%s) = %q, want %q", p, got, want)
		}
	}

	// The --list lines a Windows run prints (s161 probe): the file with backslashes; a Linux run's: posix.
	for _, sep := range []string{`\`, "/"} {
		counts := listedCounts("Listing tests:\n  [chromium] › inventory" + sep + "order.spec.ts:3:32 › D › one\r\n" +
			"  [chromium] › inventory" + sep + "order.spec.ts:4:32 › D › two\n  [chromium] › orders.spec.ts:1:1 › x\n" +
			"Total: 3 tests\n")
		if counts["inventory/order.spec.ts"] != 2 || counts["orders.spec.ts"] != 1 || len(counts) != 2 {
			t.Errorf("listedCounts (separator %s) = %v", sep, counts)
		}
	}
}

func TestTheJSONReportKeysASpecInAFolderByItsPath(t *testing.T) {
	// Playwright's JSON (s161 probe, Windows): `file` posix under e2e/, the file suite's title with backslashes — on
	// Linux the title is posix too.
	for _, title := range []string{`inventory\\order.spec.ts`, "inventory/order.spec.ts"} {
		report := `{"suites": [
  {"title": "` + title + `", "file": "inventory/order.spec.ts", "specs": [], "suites": [
    {"title": "D", "file": "inventory/order.spec.ts", "specs": [
      {"title": "t", "file": "inventory/order.spec.ts", "tests": [{"status": "unexpected", "results": [{"status": "failed", "duration": 2000}]}]}
    ]}
  ]},
  {"title": "orders.spec.ts", "file": "orders.spec.ts", "specs": [
    {"title": "o", "file": "orders.spec.ts", "tests": [{"status": "expected", "results": [{"status": "passed", "duration": 1000}]}]}
  ]}
], "errors": []}`

		p := filepath.Join(t.TempDir(), "r.json")

		err := os.WriteFile(p, []byte(report), 0o644)
		if err != nil {
			t.Fatal(err)
		}

		sum, err := parsePlaywrightJSON(p)
		if err != nil {
			t.Fatal(err)
		}

		if sum.Specs["inventory/order.spec.ts"] == nil || sum.Specs["orders.spec.ts"] == nil || len(sum.Specs) != 2 {
			t.Fatalf("title %s: specs %v, want inventory/order.spec.ts and orders.spec.ts", title,
				keysOfSpecs(sum.Specs))
		}

		if strings.Join(sum.Failures, "|") != "inventory/order.spec.ts › D › t" {
			t.Errorf("title %s: failures %q", title, sum.Failures)
		}
	}
}

func keysOfSpecs(m map[string]*SpecResult) []string {
	var out []string
	for k := range m {
		out = append(out, k)
	}

	sort.Strings(out)

	return out
}

func TestALoadFailureInAFolderNamesItsSpec(t *testing.T) {
	// The s161 probe's report: a throw at load in inventory/, a missing ../shared import in app/ — each by its
	// absolute path: a Windows run's, and the e2e PC's runner's (its checkout at /work).
	for _, files := range [][2]string{
		{`D:\pdcgo\warehouse_revamp\frontend\e2e\inventory\broken.spec.ts`,
			`D:\pdcgo\warehouse_revamp\frontend\e2e\app\missing.spec.ts`},
		{"/work/frontend/e2e/inventory/broken.spec.ts", "/work/frontend/e2e/app/missing.spec.ts"},
	} {
		rep := &playwrightSummary{Errors: []pwError{
			{Message: "Error: boom at load", Location: &pwLocation{File: files[0], Line: 2}},
			{Message: "Error: Cannot find module '../shared/missing'", Location: &pwLocation{File: files[1], Line: 2}},
		}}

		specs := []string{"app/missing.spec.ts", "inventory/broken.spec.ts", "inventory/ok.spec.ts"}

		load, ok := classifyPlaywrightLoad(specs, rep)
		if !ok || len(load) != 2 || load[0].File != "inventory/broken.spec.ts" || load[1].File != "app/missing.spec.ts" {
			t.Fatalf("%s: load failures %v %+v, want inventory/broken.spec.ts and app/missing.spec.ts", files[0], ok,
				load)
		}

		groups := e2eRerunGroups(&BatchResult{Specs: specs, LoadFailed: load})
		if len(groups) != 3 || groups[2][0] != "inventory/ok.spec.ts" {
			t.Errorf("%s: re-run groups %v", files[0], groups)
		}
	}
}

func TestASmokeEntryInAFolderMatchesItsListedTest(t *testing.T) {
	// The --list lines of a Windows run (s161 probe): the file with backslashes, trimmed as listSmoke reads them; a
	// Linux run's (the e2e PC): posix.
	for _, sep := range []string{`\`, "/"} {
		listed := []string{
			"[chromium] › inventory" + sep + "order_selling_wants_to_cancel.spec.ts:3:32 › D › cancels",
			"[chromium] › settlement" + sep + "order_selling_wants_to_cancel.spec.ts:3:32 › D › cancels",
			"[chromium] › auth.spec.ts:12:3 › signs in",
		}

		for _, c := range []struct {
			e    smokeEntry
			want int
		}{
			{smokeEntry{Spec: "inventory/order_selling_wants_to_cancel.spec.ts", Titles: []string{"D", "cancels"}}, 1},
			{smokeEntry{Spec: "auth.spec.ts", Titles: []string{"signs in"}}, 1},
			// a flat name after the move matches nothing — the dry run says so
			{smokeEntry{Spec: "order_selling_wants_to_cancel.spec.ts", Titles: []string{"D", "cancels"}}, 0},
		} {
			got := c.e.listedMatches(listed)
			if got != c.want {
				t.Errorf("separator %s: %s › %v matches %d listed tests, want %d", sep, c.e.Spec, c.e.Titles, got,
					c.want)
			}
		}
	}
}

func TestSpecPatternMatchesEitherSeparator(t *testing.T) {
	// Playwright's --grep reads the title path with the OS's separator: inventory\x.spec.ts on Windows.
	win := " chromium inventory\\order_selling_wants_to_cancel.spec.ts D cancels"
	nix := " chromium inventory/order_selling_wants_to_cancel.spec.ts D cancels"
	e := smokeEntry{Spec: "inventory/order_selling_wants_to_cancel.spec.ts", Titles: []string{"D", "cancels"}}

	for _, title := range []string{win, nix} {
		if !regexp.MustCompile(e.grep()).MatchString(title) {
			t.Errorf("entry grep %s does not match %q", e.grep(), title)
		}

		if !regexp.MustCompile(wholeSpecGrep(e.Spec)).MatchString(title) {
			t.Errorf("whole-spec grep %s does not match %q", wholeSpecGrep(e.Spec), title)
		}
	}

	// A flat key's whole-spec grep never reaches a folder spec of the same name.
	if regexp.MustCompile(wholeSpecGrep("order_selling_wants_to_cancel.spec.ts")).MatchString(win) {
		t.Error("the flat key's whole-spec grep matched the folder spec")
	}

	// A flat key's pattern is its QuoteMeta, as before #161.
	if specPattern("orders.spec.ts") != regexp.QuoteMeta("orders.spec.ts") {
		t.Errorf("flat pattern %s", specPattern("orders.spec.ts"))
	}
}

func TestHelpersInSharedAreTracedFromTheImportingFolder(t *testing.T) {
	root := folderTree(t, nil)

	cases := []struct {
		name, file, specs string
	}{
		// pickers.ts reaches orders.spec.ts directly (./shared/pickers from the root) and the cancel spec through
		// restock_helpers.ts, which imports it from its OWN folder (./pickers).
		{"a shared helper", "frontend/e2e/shared/pickers.ts",
			"inventory/order_selling_wants_to_cancel.spec.ts orders.spec.ts"},
		{"a shared spec helper", "frontend/e2e/shared/restock_helpers.ts", "inventory/order_selling_wants_to_cancel.spec.ts"},
		{"the suite setup in shared/", "frontend/e2e/shared/global-setup.ts",
			"app/auth.spec.ts inventory/order_selling_wants_to_cancel.spec.ts"},
		{"a root helper from a folder (../xlsx)", "frontend/e2e/xlsx.ts", "inventory/order_selling_wants_to_cancel.spec.ts"},
		{"a spec in a folder", "frontend/e2e/inventory/restock.spec.ts", "inventory/restock.spec.ts"},
		{"affected.txt naming a folder spec", "frontend/src/lib/money.ts",
			"inventory/order_selling_wants_to_cancel.spec.ts orders.spec.ts"},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			res, got := affectedSpecs(t, root, c.file)
			if got != c.specs {
				t.Fatalf("specs %q, want %q\nreasons: %v\nuntraced: %v", got, c.specs, res.Specs, res.Untraced)
			}
		})
	}

	ix, err := indexFrontend(root)
	if err != nil {
		t.Fatal(err)
	}

	// The spec helper's RPC is folded into the spec that imports it; the suite setup's is not (it would make every
	// spec reach its RPCs).
	cancel := ix.specs["inventory/order_selling_wants_to_cancel.spec.ts"]
	if !cancel.rpcs["inventory.v1.RackService/RackCreate"] || cancel.rpcs["inventory.v1.RackService/RackList"] {
		t.Errorf("cancel spec's RPCs %v: want RackCreate (its helper's), not RackList (the suite setup's)", cancel.rpcs)
	}

	if ix.specs["app/auth.spec.ts"].rpcs["inventory.v1.RackService/RackList"] {
		t.Error("the suite setup in shared/ was folded into a spec")
	}
}

func TestRunListsNameFolderSpecs(t *testing.T) {
	root := folderTree(t, nil)

	flows, err := readSmoke(root)
	if err != nil {
		t.Fatal(err)
	}

	if len(flows) != 2 || flows[1].Entries[0].Spec != "inventory/order_selling_wants_to_cancel.spec.ts" ||
		flows[1].Entries[0].Line != 4 {
		t.Errorf("smoke flows %+v", flows)
	}

	groups, err := readCoupled(root)
	if err != nil {
		t.Fatal(err)
	}

	if len(groups) != 1 || strings.Join(groups[0], " ") != "inventory/restock.spec.ts inventory/restock_warehouse_wants_to_accept.spec.ts" {
		t.Errorf("coupled %v", groups)
	}

	mapping, err := readAffectedMap(root)
	if err != nil {
		t.Fatal(err)
	}

	if len(mapping) != 1 || strings.Join(mapping[0].specs, " ") != "inventory/order_selling_wants_to_cancel.spec.ts orders.spec.ts" {
		t.Errorf("affected.txt %+v", mapping)
	}
}

func TestARunListNamingAMovedSpecIsRefused(t *testing.T) {
	for _, c := range []struct{ list, text, want string }{
		{"frontend/e2e/smoke.txt", "## sign in\nauth.spec.ts › signs in\n", "line 2: auth.spec.ts — it is app/auth.spec.ts now"},
		{"frontend/e2e/affected.txt", "# x\nfrontend/src/a.ts -> restock_warehouse_wants_to_accept.spec.ts\n",
			"line 2: restock_warehouse_wants_to_accept.spec.ts — it is inventory/restock_warehouse_wants_to_accept.spec.ts now"},
		{"frontend/e2e/coupled.txt", "\nrestock.spec.ts inventory/restock_warehouse_wants_to_accept.spec.ts\n",
			"line 2: restock.spec.ts — it is inventory/restock.spec.ts now"},
		// a spec named by its old folder after a move between folders
		{"frontend/e2e/smoke.txt", "## x\nsettlement/order_selling_wants_to_cancel.spec.ts › cancels\n",
			"line 2: settlement/order_selling_wants_to_cancel.spec.ts — it is inventory/order_selling_wants_to_cancel.spec.ts now"},
	} {
		root := folderTree(t, map[string]string{c.list: c.text})

		var err error

		switch filepath.Base(c.list) {
		case "smoke.txt":
			_, err = readSmoke(root)
		case "affected.txt":
			_, err = readAffectedMap(root)
		default:
			_, err = readCoupled(root)
		}

		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s %q: want the refusal %q, got %v", c.list, c.text, c.want, err)
		}
	}

	// orders.spec.ts sits flat AND in inventory/: the flat line names the flat one — no refusal.
	root := folderTree(t, map[string]string{"frontend/e2e/smoke.txt": "## o\norders.spec.ts › lists\n"})

	_, err := readSmoke(root)
	if err != nil {
		t.Errorf("a line naming an existing flat spec: %v", err)
	}
}

func TestTheNameRulesMatchTheFileNameInAnyFolder(t *testing.T) {
	specs := []string{"app/auth.spec.ts", "app/b.spec.ts", "inventory/orders.spec.ts", "inventory/p.spec.ts",
		"inventory/restock.spec.ts", "inventory/restock_warehouse_wants_to_accept.spec.ts",
		"settlement/restock_selling_wants_to_edit.spec.ts", "teams/x.spec.ts", "teams/y.spec.ts"}

	got := planBatches(specs, 2)

	var b []string
	for _, batch := range got {
		b = append(b, strings.Join(batch, "+"))
	}

	// The restock family together (placed at its first member) — by file name, across folders; orders.spec.ts in its
	// name-order batch like any spec (no spec runs alone since its split, #265).
	want := "app/auth.spec.ts+app/b.spec.ts inventory/orders.spec.ts+inventory/p.spec.ts " +
		"inventory/restock.spec.ts+inventory/restock_warehouse_wants_to_accept.spec.ts+settlement/restock_selling_wants_to_edit.spec.ts " +
		"teams/x.spec.ts+teams/y.spec.ts"
	if strings.Join(b, " ") != want {
		t.Errorf("batches:\n  got  %s\n  want %s", strings.Join(b, " "), want)
	}

	if capFor([]string{"inventory/restock.spec.ts"}) != longSpecCap {
		t.Error("a restock.spec.ts in a folder alone keeps the long cap")
	}

	units := []specUnit{{Specs: []string{"app/a.spec.ts"}}, {Specs: []string{"inventory/orders.spec.ts"}},
		{Specs: []string{"teams/x.spec.ts"}}}

	wb, _ := workerBatches(units, 6)
	if len(wb) != 1 || strings.Join(wb[0], " ") != "app/a.spec.ts inventory/orders.spec.ts teams/x.spec.ts" {
		t.Errorf("a worker's batches %v: orders.spec.ts runs alone no more (#265)", wb)
	}
}

func TestASplitSpecsParentIsInItsOwnFolder(t *testing.T) {
	run := map[string]recordedTime{
		"inventory/restock.spec.ts": {Secs: 620, Tests: 62},
		"financial.spec.ts":         {Secs: 100, Tests: 1},
	}

	parent, rate, ok := parentRate("inventory/restock_warehouse_wants_to_accept.spec.ts", map[string]int{}, run)
	if !ok || parent != "inventory/restock.spec.ts" || rate != 10 {
		t.Errorf("parentRate = %s %v %v, want inventory/restock.spec.ts at 10 s a test", parent, rate, ok)
	}

	// A folder's own underscore is not part of the file's name: financial_account/… never looks for financial.spec.ts.
	parent, _, ok = parentRate("financial_account/account_wants_to_open.spec.ts", map[string]int{}, run)
	if ok {
		t.Errorf("parentRate found %s for a spec whose file has no recorded parent", parent)
	}
}

// specsEndingAnother lists each pair where naming one spec to Playwright also runs another: a file argument is a
// case-insensitive regular expression searched in the file's path, so a key that ENDS another key — a name ending
// another's, or a flat name ending a folder spec's path — runs both.
func specsEndingAnother(specs []string) []string {
	var out []string

	for _, a := range specs {
		for _, b := range specs {
			if a != b && strings.HasSuffix(strings.ToLower(b), strings.ToLower(a)) {
				out = append(out, b+" ends with "+a+": naming "+a+" to Playwright also runs "+b+" — rename one")
			}
		}
	}

	return out
}

func TestSpecsEndingAnotherAreKeyedByPath(t *testing.T) {
	got := specsEndingAnother([]string{"orders.spec.ts", "inventory/orders.spec.ts", "inventory/order.spec.ts",
		"settlement/order.spec.ts", "app/x.spec.ts", "whatsapp/x.spec.ts", "Teams.spec.ts", "app/teams.spec.ts"})

	want := []string{
		"inventory/orders.spec.ts ends with orders.spec.ts",
		"whatsapp/x.spec.ts ends with app/x.spec.ts",
		"app/teams.spec.ts ends with Teams.spec.ts",
	}

	if len(got) != len(want) {
		t.Fatalf("clashes %q, want %d", got, len(want))
	}

	for i, w := range want {
		if !strings.HasPrefix(got[i], w+":") {
			t.Errorf("clash %d = %q, want %q", i, got[i], w)
		}
	}
}

func TestTheMeasureSortsFolderPaths(t *testing.T) {
	for p, want := range map[string]fileClass{
		"frontend/e2e/inventory/order_selling_wants_to_cancel.spec.ts": {Area: "e2e specs", Risk: riskLow},
		"frontend/e2e/shared/pickers.ts":                               {Area: "e2e setup", Risk: riskWide, Reason: "the e2e setup or helpers"},
		"frontend/e2e/fixtures/regions.csv":                            {Area: "e2e setup", Risk: riskWide, Reason: "the e2e setup or helpers"},
		"frontend/e2e/smoke.txt":                                       {Area: "test plan", Risk: riskLow},
	} {
		got := classifyPath(p)
		if got != want {
			t.Errorf("classifyPath(%s) = %+v, want %+v", p, got, want)
		}
	}
}
