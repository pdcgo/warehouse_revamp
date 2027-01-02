package migration

import (
	"context"
	"fmt"
	"log/slog"
	"math"
	"sort"
	"strconv"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"
	"gorm.io/gorm"

	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/old_model"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/sideload"
)

// Liability is what one old team still owes another: the sum of their unpaid invoices in that direction.
type Liability struct {
	FromTeamID uint64 // owes
	ToTeamID   uint64 // is owed
	Amount     float64
}

// liabilitiesQuery is what `migrate liabilities` tracks: the old system's unpaid invoices, summed per direction (an
// invoice's from_team_id owes its to_team_id; an adjustment is a new invoice the other way). Added to the query: the
// NULL filter, because a key column must never be NULL. The identifier is the two OLD team ids themselves, not a hash:
// a pair paid off leaves the query (a deleted change carries no row), and its key is all that names the pair whose
// adjustment must come back to 0. A var only so a test can point it at scratch tables.
var liabilitiesQuery = san_table_mirroring.TrackedQuery{
	Name: "public.migrate_liabilities",
	Query: `select
	i.from_team_id,
	i.to_team_id,
	sum(i.amount) as amount
from invoices i
where
	i.status = 'not_paid'
	and i.from_team_id is not null
	and i.to_team_id is not null
group by (
	i.from_team_id,
	i.to_team_id
)`,
	IdentifierField: []string{"from_team_id", "to_team_id"},
}

// systemAdjustment is how liability_service stores LIABILITY_SOURCE_TYPE_SYSTEM_ADJUSTMENT in liability_logs
// (liability_v1/mapper.go, sourceSystemAdjustment). Were they ever to differ, every run would post each pair again —
// TestMigrateLiabilities's unchanged run catches it.
const systemAdjustment = "system_adjustment"

type LiabilityMigrationAction cli.ActionFunc

func NewLiabilityMigrationAction(
	migrationDB *database.MigrationDatabase,
	teamSideload sideload.TeamSideload,
	userServiceClient userv1connect.UserServiceClient,
) LiabilityMigrationAction {
	db := migrationDB.Old()

	// ctx arrives logged in as root: `migrate`'s Before (RootLogin) did it.
	return func(ctx context.Context, c *cli.Command) error {
		// Root posts every adjustment: the account this run is logged in as.
		profile, err := userServiceClient.ProfileDetail(ctx, connect.NewRequest(&userv1.ProfileDetailRequest{}))
		if err != nil {
			return fmt.Errorf("reading the root account: %w", err)
		}

		return migrateLiabilities(ctx, db, migrationDB.New(), teamSideload, profile.Msg.GetUser().GetId())
	}
}

// migrateLiabilities keeps each old team pair's debt in step in Team Balance (old-debts-come-in-as-system-adjustments):
// a pair whose old invoices changed gets one system adjustment bringing its system-adjustment total to what the old
// system says is unpaid between the two now — netted, because the new ledger holds one balance per pair — posting only
// the difference, in whichever direction it now runs. What is already in is read from the new ledger itself.
func migrateLiabilities(
	ctx context.Context,
	db *gorm.DB,
	revamp *gorm.DB,
	teams sideload.TeamSideload,
	rootID uint64,
) error {
	var newTeams []*revampTeam

	err := revamp.WithContext(ctx).
		Raw(`SELECT id, name, team_code, type FROM teams WHERE deleted = false`).
		Scan(&newTeams).
		Error
	if err != nil {
		return fmt.Errorf("reading the new teams: %w", err)
	}

	teamsByCode := map[string]*revampTeam{}
	for _, team := range newTeams {
		teamsByCode[team.TeamCode] = team
	}

	// The changed rows, by their pair of old teams (smaller id first): not acked until the pair is in step.
	pending := map[[2]uint64][]san_table_mirroring.Change[*Liability]{}

	err = san_table_mirroring.TrackWithQuery(ctx, db, &liabilitiesQuery, func(ctx context.Context, change san_table_mirroring.Change[*Liability]) error {
		from, to, err := liabilityKey(change.Key)
		if err != nil {
			return err
		}

		pair := [2]uint64{min(from, to), max(from, to)}
		pending[pair] = append(pending[pair], change)

		return nil
	})
	if err != nil {
		return err
	}

	if len(pending) == 0 {
		return nil
	}

	// What the old system says is unpaid NOW, both directions — read after the tracking, so a row changed meanwhile is
	// newer here than its stored hash and simply arrives modified on the next run.
	var rows []*Liability

	err = db.WithContext(ctx).Raw(liabilitiesQuery.Query).Scan(&rows).Error
	if err != nil {
		return fmt.Errorf("reading the old unpaid invoices: %w", err)
	}

	owed := map[[2]uint64]float64{}
	for _, row := range rows {
		owed[[2]uint64{row.FromTeamID, row.ToTeamID}] += row.Amount
	}

	pairs := make([][2]uint64, 0, len(pending))
	for pair := range pending {
		pairs = append(pairs, pair)
	}

	sort.Slice(pairs, func(i, j int) bool {
		if pairs[i][0] != pairs[j][0] {
			return pairs[i][0] < pairs[j][0]
		}

		return pairs[i][1] < pairs[j][1]
	})

	ledger := liability_v1.NewService(revamp, nil, nil, nil)

	for _, pair := range pairs {
		changes := pending[pair]

		ack := func() error {
			for _, change := range changes {
				err := change.Ack(db)
				if err != nil {
					return err
				}
			}

			return nil
		}

		if pair[0] == pair[1] {
			slog.Warn("an old team owes itself, skipped", "old_team", pair[0])

			err = ack()
			if err != nil {
				return err
			}

			continue
		}

		oldA, newA, skip, err := liabilityTeam(teams, teamsByCode, pair[0])
		if err != nil {
			return err
		}

		oldB, newB, skipB, err := liabilityTeam(teams, teamsByCode, pair[1])
		if err != nil {
			return err
		}

		if skip || skipB {
			err = ack()
			if err != nil {
				return err
			}

			continue
		}

		if newA == nil || newB == nil {
			// Not acked: the next run, after `migrate teams`, takes it.
			slog.Warn("a team of this old debt is not in the new system yet: run `migrate teams` first", "old_team_a", pair[0], "old_team_b", pair[1])
			continue
		}

		// What A owes B in the old system, netted: positive when A owes, negative when B does.
		target := owed[pair] - owed[[2]uint64{pair[1], pair[0]}]

		var held struct {
			Total float64
			Count uint64
		}

		var posting *liability_v1.Posting

		var groupID uint64

		err = revamp.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			// What A owes B under system adjustments now: B's leg is its receivable, positive when A owes.
			err := tx.Raw(`SELECT coalesce(sum(amount), 0) AS total, count(*) AS count FROM liability_logs WHERE team_id = ? AND counterparty_id = ? AND source_type = ?`,
				newB.ID, newA.ID, systemAdjustment).
				Scan(&held).
				Error
			if err != nil {
				return err
			}

			delta := target - held.Total
			if !san_money.Positive(math.Abs(delta)) {
				return nil
			}

			// Each adjustment is its own entry: the pair's next number, so none is taken for a redelivery of another.
			posting = &liability_v1.Posting{
				DebtorTeamID:   newA.ID,
				CreditorTeamID: newB.ID,
				Amount:         delta,
				SourceType:     liability_v1.SourceTypeSystemAdjustment,
				SourceID:       held.Count + 1,
				ActorID:        rootID,
				IsOverride:     true,
			}

			if delta < 0 {
				posting.DebtorTeamID, posting.CreditorTeamID, posting.Amount = newB.ID, newA.ID, -delta
			}

			groupID, err = ledger.PostEntry(ctx, tx, *posting)

			return err
		})
		if err != nil {
			return fmt.Errorf("old debt between teams %s and %s: %w", oldA.TeamCode, oldB.TeamCode, err)
		}

		if posting == nil {
			slog.Info("old debt already in step", "team_a", oldA.TeamCode, "team_b", oldB.TeamCode, "a_owes_b", target)
		} else {
			debtor, creditor := oldA.TeamCode, oldB.TeamCode
			if posting.DebtorTeamID == newB.ID {
				debtor, creditor = creditor, debtor
			}

			slog.Info("old debt kept in step as a system adjustment",
				"debtor", debtor, "creditor", creditor, "amount", posting.Amount,
				"team_a", oldA.TeamCode, "team_b", oldB.TeamCode, "a_owes_b", target, "was", held.Total,
				"adjustment", posting.SourceID, "group", groupID)
		}

		err = ack()
		if err != nil {
			return err
		}
	}

	return nil
}

// liabilityTeam finds the new team of an old team id, through the old team's code (`migrate teams` keeps it). skip is
// a team that will never be migrated — the old root team, a deleted one, one the old database lacks — so its pair is
// acked with a warning; a nil team without skip is one `migrate teams` has not made yet, so the pair waits.
func liabilityTeam(
	teams sideload.TeamSideload,
	teamsByCode map[string]*revampTeam,
	oldID uint64,
) (*old_model.Team, *revampTeam, bool, error) {
	old, err := teams.GetByID(uint(oldID))
	if err != nil {
		return nil, nil, false, fmt.Errorf("reading old team %d: %w", oldID, err)
	}

	if old == nil {
		slog.Warn("an old debt names a team the old database does not have, skipped", "old_team", oldID)
		return nil, nil, true, nil
	}

	if old.Type == "root" || old.Deleted {
		slog.Warn("an old debt names the root team or a deleted team, which are not migrated: skipped", "old_team", oldID, "code", old.TeamCode, "type", old.Type, "deleted", old.Deleted)
		return old, nil, true, nil
	}

	return old, teamsByCode[old.TeamCode], false, nil
}

// liabilityKey reads a change's (from_team_id, to_team_id) — the key a deleted change still carries.
func liabilityKey(key []any) (uint64, uint64, error) {
	if len(key) != 2 {
		return 0, 0, fmt.Errorf("an old debt's key has %d parts, want 2", len(key))
	}

	from, err := keyID(key[0])
	if err != nil {
		return 0, 0, err
	}

	to, err := keyID(key[1])
	if err != nil {
		return 0, 0, err
	}

	return from, to, nil
}

func keyID(v any) (uint64, error) {
	switch id := v.(type) {
	case int64:
		return uint64(id), nil
	case int32:
		return uint64(id), nil
	case int:
		return uint64(id), nil
	case uint64:
		return id, nil
	case string:
		return strconv.ParseUint(id, 10, 64)
	case []byte:
		return strconv.ParseUint(string(id), 10, 64)
	default:
		return 0, fmt.Errorf("an old team id of type %T in a debt's key", v)
	}
}
