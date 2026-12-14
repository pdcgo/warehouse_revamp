-- +goose Up
-- +goose StatementBegin

-- A RESTOCK'S NOTES ARE A TIMELINE, ADDED TO AND NEVER EDITED (a-restocks-notes-are-a-timeline-added-to-never-edited,
-- docs/business/inventory/restock_decision.md — the owner: "we have restock_notes table, note can be multiple, like
-- history ... no edit, just append note and sorted by last inserted"). A restock's own notes leave the `restocks` row for a
-- table of their own: any number per restock, each ADDED ONCE by one of the restock's two teams and never changed or
-- removed by anyone, Root included — read newest first (id DESC).
--
--   * `side` — whose words: 'selling' = the raising selling team (restocks.team_id), 'warehouse' = the receiving
--     warehouse (restocks.warehouse_id). Root / the Administrator write on the side of the team they act in.
--   * `note` — the words: never empty, at most 1000 characters (the raise's and today's note sets' limit).
--   * `created_by_user_id` — an opaque user_service id, no FK, like every writer column of this service; 0 = not
--     recorded (a note written before 00050 kept no writer, and none is invented).
--   * `is_override` — the writer was Root or the Administrator acting in a team they hold no role in
--     (an-override-is-stamped-in-every-service), so the timeline can carry the shared badge.
--   * `created_at` — when it was added.
--
-- P1 IS ADDITIVE (backlog #209): `restocks.note` / `restocks.warehouse_note` and their writer columns (00050, 00053) STAY,
-- and every write of them also adds a row here — the raise, the selling note set, the edit's note change and the
-- warehouse's note set — so this table is complete from now on while the screens still read the old fields. Backlog #210
-- switches the screens to the timeline, then drops the old RPCs, fields and the 8 columns. Adding a note writes no trail
-- row: the timeline is its own history.
CREATE TABLE restock_notes (
    id                 BIGSERIAL   PRIMARY KEY,
    restock_id         BIGINT      NOT NULL REFERENCES restocks (id) ON DELETE CASCADE,
    side               TEXT        NOT NULL CHECK (side IN ('selling', 'warehouse')),
    note               TEXT        NOT NULL CHECK (note <> '' AND char_length(note) <= 1000),
    created_by_user_id BIGINT      NOT NULL DEFAULT 0 CHECK (created_by_user_id >= 0),
    is_override        BOOLEAN     NOT NULL DEFAULT false,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The timeline's one read: a restock's notes, the last added on top, a page at a time — and its count.
CREATE INDEX restock_notes_restock_idx ON restock_notes (restock_id, id DESC);

-- THE NOTES ALREADY WRITTEN ARE MOVED, NOT LOST (the decision's *notes already written*): each non-empty `note` becomes a
-- 'selling' row and each non-empty `warehouse_note` a 'warehouse' row, with the writer, override mark and time stored
-- beside it. A note from before 00050 has writer 0 and no time: it keeps writer 0 and takes the restock's raise time —
-- nothing is invented. Inserted oldest first (then selling before warehouse, then by restock), so id order is time order.
INSERT INTO restock_notes (restock_id, side, note, created_by_user_id, is_override, created_at)
SELECT written.restock_id, written.side, written.note, written.created_by_user_id, written.is_override, written.created_at
FROM (
    SELECT id                                AS restock_id,
           'selling'                         AS side,
           note                              AS note,
           note_by_user_id                   AS created_by_user_id,
           note_by_is_override               AS is_override,
           COALESCE(note_at, created_at)     AS created_at
    FROM restocks
    WHERE note <> ''
    UNION ALL
    SELECT id,
           'warehouse',
           warehouse_note,
           warehouse_note_by_user_id,
           warehouse_note_by_is_override,
           COALESCE(warehouse_note_at, created_at)
    FROM restocks
    WHERE warehouse_note <> ''
) AS written
ORDER BY written.created_at, written.side, written.restock_id;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

-- The notes go with their table. Until #210 the old columns still hold each team's latest note, so nothing they hold is
-- lost; a note added through RestockRequestNoteAdd alone is.
DROP TABLE restock_notes;

-- +goose StatementEnd
