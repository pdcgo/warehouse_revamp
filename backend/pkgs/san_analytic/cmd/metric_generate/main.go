// Command metric_generate is a buf plugin: for every proto file holding a `(warehouse.analytic_base.v1.metric)` message
// it writes `<name>v1metric/<file>.metric.go` beside the connect package — one interface per metric, the request checks,
// the sort, the page and the answer (docs/technical/packages/san_analytic/context_decision.md).
//
// proto/buf.gen.yaml runs it through `go tool`, pinned by the root go.mod — the plugin entry is
// `local: ["go", "tool", "github.com/pdcgo/san_analytic/cmd/metric_generate"]`, `out: ../backend/gen`,
// `opt: paths=source_relative`.
//
// Its one option besides protogen's: `runtime=<import path>` — the package the generated code calls (the root's
// san_metric by default).
package main

import (
	"flag"

	"google.golang.org/protobuf/compiler/protogen"
	"google.golang.org/protobuf/types/pluginpb"

	"github.com/pdcgo/san_analytic/metricgen"
)

func main() {
	var flags flag.FlagSet

	runtime := flags.String("runtime", metricgen.DefaultRuntime, "the import path of the package the generated code calls")

	protogen.Options{ParamFunc: flags.Set}.Run(func(plugin *protogen.Plugin) error {
		// A metric's rate is `optional` (UNSET with nothing to divide by): proto3 optional is read like any field.
		plugin.SupportedFeatures = uint64(pluginpb.CodeGeneratorResponse_FEATURE_PROTO3_OPTIONAL)

		return metricgen.Generate(plugin, metricgen.Options{Runtime: *runtime})
	})
}
