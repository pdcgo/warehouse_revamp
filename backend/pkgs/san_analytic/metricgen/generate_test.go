package metricgen

import (
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"google.golang.org/protobuf/compiler/protogen"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/descriptorpb"
	"google.golang.org/protobuf/types/pluginpb"
)

// The generator is run here the way buf runs it: a CodeGeneratorRequest over testdata/image.binpb, the test module
// testdata/proto built by `buf build testdata/proto -o testdata/image.binpb` (rebuild it after editing a test proto).
// Its analytic.proto is a trimmed copy of the real one: the generator finds the options by name, never by import.
//
// The golden file is the generated code for testdata/proto/shop/v1/shop_analytic.proto; `go test -update` rewrites it.
// The root module compiles the REAL generated packages (backend/gen/**/<name>v1metric) — this module cannot, since it
// imports nothing from the root.

var update = flag.Bool("update", false, "rewrite testdata/golden from the generator's output")

func request(t *testing.T, generate []string, only ...string) *pluginpb.CodeGeneratorRequest {
	t.Helper()

	raw, err := os.ReadFile(filepath.Join("testdata", "image.binpb"))
	if err != nil {
		t.Fatal(err)
	}

	set := &descriptorpb.FileDescriptorSet{}

	err = proto.Unmarshal(raw, set)
	if err != nil {
		t.Fatal(err)
	}

	files := set.GetFile()

	if len(only) > 0 {
		files = nil

		for _, file := range set.GetFile() {
			for _, name := range only {
				if file.GetName() == name {
					files = append(files, file)
				}
			}
		}
	}

	return &pluginpb.CodeGeneratorRequest{
		FileToGenerate: generate,
		Parameter:      proto.String("paths=source_relative"),
		ProtoFile:      files,
	}
}

func run(t *testing.T, req *pluginpb.CodeGeneratorRequest, options Options) (map[string]string, error) {
	t.Helper()

	plugin, err := protogen.Options{}.New(req)
	if err != nil {
		t.Fatal(err)
	}

	err = Generate(plugin, options)
	if err != nil {
		return nil, err
	}

	response := plugin.Response()
	if response.GetError() != "" {
		t.Fatalf("protogen: %s", response.GetError())
	}

	out := map[string]string{}
	for _, file := range response.GetFile() {
		out[file.GetName()] = file.GetContent()
	}

	return out, nil
}

func generateShop(t *testing.T, options Options) string {
	t.Helper()

	// shop_error.proto is generated too, as buf generates a whole directory: the service's error wrapper is found there.
	out, err := run(t, request(t, []string{"shop/v1/shop_analytic.proto", "shop/v1/shop.proto", "shop/v1/shop_error.proto"}),
		options)
	if err != nil {
		t.Fatal(err)
	}

	const want = "shop/v1/shopv1metric/shop_analytic.metric.go"

	if len(out) != 1 || out[want] == "" {
		names := make([]string, 0, len(out))
		for name := range out {
			names = append(names, name)
		}

		t.Fatalf("want only %s (shop.proto holds no metric), got %v", want, names)
	}

	return out[want]
}

func TestGolden(t *testing.T) {
	got := generateShop(t, Options{})
	golden := filepath.Join("testdata", "golden", "shop_analytic.metric.go.golden")

	if *update {
		err := os.MkdirAll(filepath.Dir(golden), 0o755)
		if err != nil {
			t.Fatal(err)
		}

		err = os.WriteFile(golden, []byte(got), 0o644)
		if err != nil {
			t.Fatal(err)
		}
	}

	want, err := os.ReadFile(golden)
	if err != nil {
		t.Fatalf("%v — run `go test -update` once", err)
	}

	if strings.ReplaceAll(string(want), "\r\n", "\n") != got {
		t.Fatalf("the generated code differs from %s — read the diff, then `go test -update` if it is meant", golden)
	}
}

// What the generated code must state, read off the proto — the golden file shows the whole; these are its rules.
func TestGeneratedRules(t *testing.T) {
	got := generateShop(t, Options{})

	musts := []struct {
		why, text string
	}{
		{"its own package beside connect", "package shopv1metric"},
		{"one field constant per number field, valued by its proto name", `SaleMetric_TakeRate SaleMetricField = "take_rate"`},
		{"an unsortable number field is still a field", `SaleMetric_Returns  SaleMetricField = "returns"`},
		{"an optional field reads as a pointer", "TakeRate *float64"},
		{"a filter method takes its FilterItem case", ".ShopFilter)\n"},
		{"the date range is read into two days", "FilterDateRange(start time.Time, end time.Time)"},
		{"a group method per supported group", "GroupByChangeType()"},
		{"an enum-keyed group is an id group", "query.GroupByChangeType()\n\n		return san_metric.KeyID, nil"},
		{"the request's rows_group reaches the query", "RowsGroup(group "},
		{"Select narrows by the field type", "Select(fields []SaleMetricField)"},
		{"a rate ranks its sample first, and a search selects it",
			`"take_rate": {order: san_metric.Sort{Column: "take_rate", Sample: "sales", MinSample: 1000}, selects: []SaleMetricField{SaleMetric_TakeRate, SaleMetric_Sales}}`},
		{"a sample that is no field is ordered by, never selected",
			`"bounce_rate": {order: san_metric.Sort{Column: "bounce_rate", Sample: "visits", MinSample: 50}, selects: []VisitMetricField{VisitMetric_BounceRate}}`},
		{"the constructor keeps the reader rule", "NewSaleMetricQuery(ctx context.Context, teamID uint64) (SaleMetricQueryIface, error)"},
		{"a required filter is checked", "san_metric.FilterRequired(SaleMetricID, required)"},
		{"a refusal of the checks goes out as the service's own error, its MetricRefusal case",
			"func shopAnalyticServiceRefused(refusal *v1.MetricRefusal) *v11.ShopServiceError {\n" +
				"\treturn &v11.ShopServiceError{Err: &v11.ShopServiceError_MetricRefused{MetricRefused: refusal}}"},
		{"MetricSearch passes every error through Wrap",
			"res, err := h.metricSearch(ctx, req)\n\tif err != nil {\n\t\treturn nil, san_metric.Wrap(err, shopAnalyticServiceRefused)"},
		{"MetricData passes every error through Wrap",
			"res, err := h.metricData(ctx, req)\n\tif err != nil {\n\t\treturn nil, san_metric.Wrap(err, shopAnalyticServiceRefused)"},
		{"a sort refusal names the metric's id and its message", `san_metric.NotSortable(SaleMetricID, "shop.v1.SaleMetric", sort.GetField())`},
		{"RawSql is generated, never written", "func SaleMetricRawSql(query SaleMetricQueryIface) string"},
		{"a metric with an optional field asks the query which it answers at 0 for a key with nothing",
			"ZeroFilled() []SaleMetricField"},
		{"the fill's zero is built from that answer, once per read", "zero := zeroSaleMetricRow(query.ZeroFilled())"},
		{"an optional field ZeroFilled names is SET at 0", "r.TakeRate = new(float64)"},
		{"the zero reaches the fill", "(*SaleMetricRow).column, zero)"},
		{"a metric with no optional field fills a plain zero", "(*VisitMetricRow).column, nil)"},
		{"a fill tells the query its keys before it reads", "san_metric.Ask(query, keys)\n\n		zero := zeroSaleMetricRow(query.ZeroFilled())"},
		{"a metric with no optional field is told them too", "san_metric.Ask(query, keys)\n\n		switch key {"},
	}

	for _, must := range musts {
		if !strings.Contains(got, must.text) {
			t.Errorf("%s: want %q in the generated code", must.why, must.text)
		}
	}

	nevers := []struct {
		why, text string
	}{
		{"a string is no figure", "SaleMetric_Note"},
		{"an unsortable field has no sort", `"returns": {order`},
		{"no sort method — the sort is generated whole", "SortBy"},
		{"the message package is untouched — no gorm there", "package shopv1\n"},
		{"a metric with no id group has no ByID answer", "VisitMetricByID"},
		{"a metric with no optional field has nothing to zero-fill", "ZeroFilled() []VisitMetricField"},
		{"a plain field is never asked about — it answers 0", "case SaleMetric_Sales:\n				r.Sales"},
		{"no refusal goes out untyped", "Invalidf"},
	}

	for _, never := range nevers {
		if strings.Contains(got, never.text) {
			t.Errorf("%s: want no %q in the generated code", never.why, never.text)
		}
	}
}

func TestTheRuntimeOption(t *testing.T) {
	got := generateShop(t, Options{Runtime: "example.com/metricrt"})

	if !strings.Contains(got, `san_metric "example.com/metricrt"`) && !strings.Contains(got, `metricrt "example.com/metricrt"`) {
		t.Fatalf("want the runtime imported from example.com/metricrt")
	}
}

// buf runs the plugin once per directory: one whose files never import analytic.proto gets nothing, and no error.
func TestADirectoryWithoutTheOptions(t *testing.T) {
	out, err := run(t, request(t, []string{"shop/v1/shop.proto"}, "shop/v1/shop.proto"), Options{})
	if err != nil || len(out) != 0 {
		t.Fatalf("want nothing, got %v %v", out, err)
	}
}

func TestRefuses(t *testing.T) {
	cases := []struct {
		name, file, wantErr string
	}{
		{"a metric whose MetricData has no summary case", "bad/nosummary/v1/nosummary.proto",
			"has no case answering CountMetric the summary"},
		{"a minimum sample with no sample", "bad/nosample/v1/nosample.proto",
			"carries rank_min_sample but no rank_sample_field"},
		{"a metric service whose package has no error case for MetricRefusal", "bad/norefused/v1/norefused.proto",
			"no oneof case in its package carries warehouse.analytic_base.v1.MetricRefusal"},
		{"a metric service whose package carries MetricRefusal twice", "bad/tworefused/v1/tworefused.proto",
			"2 oneof cases in its package carry warehouse.analytic_base.v1.MetricRefusal"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := run(t, request(t, []string{tc.file}), Options{})
			if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("want an error containing %q, got %v", tc.wantErr, err)
			}
		})
	}
}
