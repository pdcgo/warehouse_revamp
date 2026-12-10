package main

import (
	"context"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
)

// notification_service's push handlers ask what an event does not carry (the-bell-is-a-teams-notification-feed, its ⚠
// topic → team table): the names of the teams an item names, frozen at write time, and the warehouse(s) of a restock or
// transfer whose CANCEL event names none. Each answered in-process here — reads cross services at the composition root,
// writes go through the owner.

// NewNotificationTeamNamer answers the item's team names with the same in-process TeamByIds reader liability's creditor
// names and selling's refused-return warehouse use (liabilityTeamNames) — an unscoped read, so a push with no caller in
// its context is answered. An unknown or deleted team is ABSENT: its item is written with an empty name.
func NewNotificationTeamNamer(teams *team_v1.Service) notification_service.TeamNamer {
	return &liabilityTeamNames{teams: teams}
}

// notificationRecords answers a restock's warehouse and a transfer's two warehouses from inventory_service's own rows,
// read through its models package — inventory, a publisher, stays unchanged.
type notificationRecords struct {
	db *gorm.DB
}

func NewNotificationRecords(db *gorm.DB) *notificationRecords {
	return &notificationRecords{db: db}
}

// RestockWarehouse is the warehouse the restock goes to; found=false when there is no such restock.
//
// Find, NOT First: no row is an ordinary answer here (a restock id a redelivery names after a reset), never an error.
func (r *notificationRecords) RestockWarehouse(ctx context.Context, restockID uint64) (uint64, bool, error) {
	var rows []inventory_service_models.Restock

	err := r.db.
		WithContext(ctx).
		Select("id", "warehouse_id").
		Where("id = ?", restockID).
		Limit(1).
		Find(&rows).
		Error
	if err != nil {
		return 0, false, err
	}

	if len(rows) == 0 {
		return 0, false, nil
	}

	return rows[0].WarehouseID, true, nil
}

// TransferWarehouses is the transfer's sending (A) and receiving (B) warehouse; found=false when there is no such
// transfer.
func (r *notificationRecords) TransferWarehouses(ctx context.Context, transferID uint64) (uint64, uint64, bool, error) {
	var rows []inventory_service_models.WarehouseTransfer

	err := r.db.
		WithContext(ctx).
		Select("id", "from_warehouse_id", "to_warehouse_id").
		Where("id = ?", transferID).
		Limit(1).
		Find(&rows).
		Error
	if err != nil {
		return 0, 0, false, err
	}

	if len(rows) == 0 {
		return 0, 0, false, nil
	}

	return rows[0].FromWarehouseID, rows[0].ToWarehouseID, true, nil
}
