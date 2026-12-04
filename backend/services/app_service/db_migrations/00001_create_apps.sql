-- +goose Up
-- +goose StatementBegin
-- THE APPS ROOT PUBLISHES (root-publishes-apps-and-the-teams-download-them) — app_service's first tables. An app is a
-- name, a description and the team types it is shown to; its versions are files Root uploads, each kept until Root
-- deletes it. The FILE itself is document_service's (a private `app_file` of the root team, P1a): a version holds its
-- document id, opaque — no FK across services (HARD RULE 3).
--
-- THE TICKS are three booleans, not an array: "at least one" is a plain CHECK, and each team type's list reads its own
-- partial index. The proto maps them to `repeated TeamType show_to` (ROOT · SELLING · WAREHOUSE).
--
-- THE NEWEST VERSION is kept on the app row (latest_version_id / latest_version_at) with version_count, written ONLY in a
-- version write's transaction while it holds the app row (`SELECT … FOR UPDATE`): the list reads its row and its newest
-- version in one query, and a team never sees an app with no version (latest_version_id IS NULL — Root's alone).
--
-- HARD DELETE, as documents are: a deleted version or app is gone, its file deleted from storage first. No events.
CREATE TABLE apps (
    id                BIGSERIAL   PRIMARY KEY,
    name              TEXT        NOT NULL,
    description       TEXT        NOT NULL DEFAULT '',
    show_root         BOOLEAN     NOT NULL DEFAULT FALSE,
    show_selling      BOOLEAN     NOT NULL DEFAULT FALSE,
    show_warehouse    BOOLEAN     NOT NULL DEFAULT FALSE,
    latest_version_id BIGINT,
    latest_version_at TIMESTAMPTZ,
    version_count     INTEGER     NOT NULL DEFAULT 0,
    created_by_id     BIGINT      NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- Shown to at least one team type (the owner: "any combination, at least one").
    CONSTRAINT apps_shown_somewhere CHECK (show_root OR show_selling OR show_warehouse),
    -- Required, trimmed, ≤ 80; the description ≤ 1000 (the decision's *an app* row).
    CONSTRAINT apps_name_valid CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 80),
    CONSTRAINT apps_description_len CHECK (char_length(description) <= 1000),
    CONSTRAINT apps_version_count_valid CHECK (version_count >= 0)
);

-- Unique whatever the case: "Foo" and "foo" are one app.
CREATE UNIQUE INDEX apps_name_key ON apps (lower(name));

-- The three team views, newest version first — partial: a team never sees an app with no version.
CREATE INDEX apps_root_list ON apps (latest_version_at DESC, id DESC) WHERE show_root AND latest_version_id IS NOT NULL;
CREATE INDEX apps_selling_list ON apps (latest_version_at DESC, id DESC) WHERE show_selling AND latest_version_id IS NOT NULL;
CREATE INDEX apps_warehouse_list ON apps (latest_version_at DESC, id DESC) WHERE show_warehouse AND latest_version_id IS NOT NULL;

CREATE TABLE app_versions (
    id            BIGSERIAL   PRIMARY KEY,
    app_id        BIGINT      NOT NULL REFERENCES apps (id) ON DELETE CASCADE,
    version       TEXT        NOT NULL,
    note          TEXT        NOT NULL DEFAULT '',
    -- document_service's id of the version's file: opaque, no FK across services.
    document_id   TEXT        NOT NULL,
    -- Copied from the file (AppFile) when the version is created; a version is never edited.
    filename      TEXT        NOT NULL,
    size_bytes    BIGINT      NOT NULL,
    mime_type     TEXT        NOT NULL DEFAULT '',
    created_by_id BIGINT      NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- Required, trimmed, ≤ 40; the note ≤ 1000 (the decision's *a version* row).
    CONSTRAINT app_versions_version_valid CHECK (version = btrim(version) AND char_length(version) BETWEEN 1 AND 40),
    CONSTRAINT app_versions_note_len CHECK (char_length(note) <= 1000)
);

-- Unique within the app whatever the case: "1.2.0" once per app.
CREATE UNIQUE INDEX app_versions_version_key ON app_versions (app_id, lower(version));
-- One file, one version: deleting a version can never take another version's file with it.
CREATE UNIQUE INDEX app_versions_document_key ON app_versions (document_id);
-- The history, newest first — and the newest version a version write recomputes.
CREATE INDEX app_versions_history ON app_versions (app_id, created_at DESC, id DESC);

-- The app's newest version is one of its own; a version write recomputes it under the app row lock.
ALTER TABLE apps ADD CONSTRAINT apps_latest_fk
    FOREIGN KEY (latest_version_id) REFERENCES app_versions (id) ON DELETE SET NULL;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE apps DROP CONSTRAINT apps_latest_fk;
DROP TABLE app_versions;
DROP TABLE apps;
-- +goose StatementEnd
