package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/pdcgo/san_ops_pipeline"
	"github.com/urfave/cli/v3"
)

// `san pipeline run <file>` runs ONE pipeline file with san_ops_pipeline (san-runs-a-pipeline-file-later, in
// docs/technical/packages/san_ops_pipeline/context_decision.md):
//
//	go run ./tools/san pipeline run ./pipeline/stable.yaml
//	go run ./tools/san pipeline run ./pipeline/stable.yaml --verbose
//
// Pipeline files sit in pipeline/ at the repo root, one YAML file per pipeline. The library does the work: it reads
// the file and every file its jobs import (`uses:`), refuses a bad one before anything runs, runs the jobs one at a
// time and writes a run folder, <root>/.san_ops_pipeline_cache/<stamp>-<name>/ — a log per job and summary.md. This
// command only finds the root, hands the file over, prints where the run folder is, and turns a red run into a
// non-zero exit.
//
// A MACHINE command (docs/tools/san.md, "Two shapes"): it never asks which database. A step that needs one says so
// in its own command line.

func pipelineCommand() *cli.Command {
	return &cli.Command{
		Name:  "pipeline",
		Usage: "run a pipeline file — our own CI/CD (san_ops_pipeline)",
		Commands: []*cli.Command{
			pipelineRunCommand(),
		},
	}
}

func pipelineRunCommand() *cli.Command {
	return &cli.Command{
		Name:      "run",
		Usage:     "run one pipeline file: its jobs one at a time, a log per job in .san_ops_pipeline_cache/",
		ArgsUsage: "<file>",
		Description: "Runs one pipeline file, e.g. ./pipeline/stable.yaml. The file is read from the working\n" +
			"directory; the paths inside it (uses:, dir:) are read from the repo root, where every step starts.\n\n" +
			"A terminal shows a live view; anything else gets plain lines. Every step's full output is in its\n" +
			"job's log in the run folder, printed at the end. Exits non-zero when a job failed, the run was\n" +
			"interrupted, or the file was refused.",
		Flags: []cli.Flag{
			&cli.BoolFlag{
				Name:  "verbose",
				Usage: "plain lines with every line the steps print, the job's name in front",
			},
		},
		Action: func(ctx context.Context, cmd *cli.Command) error {
			if cmd.Args().Len() != 1 {
				return errors.New("pipeline run takes one pipeline file: go run ./tools/san pipeline run ./pipeline/<file>.yaml")
			}

			root, err := repoRootOnce()
			if err != nil {
				return err
			}

			return runPipeline(ctx, os.Stdout, root, cmd.Args().First(), cmd.Bool("verbose"))
		},
	}
}

// runPipeline loads file and runs it with root as the pipeline's root, showing the run on out.
//
// The file is resolved against the WORKING DIRECTORY, the way a shell completes it, and handed to the library as an
// absolute path; every path inside it (`uses:`, `dir:`) is the library's to read from root. A red run is an error
// here — the library returns it as a Result, not an error — so `san` exits non-zero.
func runPipeline(ctx context.Context, out io.Writer, root, file string, verbose bool) error {
	path, err := filepath.Abs(file)
	if err != nil {
		return err
	}

	p, err := san_ops_pipeline.Load(root, path)
	if err != nil {
		return err
	}

	res, err := p.Run(ctx, san_ops_pipeline.RunOptions{Out: out, Verbose: verbose})
	if res != nil {
		fmt.Fprintf(out, "run folder: %s\n", res.Dir)
	}

	if err != nil {
		return err
	}

	if res.Failed() {
		return fmt.Errorf("pipeline %s: %s — the failing step's output is in its job's log in %s", p.Name, res.Status, res.Dir)
	}

	return nil
}
