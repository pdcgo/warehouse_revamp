//go:build raceaudit

// The PROOF half of the mark-all audit (the audit-sql skill, *Interleave*): the write's own statements, run step by step
// in three transactions. It sits inside the package so it runs the real notifyTeam and markAllReadSQL — a change to
// either is a change to what this schedule proves.
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestInterleave_' -v ./backend/services/notification_service/notification_v1/
package notification_v1

import (
	"testing"
	"time"

	"gorm.io/gorm"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
)

const (
	ilTeam   uint64 = 9_331_102
	ilActor  uint64 = 9_331_101
	ilMember uint64 = 331_111
)

func ilItem(event string) NewNotification {
	return NewNotification{
		EventID: event, TeamID: ilTeam, Kind: notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CREATED,
		RecordID: 1, ActorTeamID: ilActor, ActorTeamName: "Toko Melati", OccurredAt: time.Now(),
	}
}

// TANDAI SEMUA DIBACA BESIDE TWO OPEN WRITES: write A numbers its item and holds the team's head; write B, numbering the
// next item, BLOCKS on that head until A commits; the mark-all, run while A is still open, does NOT wait — it stores the
// COMMITTED head, so A's item (numbered past it) stays unread, and so does B's. Then A commits, B goes on with the next
// number. Remove the head's FOR UPDATE and B takes A's number: its write fails (or, with no unique number, a mark read
// between B's commit and A's would cover A's item before it existed).
func TestInterleave_MarkAllNeverReachesAnOpenWrite(t *testing.T) {
	h := san_race.New(t, "notification_reads", "notification_read_marks", "notifications", "notification_heads")

	// One committed item first: the head is 1 before the schedule.
	err := h.DB().Transaction(func(tx *gorm.DB) error {
		_, err := notifyTeam(tx, ilTeam, []NewNotification{ilItem("restock-created:il-0")})

		return err
	})
	if err != nil {
		t.Fatalf("seed: %v", err)
	}

	var seqA, seqB uint64

	write := func(event string, seq *uint64) func(tx *gorm.DB) error {
		return func(tx *gorm.DB) error {
			written, err := notifyTeam(tx, ilTeam, []NewNotification{ilItem(event)})
			if err != nil {
				return err
			}

			if len(written) == 1 {
				*seq = written[0].Seq
			}

			return nil
		}
	}

	schedule := h.Interleave(t,
		san_race.Do("A", "A numbers its item, holding the head", write("restock-created:il-a", &seqA)),
		san_race.Block("B", "B waits on the head", write("restock-created:il-b", &seqB)),
		san_race.Do("M", "the mark-all reads the committed head", func(tx *gorm.DB) error {
			return tx.Exec(markAllReadSQL, ilMember, ilTeam).Error
		}),
		san_race.Commit("M"),
		san_race.Commit("A"),
		san_race.Commit("B"),
	)
	schedule.Report(t)

	b := schedule.Get("B waits on the head")
	if !b.Blocked || !b.Released || b.Err != nil {
		t.Fatalf("B: blocked=%v released=%v err=%v — want it held by A's head lock, then numbered after A", b.Blocked, b.Released, b.Err)
	}

	m := schedule.Get("the mark-all reads the committed head")
	if m.Blocked || m.Err != nil {
		t.Fatalf("the mark-all: blocked=%v err=%v — want it answered at once, waiting for no write", m.Blocked, m.Err)
	}

	if seqA != 2 || seqB != 3 {
		t.Fatalf("numbers A=%d B=%d, want 2 then 3 — in commit order", seqA, seqB)
	}

	var mark uint64

	err = h.DB().Raw(`SELECT read_through_seq FROM notification_read_marks WHERE team_id = ? AND user_id = ?`, ilTeam, ilMember).Scan(&mark).Error
	if err != nil {
		t.Fatalf("read the mark: %v", err)
	}

	if mark != 1 {
		t.Fatalf("the mark is %d, want 1 — it reached an item whose write had not committed", mark)
	}
}
