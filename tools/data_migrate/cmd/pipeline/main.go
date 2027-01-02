package main

import (
	"context"
	"os"

	"github.com/urfave/cli/v3"
)

type PipelineApp *cli.Command

func NewPipelineApp(
	defaultAction DefaultAction,
) PipelineApp {
	return &cli.Command{
		Name:   "Migration With Pipeline",
		Action: cli.ActionFunc(defaultAction),
	}
}

func main() {
	var app *cli.Command

	app, cleanup, err := InitializePipelineApp()
	if err != nil {
		panic(err)
	}

	defer cleanup()

	err = app.Run(context.Background(), os.Args)
	if err != nil {
		panic(err)
	}
}
