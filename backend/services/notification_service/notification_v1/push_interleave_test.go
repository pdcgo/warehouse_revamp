//go:build raceaudit

// The PROOF half of the device audit (the audit-sql skill, *Interleave*): the register's and the sweep's own statements,
// run step by step in two transactions — a device in use is never lost to the 3-month sweep.
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestInterleave_Device' -v ./backend/services/notification_service/notification_v1/
package notification_v1

import (
	"testing"
	"time"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
)

// THE SWEEP DELETES A STALE TOKEN WHILE ITS DEVICE OPENS THE APP: the sweep takes the token's row (unused for 4
// months) and deletes it, holding it to its commit; the register of the same token BLOCKS on that row; the sweep
// commits; the register then writes the token anew — a fresh row, last used now. Without ON CONFLICT on the token the
// register would fail; with a plain UPDATE it would find nothing and the device would be lost.
func TestInterleave_DeviceSweptWhileRegistered(t *testing.T) {
	h := san_race.New(t, "notification_devices", "notification_push_settings")

	const token = "il-stale"

	err := h.DB().Exec(`INSERT INTO notification_devices (user_id, token, platform, last_used_at) VALUES (331111, ?, 1, now() - interval '4 months')`, token).Error
	if err != nil {
		t.Fatalf("seed: %v", err)
	}

	cutoff := time.Now().AddDate(0, -DeviceKeepMonths, 0)

	var swept int64

	schedule := h.Interleave(t,
		san_race.Do("S", "the sweep deletes the stale token", func(tx *gorm.DB) error {
			deleted := tx.Exec(deviceSweepSQL, cutoff, deviceSweepBatch)
			swept = deleted.RowsAffected

			return deleted.Error
		}),
		san_race.Block("R", "the register waits on the row", func(tx *gorm.DB) error {
			return tx.Exec(deviceRegisterSQL, 331111, token, 1).Error
		}),
		san_race.Commit("S"),
		san_race.Commit("R"),
	)
	schedule.Report(t)

	r := schedule.Get("the register waits on the row")
	if !r.Blocked || !r.Released || r.Err != nil {
		t.Fatalf("the register: blocked=%v released=%v err=%v — want it held by the sweep's delete, then written", r.Blocked, r.Released, r.Err)
	}

	if swept != 1 {
		t.Fatalf("the sweep deleted %d rows, want the stale token", swept)
	}

	var fresh []time.Time

	err = h.DB().Raw(`SELECT last_used_at FROM notification_devices WHERE token = ?`, token).Scan(&fresh).Error
	if err != nil || len(fresh) != 1 || fresh[0].Before(cutoff) {
		t.Fatalf("after both: %v (%v), want ONE row, last used now — the device in use survives the sweep", fresh, err)
	}
}
