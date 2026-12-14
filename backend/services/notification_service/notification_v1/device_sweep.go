package notification_v1

import (
	"context"
	"log/slog"
	"time"
)

// DeviceKeepMonths is how long a device token is kept unused (notifications-and-device-tokens-are-cleaned-up-after-
// three-months): removed once the app has not registered it for 3 months. A dead token goes at once (PushSender).
const DeviceKeepMonths = 3

// deviceSweepBatch is how many devices one statement deletes.
const deviceSweepBatch = 1000

// deviceSweepSQL deletes a batch of devices last used before the cutoff. SKIP LOCKED: a device being registered right
// now (its row locked by the register's update) is left alone — the register makes it fresh anyway. A register racing
// the delete of its row waits for it, then writes the token anew: a device in use is never lost.
const deviceSweepSQL = `DELETE FROM notification_devices WHERE id IN (
	SELECT id FROM notification_devices
	WHERE last_used_at < ?
	ORDER BY id
	LIMIT ?
	FOR UPDATE SKIP LOCKED)`

// DeviceSweepInput is one run of the devices' sweep.
type DeviceSweepInput struct {
	// Now is the clock the 3 months are counted back from; zero is the current time.
	Now time.Time
}

// DeviceSweepResult is what one run did.
type DeviceSweepResult struct {
	// Cutoff: a device last used before it is removed.
	Cutoff time.Time
	// Swept is how many devices were removed.
	Swept int
}

// SweepDevices removes every device token unused for 3 months — a Go method, NOT an RPC: the server's daily run calls it
// beside the notifications' sweep. Idempotent; batches of deviceSweepBatch until none is left. Two instances at once
// split the rows between them (SKIP LOCKED) — no lock needed, as a device table is people × a few devices.
func (s *Service) SweepDevices(ctx context.Context, in DeviceSweepInput) (DeviceSweepResult, error) {
	now := in.Now
	if now.IsZero() {
		now = time.Now()
	}

	result := DeviceSweepResult{Cutoff: now.AddDate(0, -DeviceKeepMonths, 0)}

	for {
		deleted := s.db.
			WithContext(ctx).
			Exec(deviceSweepSQL, result.Cutoff, deviceSweepBatch)
		if deleted.Error != nil {
			return result, deleted.Error
		}

		result.Swept += int(deleted.RowsAffected)

		if deleted.RowsAffected < deviceSweepBatch {
			return result, nil
		}
	}
}

// sweepDevicesAndLog is the daily run's devices half.
func (s *Service) sweepDevicesAndLog(ctx context.Context) {
	result, err := s.SweepDevices(ctx, DeviceSweepInput{})

	switch {
	case err != nil && ctx.Err() == nil:
		slog.Warn("notification device sweep failed", slog.String("err", err.Error()), slog.Int("swept", result.Swept))
	case err == nil:
		slog.Info("notification device sweep", slog.Int("swept", result.Swept), slog.Time("cutoff", result.Cutoff))
	}
}
