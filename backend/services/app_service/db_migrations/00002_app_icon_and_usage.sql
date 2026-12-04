-- +goose Up
-- +goose StatementBegin
-- AN APP'S ICON AND ITS CARA PAKAI (apps-get-a-detail-page-an-icon-and-a-markdown-guide).
--
-- THE ICON is document_service's PUBLIC `app_icon` of the root team (document 00014): the app holds its document id —
-- opaque, no FK across services (HARD RULE 3) — and its public URL, copied when Root sets it (as a profile keeps its
-- avatar_url), so the list reads the icon off its own row and never asks document_service per row. Both or neither
-- (apps_icon_pair). One icon, one app (apps_icon_document_key): replacing or deleting one app's icon can never take
-- another app's file with it.
--
-- CARA PAKAI (`usage`) is Markdown, <= 5000, stored as typed; '' = none. Only AppGet reads it.
--
-- THE DESCRIPTION shrinks to a short what-it-does, <= 300 (was <= 1000). Not in production, so no data step.
ALTER TABLE apps
    ADD COLUMN icon_document_id TEXT,
    ADD COLUMN icon_url         TEXT NOT NULL DEFAULT '',
    ADD COLUMN usage            TEXT NOT NULL DEFAULT '';

ALTER TABLE apps
    ADD CONSTRAINT apps_icon_pair CHECK ((icon_document_id IS NULL) = (icon_url = '')),
    ADD CONSTRAINT apps_usage_len CHECK (char_length(usage) <= 5000);

ALTER TABLE apps DROP CONSTRAINT apps_description_len;
ALTER TABLE apps ADD CONSTRAINT apps_description_len CHECK (char_length(description) <= 300);

CREATE UNIQUE INDEX apps_icon_document_key ON apps (icon_document_id) WHERE icon_document_id IS NOT NULL;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX apps_icon_document_key;
ALTER TABLE apps DROP CONSTRAINT apps_description_len;
ALTER TABLE apps ADD CONSTRAINT apps_description_len CHECK (char_length(description) <= 1000);
ALTER TABLE apps DROP CONSTRAINT apps_usage_len, DROP CONSTRAINT apps_icon_pair;
ALTER TABLE apps DROP COLUMN usage, DROP COLUMN icon_url, DROP COLUMN icon_document_id;
-- +goose StatementEnd
