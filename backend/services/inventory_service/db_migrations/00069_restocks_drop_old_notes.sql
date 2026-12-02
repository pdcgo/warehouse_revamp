-- +goose Up
-- +goose StatementBegin

-- A RESTOCK'S OLD ONE-PER-WRITER NOTES GO (a-restocks-notes-are-a-timeline-added-to-never-edited,
-- docs/business/inventory/restock_decision.md — backlog #218, P3). A restock's notes are its timeline, `restock_notes`
-- (00068): any number per restock, each added once and never edited. The screens read only the timeline since #210, and
-- the two old note sets (RestockRequestNoteSet, RestockRequestWarehouseNoteSet) are gone, so the 8 columns that held each
-- team's ONE note and its writer go too:
--
--   * `note`, `note_by_user_id`, `note_by_is_override`, `note_at`                          — the selling team's (00006, 00050)
--   * `warehouse_note`, `warehouse_note_by_user_id`, `warehouse_note_by_is_override`,
--     `warehouse_note_at`                                                                   — the receiving warehouse's (00053)
--
-- NOTHING IS COPIED HERE: 00068 copied every note already written into `restock_notes`, and every later write of the old
-- notes was also added there (#209's dual write), so the timeline already holds each of them. Their two CHECKs
-- (`restocks_note_by_user_id_check`, `restocks_warehouse_note_by_user_id_check`) go with their columns; no index names
-- them. The trail's old *note* / *warehouse_note* change rows stay (`restock_log_changes`, its field CHECK unchanged) —
-- the Riwayat still reads them.
ALTER TABLE restocks
    DROP COLUMN warehouse_note_at,
    DROP COLUMN warehouse_note_by_is_override,
    DROP COLUMN warehouse_note_by_user_id,
    DROP COLUMN warehouse_note,
    DROP COLUMN note_at,
    DROP COLUMN note_by_is_override,
    DROP COLUMN note_by_user_id,
    DROP COLUMN note;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

-- The 8 columns come back as 00006, 00050 and 00053 defined them.
ALTER TABLE restocks
    ADD COLUMN note                          TEXT        NOT NULL DEFAULT '',
    ADD COLUMN note_by_user_id               BIGINT      NOT NULL DEFAULT 0 CHECK (note_by_user_id >= 0),
    ADD COLUMN note_by_is_override           BOOLEAN     NOT NULL DEFAULT false,
    ADD COLUMN note_at                       TIMESTAMPTZ,
    ADD COLUMN warehouse_note                TEXT        NOT NULL DEFAULT '',
    ADD COLUMN warehouse_note_by_user_id     BIGINT      NOT NULL DEFAULT 0 CHECK (warehouse_note_by_user_id >= 0),
    ADD COLUMN warehouse_note_by_is_override BOOLEAN     NOT NULL DEFAULT false,
    ADD COLUMN warehouse_note_at             TIMESTAMPTZ;

-- Each side's note is that side's LATEST timeline note (the highest id — id order is the order they were added in), with
-- its writer, override mark and time: what the old one-note fields would have read had every note been written over the
-- last. A side with no timeline note reads none ('' / 0 / false / NULL).
UPDATE restocks AS r
SET note                = latest.note,
    note_by_user_id     = latest.created_by_user_id,
    note_by_is_override = latest.is_override,
    note_at             = latest.created_at
FROM (
    SELECT DISTINCT ON (restock_id) restock_id, note, created_by_user_id, is_override, created_at
    FROM restock_notes
    WHERE side = 'selling'
    ORDER BY restock_id, id DESC
) AS latest
WHERE latest.restock_id = r.id;

UPDATE restocks AS r
SET warehouse_note                = latest.note,
    warehouse_note_by_user_id     = latest.created_by_user_id,
    warehouse_note_by_is_override = latest.is_override,
    warehouse_note_at             = latest.created_at
FROM (
    SELECT DISTINCT ON (restock_id) restock_id, note, created_by_user_id, is_override, created_at
    FROM restock_notes
    WHERE side = 'warehouse'
    ORDER BY restock_id, id DESC
) AS latest
WHERE latest.restock_id = r.id;

-- +goose StatementEnd
