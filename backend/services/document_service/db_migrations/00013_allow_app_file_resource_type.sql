-- +goose Up
-- +goose StatementBegin
-- ROOT'S APP FILES (root-publishes-apps-and-the-teams-download-them) — one version of an app the root team publishes,
-- e.g. the San Warehouse Extension's .zip: uploaded ONLY by Root, under the root team, up to 50 MiB, and read by the
-- teams the app is shown to through the app service's in-process door (AppFileURL), never a share. PRIVATE, and never
-- swept: it is kept until Root deletes the version.
--
-- ⚠ The CHECK must list every value resourceTypeFromText() can read, or the upload fails at INSERT — the proto
-- enum, resourceTypeToText/FromText, isPublic AND this constraint move together.
ALTER TABLE documents DROP CONSTRAINT documents_resource_type_valid;
ALTER TABLE documents ADD CONSTRAINT documents_resource_type_valid
    CHECK (resource_type IN ('general', 'profile_picture', 'product_image', 'order_receipt', 'payment_proof',
                             'settlement_statement', 'order_export', 'table_export', 'order_labels', 'app_file'));
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE documents DROP CONSTRAINT documents_resource_type_valid;
ALTER TABLE documents ADD CONSTRAINT documents_resource_type_valid
    CHECK (resource_type IN ('general', 'profile_picture', 'product_image', 'order_receipt', 'payment_proof',
                             'settlement_statement', 'order_export', 'table_export', 'order_labels'));
-- +goose StatementEnd
