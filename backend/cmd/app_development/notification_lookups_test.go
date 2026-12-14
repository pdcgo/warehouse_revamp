package main

import (
	"context"
	"net/http"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_service_models"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
)

// notificationTeams seeds a selling team, two warehouses and a deleted warehouse — real `teams` rows, as the push
// handlers' name seam reads them.
func notificationTeams(t *testing.T, db *gorm.DB) (selling, whA, whB, gone team_service_models.Team) {
	t.Helper()

	selling = team_service_models.Team{Type: "selling", Name: "Toko Seruni", TeamCode: "TSN331"}
	whA = team_service_models.Team{Type: "warehouse", Name: "Gudang Cempaka", TeamCode: "GCP331"}
	whB = team_service_models.Team{Type: "warehouse", Name: "Gudang Dahlia", TeamCode: "GDH331"}
	gone = team_service_models.Team{Type: "warehouse", Name: "Gudang Tutup", TeamCode: "GTT331", Deleted: true}

	for _, team := range []*team_service_models.Team{&selling, &whA, &whB, &gone} {
		err := db.Create(team).Error
		if err != nil {
			t.Fatalf("seed team: %v", err)
		}
	}

	return selling, whA, whB, gone
}

// notificationRestock and notificationTransfer insert inventory's rows the cancel events name.
func notificationRestock(t *testing.T, db *gorm.DB, seller, warehouse uint64, receipt string) uint64 {
	t.Helper()

	restock := inventory_service_models.Restock{TeamID: seller, WarehouseID: warehouse, Status: "ongoing", Receipt: receipt}

	err := db.Create(&restock).Error
	if err != nil {
		t.Fatalf("insert restock: %v", err)
	}

	return restock.ID
}

func notificationTransfer(t *testing.T, db *gorm.DB, seller, from, to uint64, receipt string) uint64 {
	t.Helper()

	transfer := inventory_service_models.WarehouseTransfer{
		TeamID: seller, FromWarehouseID: from, ToWarehouseID: to,
		Status: inventory_service_models.TransferCreated, Receipt: receipt,
	}

	err := db.Create(&transfer).Error
	if err != nil {
		t.Fatalf("insert transfer: %v", err)
	}

	return transfer.ID
}

// The name seam is the TeamByIds reader liability uses, answered with no caller in the context (a push has none): a
// live team's name, and a deleted or unknown team ABSENT — its item is written with an empty name.
func TestNotificationTeamNamer_NamesLiveTeamsAndLeavesOthersOut(t *testing.T) {
	db := san_testdb.DB(t)
	selling, whA, _, gone := notificationTeams(t, db)

	names, err := NewNotificationTeamNamer(team_v1.NewService(db, nil, nil)).
		TeamNames(context.Background(), []uint64{selling.ID, whA.ID, gone.ID, 9_331_999})
	if err != nil {
		t.Fatalf("TeamNames: %v", err)
	}

	if len(names) != 2 || names[selling.ID] != "Toko Seruni" || names[whA.ID] != "Gudang Cempaka" {
		t.Fatalf("names = %v, want only the two live teams", names)
	}
}

// The record seam reads inventory's own rows: a restock's warehouse, a transfer's A and B — and found=false, no error,
// for an id with no row.
func TestNotificationRecords_AnswerTheWarehousesOfARestockAndATransfer(t *testing.T) {
	db := san_testdb.DB(t)
	selling, whA, whB, _ := notificationTeams(t, db)

	restockID := notificationRestock(t, db, selling.ID, whA.ID, "JNE-NOTIF-331-1")
	transferID := notificationTransfer(t, db, selling.ID, whA.ID, whB.ID, "JNE-NOTIF-331-2")

	records := NewNotificationRecords(db)
	ctx := context.Background()

	warehouse, found, err := records.RestockWarehouse(ctx, restockID)
	if err != nil || !found || warehouse != whA.ID {
		t.Fatalf("RestockWarehouse = %d, %v, %v — want %d, found", warehouse, found, err, whA.ID)
	}

	from, to, found, err := records.TransferWarehouses(ctx, transferID)
	if err != nil || !found || from != whA.ID || to != whB.ID {
		t.Fatalf("TransferWarehouses = %d → %d, %v, %v — want %d → %d, found", from, to, found, err, whA.ID, whB.ID)
	}

	_, found, err = records.RestockWarehouse(ctx, restockID+1_000_000)
	if err != nil || found {
		t.Fatalf("an unknown restock = found %v, err %v — want not found, no error", found, err)
	}

	_, _, found, err = records.TransferWarehouses(ctx, transferID+1_000_000)
	if err != nil || found {
		t.Fatalf("an unknown transfer = found %v, err %v — want not found, no error", found, err)
	}
}

// THROUGH THE REAL WIRING: the two cancels whose events name no warehouse reach the right warehouses — the restock's,
// and the transfer's A and B, each naming the other — with the acting selling team's name as team_service holds it.
func TestNotificationPush_TheCancelsReachTheirWarehousesThroughTheRealSeams(t *testing.T) {
	db := san_testdb.DB(t)
	selling, whA, whB, _ := notificationTeams(t, db)

	restockID := notificationRestock(t, db, selling.ID, whA.ID, "JNE-NOTIF-331-3")
	transferID := notificationTransfer(t, db, selling.ID, whA.ID, whB.ID, "JNE-NOTIF-331-4")

	mux := http.NewServeMux()
	records := NewNotificationRecords(db)
	lookups := notification_service.Lookups{
		Teams:     NewNotificationTeamNamer(team_v1.NewService(db, nil, nil)),
		Restocks:  records,
		Transfers: records,
	}
	notification_service.NewRegister(mux, notification_v1.NewService(db, nil, notification_v1.NewNoopSender()), lookups,
		notification_v1.NewFakePushTransport(), connect.WithInterceptors())()

	at := timestamppb.New(time.Date(2026, 12, 9, 9, 0, 0, 0, time.UTC))

	pushEvent(t, mux, notification_service.RestockCancelledSubscription, &eventsv1.Event{
		EventId: "restock-cancelled:notif-331", AggregateId: "restock-cancelled:notif-331", OccurredAt: at,
		Message: &eventsv1.Event_RestockCancelled{RestockCancelled: &eventsv1.RestockCancelled{
			RestockId: restockID, TeamId: selling.ID, ActorId: 7,
		}},
	})
	pushEvent(t, mux, notification_service.WarehouseTransferCancelledSubscription, &eventsv1.Event{
		EventId: "warehouse-transfer-cancelled:notif-331", AggregateId: "warehouse-transfer-cancelled:notif-331", OccurredAt: at,
		Message: &eventsv1.Event_WarehouseTransferCancelled{WarehouseTransferCancelled: &eventsv1.WarehouseTransferCancelled{
			TransferId: transferID, TeamId: selling.ID, ActorId: 7,
		}},
	})

	var rows []notification_service_models.Notification

	err := db.
		Where("team_id IN ?", []uint64{selling.ID, whA.ID, whB.ID}).
		Order("kind, team_id").
		Find(&rows).
		Error
	if err != nil {
		t.Fatalf("read notifications: %v", err)
	}

	type got struct {
		team, record, actor, other uint64
		kind                       int16
		actorName, otherName       string
	}

	want := []got{
		{team: whA.ID, record: restockID, actor: selling.ID, actorName: "Toko Seruni",
			kind: int16(notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CANCELLED)},
		{team: whA.ID, record: transferID, actor: selling.ID, actorName: "Toko Seruni", other: whB.ID, otherName: "Gudang Dahlia",
			kind: int16(notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CANCELLED)},
		{team: whB.ID, record: transferID, actor: selling.ID, actorName: "Toko Seruni", other: whA.ID, otherName: "Gudang Cempaka",
			kind: int16(notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CANCELLED)},
	}

	if len(rows) != len(want) {
		t.Fatalf("%d rows %+v, want %d", len(rows), rows, len(want))
	}

	for i, row := range rows {
		g := got{team: row.TeamID, record: row.RecordID, actor: row.ActorTeamID, other: row.OtherTeamID, kind: row.Kind,
			actorName: row.ActorTeamName, otherName: row.OtherTeamName}
		if g != want[i] {
			t.Fatalf("row %d = %+v, want %+v", i, g, want[i])
		}
	}
}
