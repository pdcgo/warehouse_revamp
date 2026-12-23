package san_refusal

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// THE GUARD (each-service-declares-its-refusals-as-one-error-oneof, its 🔄 *the guard after the sweep*): a service this
// test covers never sends a refusal code as a bare `connect.NewError` sentence — every refusal goes through one of its
// helpers, which call New with the service's typed `<Service>Error`. A fault (Internal, Unavailable, PermissionDenied,
// Unauthenticated, …) stays a bare connect.NewError; a code the guard cannot read (a variable, a call) is refused too,
// since a refusal could hide behind it.

// typed is the code the guard covers, as a path under backend/. The refusal sweep switches it on service by service:
// a card adds its services here in the same change that converts their last refusal. Once the sweep is done, every
// service is listed (and `cmd/app_development`) — and the metric reads' shared checks: `pkgs/san_metric`, which
// refuses with its typed MetricRefusal, and every generated `<name>v1metric` package (generatedMetricDirs, read off
// the disk so a new metric service is covered the day it is generated).
var typed = []string{
	"services/app_service",
	"services/category_service",
	"services/document_service",
	"services/expense_service",
	"services/financial_account_service",
	"services/financial_report_service",
	"services/inventory_service",
	"services/liability_service",
	"services/notification_service",
	"services/product_service",
	"services/region_service",
	"services/selling_service",
	"services/settlement_importer_service",
	"services/settlement_service",
	"services/shipment_service",
	"services/supplier_service",
	"services/team_service",
	"services/user_service",
	"services/warehouse_service",
	"cmd/app_development",
	"pkgs/san_metric",
}

// generatedMetricGlob finds every package metric_generate writes, as a path under backend/.
const generatedMetricGlob = "gen/warehouse/*/v1/*v1metric"

// generatedMetricDirs are the generated metric packages, as paths under backend/ — at least one, or the glob is wrong.
func generatedMetricDirs(t *testing.T) []string {
	t.Helper()

	matches, err := filepath.Glob(filepath.Join("..", "..", filepath.FromSlash(generatedMetricGlob)))
	if err != nil {
		t.Fatal(err)
	}

	if len(matches) == 0 {
		t.Fatalf("%s matches no generated metric package — is the path right?", generatedMetricGlob)
	}

	dirs := make([]string, 0, len(matches))

	for _, match := range matches {
		under, err := filepath.Rel(filepath.Join("..", ".."), match)
		if err != nil {
			t.Fatal(err)
		}

		dirs = append(dirs, filepath.ToSlash(under))
	}

	return dirs
}

// exempt are bare refusals in a typed service that ANOTHER sweep card converts, each keyed by its file (as a path under
// backend/) and the function it sits in, with the card that owns it. An exemption that matches no bare refusal fails
// the test, so the card that converts the site removes its line in the same change.
var exempt = map[string]string{}

// refusalCodes are the codes a person meets as a refusal. Each goes out through san_refusal.New.
var refusalCodes = map[string]bool{
	"CodeInvalidArgument":    true,
	"CodeFailedPrecondition": true,
	"CodeNotFound":           true,
	"CodeAlreadyExists":      true,
	"CodeAborted":            true,
	"CodeOutOfRange":         true,
	"CodeResourceExhausted":  true,
}

const connectPath = "connectrpc.com/connect"

func TestNoBareRefusalInTypedServices(t *testing.T) {
	used := map[string]bool{}

	for _, dir := range append(append([]string{}, typed...), generatedMetricDirs(t)...) {
		root := filepath.Join("..", "..", dir)

		files, sites, err := bareRefusals(root)
		if err != nil {
			t.Fatalf("%s: %v", dir, err)
		}

		// A listed path that reads no Go file (a typo, a moved service) would pass silently.
		if files == 0 {
			t.Errorf("%s: no Go file read — is the path right?", dir)
		}

		for _, s := range sites {
			key := s.file + " " + s.fn
			if exempt[key] != "" {
				used[key] = true

				continue
			}

			t.Errorf("%s — %s: send it through the service's refusal helper (san_refusal.New with its <Service>Error), "+
				"docs/faq/contract.md#how-does-a-service-refuse-a-request", s.pos, s.why)
		}
	}

	for key, card := range exempt {
		if !used[key] {
			t.Errorf("the exemption %q (%s) matches no bare refusal — the site is typed now: remove its line", key, card)
		}
	}
}

// The guard itself: it must see each bare refusal, and nothing else.
func TestTheGuardSeesABareRefusal(t *testing.T) {
	cases := []struct {
		name string
		src  string
		want int
	}{
		{"a bare refusal", `connect.NewError(connect.CodeFailedPrecondition, errGone)`, 1},
		{"each refusal code", `connect.NewError(connect.CodeInvalidArgument, e); connect.NewError(connect.CodeNotFound, e);
			connect.NewError(connect.CodeAlreadyExists, e); connect.NewError(connect.CodeAborted, e);
			connect.NewError(connect.CodeOutOfRange, e); connect.NewError(connect.CodeResourceExhausted, e)`, 6},
		{"a fault", `connect.NewError(connect.CodeInternal, err); connect.NewError(connect.CodeUnavailable, err)`, 0},
		{"a permission refusal", `connect.NewError(connect.CodePermissionDenied, e); connect.NewError(connect.CodeUnauthenticated, e)`, 0},
		{"a code the guard cannot read", `connect.NewError(code, err); connect.NewError(connect.CodeOf(err), err)`, 2},
		{"a typed refusal", `san_refusal.New(connect.CodeFailedPrecondition, errGone, detail)`, 0},
	}

	for _, c := range cases {
		src := "package p\n\nimport \"connectrpc.com/connect\"\n\nfunc f() {\n" + c.src + "\n}\n"

		got := scan(t, src)
		if len(got) != c.want {
			t.Errorf("%s: the guard found %d sites, want %d: %v", c.name, len(got), c.want, got)
		}
	}

	// A site names the function it sits in — what an exemption is keyed by; a package-level one names none.
	placed := scan(t, "package p\n\nimport \"connectrpc.com/connect\"\n\nvar v = connect.NewError(connect.CodeNotFound, e)\n\n"+
		"func (s *S) keyUsed() error { return connect.NewError(connect.CodeAlreadyExists, e) }\n")
	if len(placed) != 2 || placed[0].fn != "" || placed[1].fn != "keyUsed" {
		t.Errorf("the guard placed its sites in %v, want a package-level one then keyUsed", placed)
	}

	// An import under another name is still connect.
	aliased := "package p\n\nimport rpc \"connectrpc.com/connect\"\n\nfunc f() { rpc.NewError(rpc.CodeNotFound, e) }\n"

	got := scan(t, aliased)
	if len(got) != 1 {
		t.Errorf("an aliased connect import: the guard found %d sites, want 1", len(got))
	}

	// A file that does not import connect has no connect.NewError to find.
	other := "package p\n\nfunc f() { connect.NewError(connect.CodeNotFound, e) }\n"

	got = scan(t, other)
	if len(got) != 0 {
		t.Errorf("a file without the connect import: the guard found %d sites, want 0", len(got))
	}
}

func scan(t *testing.T, src string) []site {
	t.Helper()

	fset := token.NewFileSet()

	file, err := parser.ParseFile(fset, "fixture.go", src, 0)
	if err != nil {
		t.Fatalf("parse the fixture: %v\n%s", err, src)
	}

	return bareRefusalsIn(fset, file)
}

type site struct {
	pos string
	why string
	// file is the site's file as a path under backend/ ("" in a fixture), fn the function it sits in ("" at package level).
	file string
	fn   string
}

func (s site) String() string {
	return s.pos + " " + s.fn + " " + s.why
}

// bareRefusals reads every Go file under root, tests and generated code left out.
func bareRefusals(root string) (int, []site, error) {
	fset := token.NewFileSet()
	files := 0

	var sites []site

	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}

		if d.IsDir() {
			if d.Name() == "gen" {
				return filepath.SkipDir
			}

			return nil
		}

		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}

		file, err := parser.ParseFile(fset, path, nil, 0)
		if err != nil {
			return err
		}

		files++

		// The file as a path under backend/ — root is ../../<dir>, the same base `typed` and `exempt` name paths from.
		under, err := filepath.Rel(filepath.Join("..", ".."), path)
		if err != nil {
			return err
		}

		for _, s := range bareRefusalsIn(fset, file) {
			s.file = filepath.ToSlash(under)
			sites = append(sites, s)
		}

		return nil
	})

	return files, sites, err
}

// bareRefusalsIn finds `connect.NewError(<code>, …)` calls whose code is a refusal code, or is not a constant the guard
// can read.
func bareRefusalsIn(fset *token.FileSet, file *ast.File) []site {
	name := connectName(file)
	if name == "" {
		return nil
	}

	var sites []site

	// Each declaration on its own, so a site knows the function it sits in.
	for _, decl := range file.Decls {
		fn := ""

		fd, ok := decl.(*ast.FuncDecl)
		if ok {
			fn = fd.Name.Name
		}

		sites = append(sites, bareRefusalsInDecl(fset, decl, name, fn)...)
	}

	return sites
}

// bareRefusalsInDecl is bareRefusalsIn for one declaration, its sites placed in `fn`.
func bareRefusalsInDecl(fset *token.FileSet, decl ast.Decl, name, fn string) []site {
	var sites []site

	ast.Inspect(decl, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok || !isSelector(call.Fun, name, "NewError") || len(call.Args) == 0 {
			return true
		}

		pos := fset.Position(call.Pos()).String()

		code, ok := call.Args[0].(*ast.SelectorExpr)
		if !ok || !isSelector(code, name, code.Sel.Name) || !strings.HasPrefix(code.Sel.Name, "Code") {
			sites = append(sites, site{pos: pos, why: "a connect.NewError whose code the guard cannot read", fn: fn})

			return true
		}

		if refusalCodes[code.Sel.Name] {
			sites = append(sites, site{pos: pos, why: fmt.Sprintf("a bare %s.%s sentence", name, code.Sel.Name), fn: fn})
		}

		return true
	})

	return sites
}

// connectName is the name the file imports connect under — "" when it does not import it.
func connectName(file *ast.File) string {
	for _, imp := range file.Imports {
		path, err := strconv.Unquote(imp.Path.Value)
		if err != nil || path != connectPath {
			continue
		}

		if imp.Name != nil {
			return imp.Name.Name
		}

		return "connect"
	}

	return ""
}

func isSelector(expr ast.Expr, pkg, sel string) bool {
	s, ok := expr.(*ast.SelectorExpr)
	if !ok || s.Sel.Name != sel {
		return false
	}

	id, ok := s.X.(*ast.Ident)

	return ok && id.Name == pkg
}

// metricRuntimePath is the package the generated metric code calls (san_metric).
const metricRuntimePath = "github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"

// THE METRIC READS PASS NO REFUSAL ON UNTYPED (each-service-declares-its-refusals-as-one-error-oneof, ⚠ (2)): every
// generated MetricSearch / MetricData returns its errors through san_metric.Wrap, which sends a refusal of the shared
// checks as the service's own <Service>Error. metric_generate writes it so (and refuses a metric service with no
// `metric_refused` case); this catches a generated file from an older generator, or one edited by hand.
func TestGeneratedMetricReadsWrapTheirRefusals(t *testing.T) {
	for _, dir := range generatedMetricDirs(t) {
		root := filepath.Join("..", "..", filepath.FromSlash(dir))
		fset := token.NewFileSet()
		methods := 0

		err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() || !strings.HasSuffix(path, ".metric.go") {
				return err
			}

			file, err := parser.ParseFile(fset, path, nil, 0)
			if err != nil {
				return err
			}

			found, unwrapped := metricReadsIn(fset, file)
			methods += found

			for _, s := range unwrapped {
				t.Errorf("%s: %s returns without san_metric.Wrap — regenerate (cd proto && buf generate)", s.pos, s.fn)
			}

			return nil
		})
		if err != nil {
			t.Fatalf("%s: %v", dir, err)
		}

		if methods < 2 {
			t.Errorf("%s: found %d of MetricSearch / MetricData — is it still a generated metric package?", dir, methods)
		}
	}
}

// The checker itself: a method that wraps passes, one that returns its error bare is found.
func TestTheMetricCheckSeesAnUnwrappedRead(t *testing.T) {
	const head = "package p\n\nimport rt \"" + metricRuntimePath + "\"\n\n"

	cases := []struct {
		name             string
		src              string
		found, unwrapped int
	}{
		{"both wrapped", head + `func (h M) MetricSearch() error { err := h.metricSearch(); if err != nil { return rt.Wrap(err, f) }; return nil }
func (h M) MetricData() error { err := h.metricData(); if err != nil { return rt.Wrap(err, f) }; return nil }`, 2, 0},
		{"one bare", head + `func (h M) MetricSearch() error { return h.metricSearch() }
func (h M) MetricData() error { return rt.Wrap(h.metricData(), f) }`, 2, 1},
		{"an unexported body is not the RPC", head + `func (h M) metricSearch() error { return nil }`, 0, 0},
		{"a Wrap of another package", "package p\n\nimport rt \"example.com/other\"\n\n" +
			`func (h M) MetricData() error { return rt.Wrap(h.metricData(), f) }`, 1, 1},
	}

	for _, c := range cases {
		fset := token.NewFileSet()

		file, err := parser.ParseFile(fset, "fixture.go", c.src, 0)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}

		found, unwrapped := metricReadsIn(fset, file)
		if found != c.found || len(unwrapped) != c.unwrapped {
			t.Errorf("%s: found %d reads, %d unwrapped — want %d, %d", c.name, found, len(unwrapped), c.found, c.unwrapped)
		}
	}
}

// metricReadsIn finds a file's MetricSearch / MetricData methods, and those whose body never calls san_metric.Wrap.
func metricReadsIn(fset *token.FileSet, file *ast.File) (int, []site) {
	runtime := ""

	for _, imp := range file.Imports {
		path, err := strconv.Unquote(imp.Path.Value)
		if err != nil || path != metricRuntimePath {
			continue
		}

		runtime = "san_metric"
		if imp.Name != nil {
			runtime = imp.Name.Name
		}
	}

	found := 0

	var unwrapped []site

	for _, decl := range file.Decls {
		fd, ok := decl.(*ast.FuncDecl)
		if !ok || fd.Recv == nil || (fd.Name.Name != "MetricSearch" && fd.Name.Name != "MetricData") {
			continue
		}

		found++

		wraps := false

		ast.Inspect(fd.Body, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if ok && runtime != "" && isSelector(call.Fun, runtime, "Wrap") {
				wraps = true
			}

			return !wraps
		})

		if !wraps {
			unwrapped = append(unwrapped, site{pos: fset.Position(fd.Pos()).String(), fn: fd.Name.Name})
		}
	}

	return found, unwrapped
}
