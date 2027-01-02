package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"text/tabwriter"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/urfave/cli/v3"
)

// TrackListAction is `data_migrate track list [--schema public]`: what the migration tracks in the old
// database, each with how many rows are acknowledged and when the last one was.
type TrackListAction cli.ActionFunc

// TrackResetAction is `data_migrate track reset <table>`: start one table's tracking over, so the next
// run sends every row as new.
type TrackResetAction cli.ActionFunc

func NewTrackListAction(migrationDB *database.MigrationDatabase) TrackListAction {
	db := migrationDB.Old()

	return func(ctx context.Context, c *cli.Command) error {
		schema := c.String("schema")

		tables, err := san_table_mirroring.TrackTableList(ctx, db, schema)
		if err != nil {
			return err
		}

		out := c.Root().Writer
		if out == nil {
			out = os.Stdout
		}

		if len(tables) == 0 {
			fmt.Fprintf(out, "nothing tracked in schema %s\n", schema)

			return nil
		}

		w := tabwriter.NewWriter(out, 0, 0, 2, ' ', 0)
		fmt.Fprintln(w, "NAME\tTYPE\tROWS\tLAST ACK")

		for _, table := range tables {
			lastAck := "-"
			if !table.LastAck.IsZero() {
				lastAck = table.LastAck.Local().Format("2006-01-02 15:04:05")
			}

			fmt.Fprintf(w, "%s\t%s\t%d\t%s\n", table.Name, table.Type, table.Rows, lastAck)
		}

		return w.Flush()
	}
}

func NewTrackResetAction(migrationDB *database.MigrationDatabase) TrackResetAction {
	db := migrationDB.Old()

	return func(ctx context.Context, c *cli.Command) error {
		if c.Args().Len() != 1 {
			return errors.New("track reset takes one table, e.g. `track reset public.users`")
		}

		table := c.Args().First()

		err := san_table_mirroring.TrackTableReset(ctx, db, table)
		if err != nil {
			return err
		}

		slog.Info("tracking started over: the next run sends every row as new", "table", table)

		return nil
	}
}
