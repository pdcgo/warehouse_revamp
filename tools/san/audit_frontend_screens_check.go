package main

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// THE SCREEN TABLE'S CHECK (backlog #126) — every audited screen must be a screen the app really has: its page
// directory exists under frontend/src/pages, its address is one of the routes router.tsx renders THAT page on (read
// by `san test affected`'s own route reader, parseRoutes — route components such as RestockRoute included), its role
// is one the seed signs in, its name is its own, and the test id its usable rule waits on is one the app draws. A
// route renamed in the app, a page directory moved or a ready id mistyped is a screen the audit can no longer open:
// the unit test (TestAuditScreenTableMatchesTheApp) names it before a run would read it as "never usable".
//
// Since #556 every test id a screen's steps and typing fields find is checked too — the save's and each probe's
// setup and steps, each typing field and its setup, a selector's `[data-testid="…"]` — against the ids the app
// draws (appDrawnIDs): until then a renamed field id rotted silently (restock-accept's line note timed out for ten
// days, its textarea moved into a dialog).

// auditPlaceholderRe is a {placeholder} of a screen's route.
var auditPlaceholderRe = regexp.MustCompile(`\{[a-z0-9_]+\}`)

// auditReadyTestIDRe is the test id a ready selector names.
var auditReadyTestIDRe = regexp.MustCompile(`data-testid="([^"]+)"`)

// auditScreenProblems lists what in screens does not match the app at root — nothing, when the table is right.
func auditScreenProblems(root string, screens []auditScreenDef) ([]string, error) {
	router, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(auditRouterFile)))
	if err != nil {
		return nil, err
	}

	routes := parseRoutes(string(router))

	drawn, err := appTestIDs(root)
	if err != nil {
		return nil, err
	}

	steps, err := drawn.matcher()
	if err != nil {
		return nil, err
	}

	roles := map[string]bool{"root": true}
	for _, u := range auditRoleUsers {
		roles[u.Key] = true
	}

	var out []string

	seen := map[string]bool{}

	for _, s := range screens {
		if seen[s.Name] {
			out = append(out, fmt.Sprintf("%s: a second screen of that name", s.Name))
		}

		seen[s.Name] = true

		if !roles[s.Role] {
			out = append(out, fmt.Sprintf("%s: role %q is no role the seed signs in", s.Name, s.Role))
		}

		_, err = os.Stat(filepath.Join(root, "frontend", "src", "pages", s.Page, "index.tsx"))
		if err != nil {
			out = append(out, fmt.Sprintf("%s: no page frontend/src/pages/%s/index.tsx", s.Name, s.Page))

			continue
		}

		path, _, _ := strings.Cut(s.Route, "?")
		path = auditPlaceholderRe.ReplaceAllString(path, "1")

		matched := false

		for _, r := range routes[s.Page] {
			if pathMatches(r, path, false) {
				matched = true

				break
			}
		}

		if !matched {
			out = append(out, fmt.Sprintf("%s: route %s is none of the routes router.tsx renders pages/%s on (%s)",
				s.Name, s.Route, s.Page, strings.Join(routes[s.Page], ", ")))
		}

		ready := s.Ready
		if ready == "" {
			ready = fmt.Sprintf(`[data-testid="%s-page"]`, s.Name)
		}

		for _, m := range auditReadyTestIDRe.FindAllStringSubmatch(ready, -1) {
			if !drawn.literal[m[1]] {
				out = append(out, fmt.Sprintf("%s: its usable rule waits on test id %q, which no file of "+
					"frontend/src draws", s.Name, m[1]))
			}
		}

		for _, u := range auditScreenStepIDs(s) {
			if !steps.MatchString(u.id) {
				out = append(out, fmt.Sprintf("%s: %s finds test id %q, which no file of frontend/src draws",
					s.Name, u.where, u.id))
			}
		}
	}

	return out, nil
}

// auditUsedID is a test id a screen's step or typing field finds, and where the table uses it.
type auditUsedID struct {
	where string
	id    string
}

// auditScreenStepIDs lists every test id a screen's interactions and typing fields find, in the order a run uses
// them: the save's setup and steps, each probe's, then each typing field's setup and the field itself. A step by
// selector names the ids of its `[data-testid="…"]` parts (a `^=` prefix match is the app's whole family — not
// checked). Placeholders stay as written: {product} matches the value a template draws.
func auditScreenStepIDs(s auditScreenDef) []auditUsedID {
	var out []auditUsedID

	addSteps := func(where string, steps []auditStep) {
		for i, st := range steps {
			w := fmt.Sprintf("%s step %d (%s)", where, i+1, st.Op)

			if st.TestID != "" {
				out = append(out, auditUsedID{where: w, id: st.TestID})
			}

			for _, m := range auditReadyTestIDRe.FindAllStringSubmatch(st.Selector, -1) {
				out = append(out, auditUsedID{where: w, id: m[1]})
			}
		}
	}

	if s.Save != nil {
		addSteps("the save's setup", s.Save.Setup)
		addSteps("the save's", s.Save.Steps)
	}

	for _, p := range s.Probes {
		addSteps(fmt.Sprintf("probe %q's setup", p.Name), p.Setup)
		addSteps(fmt.Sprintf("probe %q's", p.Name), p.Steps)
	}

	for _, f := range s.Typing {
		addSteps(fmt.Sprintf("typing field %q's setup", f.Name), f.Setup)
		out = append(out, auditUsedID{where: fmt.Sprintf("typing field %q", f.Name), id: f.TestID})
	}

	return out
}

// appDrawnIDs is what frontend/src draws as a test id.
//
//   - literal: every literal a `data-testid` of a .tsx file holds (stories and tests left out) — `data-testid="x"`,
//     or the literals of its expression (`data-testid={isEdit ? "restock-edit-page" : "restock-create-page"}`) — what
//     a ready rule waits on.
//   - ids: every id an APP file draws (appFiles: reached from main.tsx, so a story kit, the legacy/ staging screens
//     and the extension draw nothing here), as a regexp source each. An id is drawn as written where it is a
//     `data-testid` or an object's test-id key (`testId: "x"`, HeaderActions draws it); an id HANDED to a component
//     (`<CourierChargeFields testId="accept-courier">`, a component's own default `idPrefix = "order-line"`, a
//     `const id = …`, a file's helper taking one) is drawn only as THAT component makes it — as it is, or with the
//     suffixes the component builds from that very prop (`${testId}-note`), through every component it hands it on
//     to (appIDIndex.tails). A suffix of another component never composes with it (#556's review: a `-note` anywhere
//     in the app let accept-courier-note pass with no courier note drawn).
//
// A template's interpolations stand for a VALUE the table writes as a {placeholder} or a number (appValueRe), never
// a word: `accept-broken-${pid}` matches accept-broken-{return_product} and accept-broken-3, not accept-broken-count.
type appDrawnIDs struct {
	literal map[string]bool
	ids     map[string]bool // regexp sources
}

// appValueRe is what a template's interpolation matches in a table id: a {placeholder}, or a number (a line's index).
const appValueRe = `(?:\{[a-z0-9_]+\}|[0-9]+)`

var (
	// appTestIDTextRe is a ready literal: `data-testid="x"`, or an expression's literals.
	appTestIDTextRe = regexp.MustCompile(`data-testid=(?:"([a-z0-9-]+)"|\{([^{}]*)\})`)
	appQuotedRe     = regexp.MustCompile(`"([a-z0-9-]+)"`)

	// appDrawnKeyRe opens a value drawn as written: a `data-testid=` / `"data-testid":`, or an object's key whose name
	// ends in testId (`testId: "x"`, `menuTestId: …`).
	appDrawnKeyRe = regexp.MustCompile(`data-testid"?\s*[=:]\s*|\b\w*[tT]est[iI]d\s*:\s*`)

	// appHandedAttrRe is a JSX attribute handing a component a test id: a name ending in testId, or an id prefix.
	appHandedAttrRe = regexp.MustCompile(`^(?:\w*[tT]est[iI]d|\w*[iI]dPrefix)$`)

	// appLocalIDRe is a value bound to a name holding an id: a parameter's default (`idPrefix = "order-line"`,
	// `testId = "shop-select"`) or a local (`const id = …`, `const noteId = …`).
	appLocalIDRe = regexp.MustCompile(`\b(id|\w*[a-z0-9]Id|\w*[tT]est[iI]d|\w*[iI]dPrefix)\s*=`)

	// appLocalRe is any local's binding: a value built on a handed id may be kept in one (`const noteId = …`).
	appLocalRe = regexp.MustCompile(`\b(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=`)

	// appTestIDHelperRe is a function of the file whose first parameter is a test id: `const picker = (testId: string)
	// =>`, `function row(testId …`.
	appTestIDHelperRe = regexp.MustCompile(`\b(?:const|let)\s+(\w+)\s*=\s*\(\s*(\w*[tT]est[iI]d)\b|` +
		`\bfunction\s+(\w+)\s*\(\s*(\w*[tT]est[iI]d)\b`)

	// appDynamicImportRe is a lazy import — the router's pages.
	appDynamicImportRe = regexp.MustCompile(`\bimport\(\s*["']([^"']+)["']\s*\)`)

	// appExportFromRe is a re-export: `export { A, B as C } from "./x"`, `export * from "./x"`.
	appExportFromRe = regexp.MustCompile(`\bexport\s+(?:type\s+)?(?:\{([^}]*)\}|\*)\s*from\s*["']([^"']+)["']`)

	// appJSXTagRe opens a JSX element (a word character before `<` is a type argument: useState<Foo>).
	appJSXTagRe = regexp.MustCompile(`(?:^|[^\w$])<([A-Za-z][\w.]*)`)

	// appTailStartRe finds a template literal that starts with an interpolation.
	appTailStartRe = regexp.MustCompile("`\\$\\{")

	// appIDPieceRe is the text a test id's literal piece may hold — a template holding anything else (a space, a
	// slash) is no test id.
	appIDPieceRe = regexp.MustCompile(`^[A-Za-z0-9_.:-]*$`)
)

// appTestIDs reads what frontend/src draws as a test id.
func appTestIDs(root string) (appDrawnIDs, error) {
	out := appDrawnIDs{literal: map[string]bool{}, ids: map[string]bool{}}
	texts := map[string]string{}
	src := filepath.Join(root, "frontend", "src")

	err := filepath.WalkDir(src, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}

		if d.IsDir() {
			if d.Name() == "gen" || d.Name() == "node_modules" {
				return filepath.SkipDir
			}

			return nil
		}

		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}

		rel = filepath.ToSlash(rel)

		tsx := strings.HasSuffix(rel, ".tsx")
		if !tsx && !strings.HasSuffix(rel, ".ts") {
			return nil
		}

		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}

		text := string(b)
		texts[rel] = text

		if tsx && !testOnly(rel) {
			for _, m := range appTestIDTextRe.FindAllStringSubmatch(text, -1) {
				if m[1] != "" {
					out.literal[m[1]] = true
				}

				for _, q := range appQuotedRe.FindAllStringSubmatch(m[2], -1) {
					out.literal[q[1]] = true
				}
			}
		}

		return nil
	})
	if err != nil {
		return out, err
	}

	ix := newAppIDIndex(root, texts)

	for _, f := range appFiles(root, texts) {
		ix.drawnBy(f, out.ids)
	}

	return out, nil
}

// appFiles lists the files the app loads: frontend/src/main.tsx and every file it imports, statically or lazily
// (the router's pages), re-exports included — a test never. legacy/ and legacy_warehouse/ are staging screens only
// Storybook shows, and a story or a story kit is imported by stories alone, so a test id there is no id a screen of
// the app draws.
func appFiles(root string, texts map[string]string) []string {
	const entry = "frontend/src/main.tsx"

	if _, ok := texts[entry]; !ok {
		return nil
	}

	seen := map[string]bool{entry: true}
	queue := []string{entry}

	for len(queue) > 0 {
		f := queue[0]
		queue = queue[1:]

		var specs []string
		for _, m := range importRe.FindAllStringSubmatch(texts[f], -1) {
			specs = append(specs, m[1])
		}

		for _, m := range appDynamicImportRe.FindAllStringSubmatch(texts[f], -1) {
			specs = append(specs, m[1])
		}

		for _, spec := range specs {
			target := resolveImport(root, f, spec)
			if target == "" || seen[target] || testOnly(target) {
				continue
			}

			if _, ok := texts[target]; !ok {
				continue
			}

			seen[target] = true
			queue = append(queue, target)
		}
	}

	return sortedSet(seen)
}

// appIDIndex reads how the app's files hand test ids to each other.
type appIDIndex struct {
	root  string
	texts map[string]string
	tags  map[string][]jsxTag
	defs  map[string]bool                 // file + "\x00" + name → the file declares that name
	memo  map[string]map[string]bool      // file + "\x00" + name → tails
	comps map[string]string               // file + "\x00" + component → the file declaring it ("" = not found)
	names map[string]map[string][2]string // file → local name → {import target, exported name}
}

// jsxTag is one JSX element's opening tag: its name, where its attributes run, and the attributes.
type jsxTag struct {
	name       string
	start, end int
	attrs      []jsxAttr
}

// jsxAttr is one attribute of a JSX tag: its name, its value's expression (a string keeps its quotes), and where the
// name and the value sit.
type jsxAttr struct {
	name                 string
	expr                 string
	at, valStart, valEnd int
}

func newAppIDIndex(root string, texts map[string]string) *appIDIndex {
	return &appIDIndex{root: root, texts: texts, tags: map[string][]jsxTag{}, defs: map[string]bool{},
		memo: map[string]map[string]bool{}, comps: map[string]string{}, names: map[string]map[string][2]string{}}
}

// drawnBy adds to ids every id the file draws from a literal of its own: a `data-testid` or an object's test-id key
// as written; an id it hands a component, a default, a local or a helper's argument, as the receiver draws it.
func (ix *appIDIndex) drawnBy(file string, ids map[string]bool) {
	text := ix.texts[file]

	add := func(parts []string, tails map[string]bool) {
		if parts[0] == "" {
			return // built on another id — a tail, read where that id is handed
		}

		head, ok := appIDPattern(parts)
		if !ok {
			return
		}

		for t := range tails {
			ids[head+t] = true
		}
	}

	asWritten := map[string]bool{"": true}

	for _, loc := range appDrawnKeyRe.FindAllStringIndex(text, -1) {
		for _, parts := range jsLiterals(jsValueAt(text, loc[1])) {
			add(parts, asWritten)
		}
	}

	attrAt := map[int]bool{}

	for _, tag := range ix.jsxTags(file) {
		for _, a := range tag.attrs {
			attrAt[a.at] = true

			if !appHandedAttrRe.MatchString(a.name) || !jsComponent(tag.name) {
				continue
			}

			tails := ix.componentTails(file, tag.name, a.name)

			for _, parts := range jsLiterals(a.expr) {
				add(parts, tails)
			}
		}
	}

	for _, m := range appLocalIDRe.FindAllStringSubmatchIndex(text, -1) {
		if attrAt[m[2]] || !jsAssigns(text, m[1]) {
			continue
		}

		tails := ix.tails(file, text[m[2]:m[3]])

		for _, parts := range jsLiterals(jsValueAt(text, jsSkipSpace(text, m[1]))) {
			add(parts, tails)
		}
	}

	// A file's own helper taking a test id (`const picker = (testId: string) => …`): its calls hand one —
	// picker("restock-pick-products").
	for _, def := range appTestIDHelperRe.FindAllStringSubmatch(text, -1) {
		name, param := def[1]+def[3], def[2]+def[4]
		tails := ix.tails(file, param)

		for _, loc := range regexp.MustCompile(`\b`+regexp.QuoteMeta(name)+`\(`).FindAllStringIndex(text, -1) {
			for _, parts := range jsLiterals(jsValueAt(text, loc[1])) {
				add(parts, tails)
			}
		}
	}
}

// tails is what the file draws from the id named name (a prop, a parameter, a local): "" when it draws the id as it
// is (`data-testid={testId}`, `testId: testId`), each suffix it builds on it (`${testId}-note` — a template starting
// with the id), and through every component it hands the id on to, that component's own tails after
// what this file added (`<QuantityInput testId={`${id}-qty`} />`). A local built on the id (a noteId kept from
// `${testId}-note`) carries its own. A cycle adds nothing.
func (ix *appIDIndex) tails(file, name string) map[string]bool {
	key := file + "\x00" + name

	got, ok := ix.memo[key]
	if ok {
		return got
	}

	out := map[string]bool{}
	ix.memo[key] = out

	text := ix.texts[file]

	// A forward's templates compose with the receiver's tails, so they are not read again as drawn as written.
	var forwarded [][2]int

	for _, tag := range ix.jsxTags(file) {
		if !jsComponent(tag.name) {
			continue
		}

		for _, a := range tag.attrs {
			if !appHandedAttrRe.MatchString(a.name) {
				continue
			}

			bare := jsBareIdent(a.expr, name)
			starts := jsTemplatesStartingWith(a.expr, name)

			if !bare && len(starts) == 0 {
				continue
			}

			forwarded = append(forwarded, [2]int{a.valStart, a.valEnd})
			inner := ix.componentTails(file, tag.name, a.name)

			for t := range inner {
				if bare {
					out[t] = true
				}

				for _, s := range starts {
					out[s+t] = true
				}
			}
		}
	}

	for _, loc := range appDrawnKeyRe.FindAllStringIndex(text, -1) {
		if jsBareIdent(jsValueAt(text, loc[1]), name) {
			out[""] = true
		}
	}

	for _, m := range appLocalRe.FindAllStringSubmatchIndex(text, -1) {
		local := text[m[2]:m[3]]
		if local == name {
			continue
		}

		expr := jsValueAt(text, jsSkipSpace(text, m[1]))
		bare := jsBareIdent(expr, name)
		starts := jsTemplatesStartingWith(expr, name)

		if !bare && len(starts) == 0 {
			continue
		}

		for t := range ix.tails(file, local) {
			if bare {
				out[t] = true
			}

			for _, s := range starts {
				out[s+t] = true
			}
		}
	}

	// Every other template of the file built on the id is drawn as written: a data-testid's, a ternary's, a helper's
	// argument (ReadyLine's label(first, `${testId}-missing-${first.id}`)).
	for _, loc := range appTailStartRe.FindAllStringIndex(text, -1) {
		inForward := false

		for _, span := range forwarded {
			if loc[0] >= span[0] && loc[0] < span[1] {
				inForward = true

				break
			}
		}

		if inForward {
			continue
		}

		for _, s := range jsTemplatesStartingWith(text[loc[0]:jsTemplateEnd(text, loc[0])], name) {
			out[s] = true
		}
	}

	return out
}

// componentTails is what the component named tag draws from the id handed to its prop attr — read in the file that
// declares it (a local component, or one imported, through re-exports). A component that cannot be found (a
// library's, a member such as Field.Root) draws nothing the check can read: a table id built on it goes red, named.
func (ix *appIDIndex) componentTails(file, tag, attr string) map[string]bool {
	decl := ix.component(file, tag)
	if decl == "" {
		return map[string]bool{}
	}

	return ix.tails(decl, attr)
}

// component is the file declaring the component a file renders as tag — "" when none is found (a library's, a
// member such as Field.Root).
func (ix *appIDIndex) component(file, tag string) string {
	key := file + "\x00" + tag

	got, ok := ix.comps[key]
	if ok {
		return got
	}

	out := ""

	switch {
	case strings.Contains(tag, "."):
	case ix.declares(file, tag):
		out = file
	default:
		imp, ok := ix.imports(file)[tag]
		if ok {
			out = ix.exported(imp[0], imp[1], 0)
		}
	}

	ix.comps[key] = out

	return out
}

// imports maps a file's local names to the file and the name they are imported from.
func (ix *appIDIndex) imports(file string) map[string][2]string {
	got, ok := ix.names[file]
	if ok {
		return got
	}

	out := map[string][2]string{}

	for _, m := range importClauseRe.FindAllStringSubmatch(ix.texts[file], -1) {
		if m[1] != "import" {
			continue
		}

		target := resolveImport(ix.root, file, m[5])
		if target == "" {
			continue
		}

		for _, n := range parseImportClause(m) {
			if n.orig != "*" {
				out[n.local] = [2]string{target, n.orig}
			}
		}
	}

	ix.names[file] = out

	return out
}

// exported is the file declaring what file exports as name, following its re-exports.
func (ix *appIDIndex) exported(file, name string, depth int) string {
	if depth > 8 {
		return ""
	}

	text, ok := ix.texts[file]
	if !ok {
		return ""
	}

	if name == "default" || ix.declares(file, name) {
		return file
	}

	for _, m := range appExportFromRe.FindAllStringSubmatch(text, -1) {
		target := resolveImport(ix.root, file, m[2])
		if target == "" {
			continue
		}

		if m[1] == "" {
			got := ix.exported(target, name, depth+1)
			if got != "" {
				return got
			}

			continue
		}

		for _, part := range strings.Split(m[1], ",") {
			orig, local, as := strings.Cut(strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(part), "type ")), " as ")
			if !as {
				local = orig
			}

			if strings.TrimSpace(local) == name {
				return ix.exported(target, strings.TrimSpace(orig), depth+1)
			}
		}
	}

	return ""
}

// declares says whether a file declares name: a function, a const, a let or a class.
func (ix *appIDIndex) declares(file, name string) bool {
	key := file + "\x00" + name

	got, ok := ix.defs[key]
	if ok {
		return got
	}

	re := regexp.MustCompile(`\b(?:function\s*\*?\s+|(?:const|let|var|class)\s+)` + regexp.QuoteMeta(name) + `\b`)
	got = re.MatchString(ix.texts[file])
	ix.defs[key] = got

	return got
}

// jsxTags reads a file's JSX opening tags (cached).
func (ix *appIDIndex) jsxTags(file string) []jsxTag {
	got, ok := ix.tags[file]
	if ok {
		return got
	}

	text := ix.texts[file]

	var out []jsxTag

	for _, m := range appJSXTagRe.FindAllStringSubmatchIndex(text, -1) {
		tag, ok := jsxTagAt(text, m[2], m[3])
		if ok {
			out = append(out, tag)
		}
	}

	ix.tags[file] = out

	return out
}

// jsxTagAt reads the attributes of the tag whose name runs text[start:end], up to its `>` or `/>` — false when what
// follows is no attribute list (a comparison, a type argument).
func jsxTagAt(text string, start, end int) (jsxTag, bool) {
	tag := jsxTag{name: text[start:end], start: start}

	for j := end; j < len(text); {
		c := text[j]

		switch {
		case c == ' ' || c == '\t' || c == '\r' || c == '\n':
			j++
		case c == '>':
			tag.end = j

			return tag, true
		case c == '/' && j+1 < len(text) && text[j+1] == '>':
			tag.end = j

			return tag, true
		case c == '/' && j+1 < len(text) && text[j+1] == '/':
			for j < len(text) && text[j] != '\n' {
				j++
			}
		case c == '/' && j+1 < len(text) && text[j+1] == '*':
			k := strings.Index(text[j+2:], "*/")
			if k < 0 {
				return tag, false
			}

			j += k + 4
		case c == '{':
			j = jsSkipBalanced(text, j+1) // a spread, a comment
		case isIdentByte(c):
			k := j
			for k < len(text) && (isIdentByte(text[k]) || text[k] == '-' || text[k] == ':') {
				k++
			}

			a := jsxAttr{name: text[j:k], at: j}
			j = jsSkipSpace(text, k)

			if j < len(text) && text[j] == '=' {
				j = jsSkipSpace(text, j+1)
				if j >= len(text) {
					return tag, false
				}

				switch text[j] {
				case '"', '\'':
					a.valStart, a.valEnd = j, jsSkipQuoted(text, j)
					a.expr = text[a.valStart:a.valEnd]
				case '{':
					a.valStart, a.valEnd = j+1, jsSkipBalanced(text, j+1)
					a.expr = text[a.valStart:max(a.valStart, a.valEnd-1)]
				default:
					return tag, false
				}

				j = a.valEnd
			}

			tag.attrs = append(tag.attrs, a)
		default:
			return tag, false
		}
	}

	return tag, false
}

// jsComponent says whether a JSX tag is a component (a capital first letter) rather than an element of the page.
func jsComponent(tag string) bool {
	return tag != "" && tag[0] >= 'A' && tag[0] <= 'Z'
}

// jsAssigns says whether the `=` ending at text[i-1] assigns — not `==`, `=>` (or a JSX attribute: the caller's).
func jsAssigns(text string, i int) bool {
	return i >= len(text) || (text[i] != '=' && text[i] != '>')
}

// jsSkipSpace is the index of the first character at or after i that is not white space.
func jsSkipSpace(text string, i int) int {
	for i < len(text) && (text[i] == ' ' || text[i] == '\t' || text[i] == '\r' || text[i] == '\n') {
		i++
	}

	return i
}

// jsBareIdent says whether an expression uses the id named name as it is — outside any string or template, not as
// a member (`action.testId` is another id), and not only as a condition (`testId ? `${testId}-minus` : undefined`
// draws the suffixed id, not testId).
func jsBareIdent(expr, name string) bool {
	for j := 0; j < len(expr); {
		c := expr[j]

		switch {
		case c == '"' || c == '\'':
			j = jsSkipQuoted(expr, j)
		case c == '`':
			j = jsTemplateEnd(expr, j)
		case isIdentByte(c):
			k := j
			for k < len(expr) && isIdentByte(expr[k]) {
				k++
			}

			if expr[j:k] == name && (j == 0 || expr[j-1] != '.') {
				rest := expr[jsSkipSpace(expr, k):]
				condition := strings.HasPrefix(rest, "&&") ||
					(strings.HasPrefix(rest, "?") && !strings.HasPrefix(rest, "??") && !strings.HasPrefix(rest, "?."))

				if !condition {
					return true
				}
			}

			j = k
		default:
			j++
		}
	}

	return false
}

// jsTemplatesStartingWith lists, for each template of an expression starting with the id named name (`${name}…`),
// the regexp source of what it adds: `${testId}-note` → -note, `${id}-qty-${index}` → -qty- and a value, `${testId}`
// alone → nothing (the id as it is).
func jsTemplatesStartingWith(expr, name string) []string {
	var out []string

	for _, loc := range appTailStartRe.FindAllStringIndex(expr, -1) {
		parts, exprs, _ := jsTemplateFull(expr, loc[0])
		if len(exprs) == 0 || strings.TrimSpace(exprs[0]) != name {
			continue
		}

		re, ok := appIDPattern(parts[1:])
		if ok {
			out = append(out, re)
		}
	}

	return out
}

// appIDPattern is the regexp source of a literal's pieces, an interpolation (appValueRe) between each two — false
// when a piece holds what no test id does. A template ending in an interpolation right after a word may end in
// nothing there — `rack-action-move${suffix}` draws rack-action-move (and rack-action-move-sticky, a suffix the table
// never uses); after a separator the value is the id's own (`restock-qty-${index}` never draws restock-qty-).
func appIDPattern(parts []string) (string, bool) {
	quoted := make([]string, len(parts))

	for i, p := range parts {
		if !appIDPieceRe.MatchString(p) {
			return "", false
		}

		quoted[i] = regexp.QuoteMeta(p)
	}

	last := len(quoted) - 1
	afterWord := last > 0 && parts[last] == "" &&
		!strings.HasSuffix(parts[last-1], "-") && !strings.HasSuffix(parts[last-1], "_")

	if afterWord {
		return strings.Join(quoted[:last], appValueRe) + "(?:" + appValueRe + ")?", true
	}

	return strings.Join(quoted, appValueRe), true
}

// matcher is the regexp a step's or typing field's test id must match: one of the ids the app draws.
func (d appDrawnIDs) matcher() (*regexp.Regexp, error) {
	if len(d.ids) == 0 {
		return regexp.Compile(`^\b$`) // matches no id
	}

	return regexp.Compile("^(?:" + strings.Join(sortedSet(d.ids), "|") + ")$")
}

// sortedSet lists a set's keys in order.
func sortedSet(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}

	sort.Strings(out)

	return out
}

// ── a small reader of the app's TypeScript: only as much as finding a test id's literals needs ────────────────────

// jsValueAt is the value starting at text[i] (after `testId=` or `testId: `): a quoted string, a template, a JSX
// `{expression}`'s inside, or a bare expression up to its end (`,` `;` a line's end or a closing bracket).
func jsValueAt(text string, i int) string {
	if i >= len(text) {
		return ""
	}

	switch text[i] {
	case '"', '\'':
		return text[i:jsSkipQuoted(text, i)]
	case '`':
		return text[i:jsTemplateEnd(text, i)]
	case '{':
		end := jsSkipBalanced(text, i+1)

		return text[i+1 : max(i+1, end-1)]
	}

	depth := 0

	for j := i; j < len(text); {
		switch c := text[j]; c {
		case '"', '\'':
			j = jsSkipQuoted(text, j)

			continue
		case '`':
			j = jsTemplateEnd(text, j)

			continue
		case '(', '[', '{':
			depth++
		case ')', ']', '}':
			if depth == 0 {
				return text[i:j]
			}

			depth--
		case ',', ';', '\n':
			if depth == 0 {
				return text[i:j]
			}
		}

		j++
	}

	return text[i:]
}

// jsLiterals lists the string and template literals of an expression, each as its literal pieces (a template's
// interpolations between them; a string is one piece). Literals nested inside an interpolation are not listed.
func jsLiterals(expr string) [][]string {
	var out [][]string

	for j := 0; j < len(expr); {
		switch expr[j] {
		case '"', '\'':
			end := jsSkipQuoted(expr, j)
			if end-1 > j && expr[end-1] == expr[j] {
				out = append(out, []string{expr[j+1 : end-1]})
			}

			j = end
		case '`':
			parts, _, end := jsTemplateFull(expr, j)
			out = append(out, parts)
			j = end
		default:
			j++
		}
	}

	return out
}

// jsSkipQuoted is the index after the string opening at text[i] — or the line's end, for an apostrophe that opens
// no string (JSX text: Don't).
func jsSkipQuoted(text string, i int) int {
	q := text[i]

	for j := i + 1; j < len(text); j++ {
		switch text[j] {
		case '\\':
			j++
		case q:
			return j + 1
		case '\n':
			return j
		}
	}

	return len(text)
}

// jsTemplateEnd is the index after the template literal opening at text[i] (a backtick).
func jsTemplateEnd(text string, i int) int {
	_, _, end := jsTemplateFull(text, i)

	return end
}

// jsTemplateFull reads the template literal opening at text[i] (a backtick): its literal pieces, the expressions of
// its interpolations between them, and the index after it.
func jsTemplateFull(text string, i int) ([]string, []string, int) {
	var (
		parts []string
		exprs []string
		cur   strings.Builder
	)

	for j := i + 1; j < len(text); {
		c := text[j]

		switch {
		case c == '\\' && j+1 < len(text):
			cur.WriteByte(text[j+1])
			j += 2
		case c == '`':
			return append(parts, cur.String()), exprs, j + 1
		case c == '$' && j+1 < len(text) && text[j+1] == '{':
			parts = append(parts, cur.String())
			cur.Reset()

			end := jsSkipBalanced(text, j+2)
			exprs = append(exprs, text[j+2:max(j+2, end-1)])
			j = end
		default:
			cur.WriteByte(c)
			j++
		}
	}

	return append(parts, cur.String()), exprs, len(text)
}

// jsSkipBalanced is the index after the bracket that closes the one opened just before text[i], skipping nested
// brackets, strings and templates.
func jsSkipBalanced(text string, i int) int {
	depth := 0

	for j := i; j < len(text); {
		switch text[j] {
		case '"', '\'':
			j = jsSkipQuoted(text, j)

			continue
		case '`':
			j = jsTemplateEnd(text, j)

			continue
		case '(', '[', '{':
			depth++
		case ')', ']', '}':
			if depth == 0 {
				return j + 1
			}

			depth--
		}

		j++
	}

	return len(text)
}
