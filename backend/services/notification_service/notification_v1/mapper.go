package notification_v1

import (
	"time"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
)

// itemRow is one item of a page as the list reads it: the row's frozen fields and whether the CALLER has read it.
type itemRow struct {
	ID            uint64
	Kind          int16
	RecordID      uint64
	ActorTeamID   uint64
	ActorTeamName string
	OtherTeamID   uint64
	OtherTeamName string
	OccurredAt    time.Time
	Read          bool
}

func itemToProto(row *itemRow) *notificationv1.Notification {
	return &notificationv1.Notification{
		Id:             row.ID,
		Kind:           notificationv1.NotificationKind(row.Kind),
		OccurredAtUnix: row.OccurredAt.Unix(),
		Read:           row.Read,
		RecordId:       row.RecordID,
		ActorTeamId:    row.ActorTeamID,
		ActorTeamName:  row.ActorTeamName,
		OtherTeamId:    row.OtherTeamID,
		OtherTeamName:  row.OtherTeamName,
	}
}
