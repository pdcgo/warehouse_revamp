-- +goose Up
-- +goose StatementBegin
-- APP ICONS (apps-get-a-detail-page-an-icon-and-a-markdown-guide) — an app's icon: a square PNG, JPEG or WebP up to
-- 1 MiB, uploaded ONLY by Root under the root team (the same gate as `app_file`), and PUBLIC like a profile picture —
-- its stable URL is copied onto the app by the app service. Never swept: it is kept until Root replaces or removes the
-- icon, or deletes the app.
--
-- ⚠ The CHECK must list every value resourceTypeFromText() can read, or the upload fails at INSERT — the proto
-- enum, resourceTypeToText/FromText, isPublic AND this constraint move together.
ALTER TABLE documents DROP CONSTRAINT documents_resource_type_valid;
ALTER TABLE documents ADD CONSTRAINT documents_resource_type_valid
    CHECK (resource_type IN ('general', 'profile_picture', 'product_image', 'order_receipt', 'payment_proof',
                             'settlement_statement', 'order_export', 'table_export', 'order_labels', 'app_file',
                             'app_icon'));
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE documents DROP CONSTRAINT documents_resource_type_valid;
ALTER TABLE documents ADD CONSTRAINT documents_resource_type_valid
    CHECK (resource_type IN ('general', 'profile_picture', 'product_image', 'order_receipt', 'payment_proof',
                             'settlement_statement', 'order_export', 'table_export', 'order_labels', 'app_file'));
-- +goose StatementEnd
