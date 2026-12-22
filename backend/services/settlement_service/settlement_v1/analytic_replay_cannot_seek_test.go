package settlement_v1_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// replayTables is every row a replay deletes, counted.
type replayTables struct {
	shopDays, userDays, eventLogs int64
}

func countReplayTables(t *testing.T, db *gorm.DB) replayTables {
	t.Helper()

	var got replayTables

	err := db.Raw(`
SELECT (SELECT COUNT(*) FROM shop_settlement_daily_reports) AS shop_days,
       (SELECT COUNT(*) FROM user_settlement_daily_reports) AS user_days,
       (SELECT COUNT(*) FROM settlement_event_logs)         AS event_logs`).
		Row().
		Scan(&got.shopDays, &got.userDays, &got.eventLogs)
	if err != nil {
		t.Fatalf("count the replay's tables: %v", err)
	}

	return got
}

// A BROKER THAT CANNOT SEEK IS REFUSED BEFORE THE DELETE (backlog #341, the-replay-seeks-the-broker's 🔄 line): the
// local Pub/Sub emulator answers a seek with Unimplemented, so a replay there that cleared its range would leave the
// reports empty for good and answer "cleared but the seek failed". Refused by name instead — every report row, every
// claim and the person's last day as they were, no seek, the lock released.
func TestAnalyticReplayCompute_RefusesABrokerThatCannotSeek(t *testing.T) {
	db := san_testdb.DB(t)
	broker := &fakeBroker{
		window:     7 * 24 * time.Hour,
		cannotSeek: errors.New("the local Pub/Sub emulator cannot replay"),
	}
	svc := settlement_v1.NewService(db, nil, broker, nil, nil, nil, nil)

	fold(t, svc,
		logPosted(1, jakartaDay(-1), shop, order, creator, creator,
			settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL, -sale),
		logPosted(2, jakartaDay(0), shop, order, creator, 3,
			settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, 100_000),
	)

	before := countReplayTables(t, db)
	if before.shopDays == 0 || before.userDays == 0 || before.eventLogs == 0 {
		t.Fatalf("the fold left %+v — want rows in every table the replay deletes", before)
	}

	lastBefore := lastDay(t, db, creator)

	_, err := svc.AnalyticReplayCompute(context.Background(), connect.NewRequest(&settlementv1.AnalyticReplayComputeRequest{
		StartDate: jakartaDay(-1),
	}))

	// The rows first — they are what a missing check loses.
	after := countReplayTables(t, db)
	if after != before {
		t.Fatalf("rows after the refused replay = %+v, want every one kept: %+v (the replay answered %v)", after, before, err)
	}

	if connect.CodeOf(err) != connect.CodeFailedPrecondition || !strings.Contains(err.Error(), "emulator cannot replay") {
		t.Fatalf("a broker that cannot seek: got %v, want FailedPrecondition naming the emulator", err)
	}

	wantRefusal(t, err, "broker_cannot_seek")

	if !strings.Contains(err.Error(), "before deleting anything") {
		t.Fatalf("the refusal %q does not say the reports were left as they were", err)
	}

	if day := lastDay(t, db, creator); day != lastBefore {
		t.Fatalf("last_day after the refused replay = %q, want %q", day, lastBefore)
	}

	if len(broker.seeks) != 0 {
		t.Fatalf("a refused replay seeked %d times", len(broker.seeks))
	}

	if value := lockValue(t, db); value != `{"lock":false}` {
		t.Fatalf("lock after the refused replay = %s, want released", value)
	}
}
