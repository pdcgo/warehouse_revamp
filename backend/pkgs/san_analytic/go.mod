// san_analytic generates every service's metric-read code from the analytic options on its proto
// (docs/technical/packages/san_analytic/context_decision.md). Its own module, so the root's `./...` never enters it —
// build, vet and test it from this folder. It imports NOTHING from the root module: the generator reads the options off
// the descriptors buf hands it, so the root needs san_analytic and never the other way round.
//
// The root runs it as a buf plugin through `go tool` (a `tool` line + a `replace` into this folder in the root go.mod),
// so the shared dependencies below stay at the root's versions.
module github.com/pdcgo/san_analytic

go 1.25.0

require google.golang.org/protobuf v1.36.11
