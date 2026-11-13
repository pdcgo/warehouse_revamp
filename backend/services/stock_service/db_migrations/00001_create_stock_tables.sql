-- +goose Up
-- +goose StatementBegin

-- stock_service — Thoni's stock design: docs/business/stock_thoni/model.md, restock_flow.md, rack_flow.md.
--
-- Every table carries the `stock_` prefix: all services share one Postgres database, and the model's own names
-- (`racks`, `transactions`) are too generic to be safe there. The return-only columns (ref_order_id, return_source,
-- take_ref, origin_sku_id, origin_slot_id, publish_approved) and ORDER_TAKES / ORDER_SLOT_MAP are not here yet — they
-- come with the return and order-take slices (mulai-dari-restock-dan-rak).

-- RACKS — a warehouse's shelves. A name is unique per warehouse, case-blind (rack_flow.md). Never deleted.
CREATE TABLE stock_racks (
    id           BIGSERIAL   PRIMARY KEY,
    warehouse_id BIGINT      NOT NULL,
    name         TEXT        NOT NULL,
    image_url    TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_racks_name_present CHECK (btrim(name) <> '')
);

CREATE UNIQUE INDEX stock_racks_warehouse_name_unique ON stock_racks (warehouse_id, lower(name));

-- TRANSACTIONS — one restock (or, later, one return). Its status is the LAST row of its status log.
CREATE TABLE stock_transactions (
    id                            BIGSERIAL   PRIMARY KEY,
    type                          TEXT        NOT NULL,
    created_by                    BIGINT      NOT NULL,
    team_id                       BIGINT      NOT NULL,
    warehouse_id                  BIGINT      NOT NULL,
    shipping_id                   BIGINT      NOT NULL,
    receipt                       TEXT        NOT NULL,
    shipping_fee                  BIGINT      NOT NULL DEFAULT 0,
    additional_shipping_fee       BIGINT      NOT NULL DEFAULT 0,
    additional_shipping_proof_url TEXT,
    order_id                      TEXT,
    notes                         TEXT,
    payment_id                    BIGINT,
    publish_created               BOOLEAN     NOT NULL DEFAULT FALSE,
    publish_cancelled             BOOLEAN     NOT NULL DEFAULT FALSE,
    publish_billed                BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_transactions_type_known CHECK (type IN ('restock', 'return')),
    CONSTRAINT stock_transactions_receipt_present CHECK (btrim(receipt) <> ''),
    CONSTRAINT stock_transactions_fees_not_negative CHECK (shipping_fee >= 0 AND additional_shipping_fee >= 0)
);

-- The two lists: a selling team reads its own, a warehouse the ones coming to it — newest first.
CREATE INDEX stock_transactions_team_recent ON stock_transactions (team_id, created_at DESC, id DESC);
CREATE INDEX stock_transactions_warehouse_recent ON stock_transactions (warehouse_id, created_at DESC, id DESC);
-- kunci resi asks whether a receipt is in use, case-blind.
CREATE INDEX stock_transactions_receipt ON stock_transactions (lower(receipt));

CREATE TABLE stock_transaction_status_logs (
    id         BIGSERIAL   PRIMARY KEY,
    tx_id      BIGINT      NOT NULL REFERENCES stock_transactions (id),
    status     TEXT        NOT NULL,
    created_by BIGINT      NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_transaction_status_logs_status_known CHECK (status IN ('ongoing', 'arrived', 'approved', 'cancelled'))
);

-- The last status is the newest row of a transaction.
CREATE INDEX stock_transaction_status_logs_tx ON stock_transaction_status_logs (tx_id, id DESC);

CREATE TABLE stock_transaction_items (
    id          BIGSERIAL PRIMARY KEY,
    tx_id       BIGINT    NOT NULL REFERENCES stock_transactions (id),
    sku_id      BIGINT    NOT NULL,
    team_id     BIGINT    NOT NULL,
    supplier_id BIGINT    NOT NULL,
    count       BIGINT    NOT NULL,
    total       BIGINT    NOT NULL,

    CONSTRAINT stock_transaction_items_count_positive CHECK (count > 0),
    CONSTRAINT stock_transaction_items_total_not_negative CHECK (total >= 0)
);

CREATE INDEX stock_transaction_items_tx ON stock_transaction_items (tx_id, id);

-- SKU_STATEMENT — the running summary of one SKU in one warehouse. Written one statement per SKU, in sku_id order,
-- the arithmetic in SQL; reconciled later (not built). No CHECK on the figures: a statement may drift until reconciled.
CREATE TABLE stock_sku_statements (
    id            BIGSERIAL   PRIMARY KEY,
    sku_id        BIGINT      NOT NULL,
    warehouse_id  BIGINT      NOT NULL,
    stock_ongoing BIGINT      NOT NULL DEFAULT 0,
    stock_ready   BIGINT      NOT NULL DEFAULT 0,
    stock_lost    BIGINT      NOT NULL DEFAULT 0,
    stock_broken  BIGINT      NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX stock_sku_statements_sku_warehouse_unique ON stock_sku_statements (sku_id, warehouse_id);

-- The three slot tables are written by the placement. `tx_item_id` is not in model.md: it ties a slot back to the
-- line it was placed from, because one restock may carry the same SKU from the same supplier on two lines.
CREATE TABLE stock_sku_slots (
    id                            BIGSERIAL   PRIMARY KEY,
    count                         BIGINT      NOT NULL,
    sku_id                        BIGINT      NOT NULL,
    supplier_id                   BIGINT      NOT NULL,
    tx_id                         BIGINT      NOT NULL REFERENCES stock_transactions (id),
    tx_item_id                    BIGINT      NOT NULL REFERENCES stock_transaction_items (id),
    warehouse_id                  BIGINT      NOT NULL,
    rack_id                       BIGINT      NOT NULL REFERENCES stock_racks (id),
    team_id                       BIGINT      NOT NULL,
    unit_price                    BIGINT      NOT NULL,
    unit_shipping_cost            BIGINT      NOT NULL,
    unit_additional_shipping_cost BIGINT      NOT NULL,
    created_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_sku_slots_count_not_negative CHECK (count >= 0)
);

CREATE INDEX stock_sku_slots_rack ON stock_sku_slots (rack_id, sku_id);
CREATE INDEX stock_sku_slots_tx ON stock_sku_slots (tx_id);

CREATE TABLE stock_sku_broken_slots (
    id                            BIGSERIAL   PRIMARY KEY,
    sku_id                        BIGINT      NOT NULL,
    team_id                       BIGINT      NOT NULL,
    tx_id                         BIGINT      NOT NULL REFERENCES stock_transactions (id),
    tx_item_id                    BIGINT      NOT NULL REFERENCES stock_transaction_items (id),
    warehouse_id                  BIGINT      NOT NULL,
    supplier_id                   BIGINT      NOT NULL,
    count                         BIGINT      NOT NULL,
    rack_id                       BIGINT      NOT NULL REFERENCES stock_racks (id),
    unit_price                    BIGINT      NOT NULL,
    unit_shipping_cost            BIGINT      NOT NULL,
    unit_additional_shipping_cost BIGINT      NOT NULL,
    notes                         TEXT,
    image_of_proof_url            TEXT,
    created_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_sku_broken_slots_count_not_negative CHECK (count >= 0)
);

CREATE INDEX stock_sku_broken_slots_rack ON stock_sku_broken_slots (rack_id, sku_id);
CREATE INDEX stock_sku_broken_slots_tx ON stock_sku_broken_slots (tx_id);

CREATE TABLE stock_sku_lost_slots (
    id                            BIGSERIAL   PRIMARY KEY,
    sku_id                        BIGINT      NOT NULL,
    team_id                       BIGINT      NOT NULL,
    tx_id                         BIGINT      NOT NULL REFERENCES stock_transactions (id),
    tx_item_id                    BIGINT      NOT NULL REFERENCES stock_transaction_items (id),
    warehouse_id                  BIGINT      NOT NULL,
    supplier_id                   BIGINT      NOT NULL,
    count                         BIGINT      NOT NULL,
    unit_price                    BIGINT      NOT NULL,
    unit_shipping_cost            BIGINT      NOT NULL,
    unit_additional_shipping_cost BIGINT      NOT NULL,
    notes                         TEXT,
    created_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_sku_lost_slots_count_positive CHECK (count > 0)
);

CREATE INDEX stock_sku_lost_slots_tx ON stock_sku_lost_slots (tx_id);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE stock_sku_lost_slots;
DROP TABLE stock_sku_broken_slots;
DROP TABLE stock_sku_slots;
DROP TABLE stock_sku_statements;
DROP TABLE stock_transaction_items;
DROP TABLE stock_transaction_status_logs;
DROP TABLE stock_transactions;
DROP TABLE stock_racks;
-- +goose StatementEnd
