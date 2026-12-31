-- +goose Up
-- +goose StatementBegin

-- A SUPPLIER AND ITS STORE CAN BE ARCHIVED (docs/business/supplier/context_decision.md#a-supplier-and-its-store-can-be-archived):
-- each row carries its OWN flag. An archived supplier or store is out of the live lists, Discover and every picker, and
-- on the archive (SupplierList / SupplierChannelList asked for ARCHIVED); its page, a past restock line and the figures
-- still read it. Archiving a supplier touches NO store row — its stores hide with it, each keeping its own flag, so
-- unarchiving brings back exactly the stores that were live.
--
-- NOT NULL DEFAULT false: every existing row is live, as it was; on Postgres 11+ a constant default is a catalog-only
-- change, so neither table is rewritten.
ALTER TABLE suppliers ADD COLUMN archived BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE supplier_channels ADD COLUMN archived BOOLEAN NOT NULL DEFAULT false;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE supplier_channels DROP COLUMN archived;
ALTER TABLE suppliers DROP COLUMN archived;
-- +goose StatementEnd
