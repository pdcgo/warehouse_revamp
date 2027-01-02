package main

import (
	"context"

	"github.com/urfave/cli/v3"
)

type SequenceType int

const (
	SequenceTypeDecrement SequenceType = iota
	SequenceTypeIncrement
)

type SequenceIndex string

const (
	SequenceOrder SequenceIndex = "order"
)

type Sequence struct {
	Seq SequenceType
}

type DefaultAction cli.ActionFunc

func NewDefaultAction(
	migctx MigratorContext,
) (DefaultAction, error) {

	return func(ctx context.Context, c *cli.Command) error {

		ord := &OrderInsert{
			ID: 1878904,
		}
		migctx.Ensure(
			ord,
		)

		err := migctx.Run(ctx)
		return err
	}, nil
}
