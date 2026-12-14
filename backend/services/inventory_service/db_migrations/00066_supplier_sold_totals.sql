-- +goose Up
-- +goose StatementBegin
-- A SUPPLIER'S RUNNING SOLD TOTALS (docs/business/supplier/context_decision.md — a-supplier-keeps-running-sold-totals).
-- One row per supplier × store × product × warehouse: the units its orders took, its orders counted at three grains, and
-- its last order — kept by every stock transaction that writes `order` batch rows (inventory_ledgers.StockTransaction:
-- the take's and every rollback's own transaction, upserted as its LAST statement, after the stock report rows), so the
-- sold figures (Terjual, *dari N transaksi*, *Pesanan terakhir*) stop re-adding every order line on each read. Nothing
-- reads it yet (backlog #132 switches the reads); the reads it will serve are the old ones, figure for figure.
--
-- The figures are the old reads' (SupplierGoods' sold, SupplierStoreProductGoods, SupplierIDsByFigure's Terjual): per
-- ORDER TRANSACTION its `order` rows on the key's batches net to a number — below 0 while it stands, 0 once rolled back
-- (a rollback flips every row it wrote) — so
--   sold_units      = − Σ of those nets                     (Terjual)
--   orders          = the transactions netting below 0      (*dari N transaksi* per supplier × store × product)
--   orders_store    = the same, counted ONCE per order on the first product of its (supplier, store, warehouse)
--   orders_supplier = the same, counted ONCE per order on the first (store, product) of its (supplier, warehouse)
--   last_order_at   = the newest take time of a standing order (*Pesanan terakhir*), NULL when none stands.
-- An order taking two products of one supplier is ONE of its *transaksi*: per-key counts do not add up to that, hence
-- the two extra counters. A take draws in ONE warehouse (PostOrder locks the order's warehouse's batches only), so the
-- store's and the supplier's whole counts are these summed over warehouses.
--
-- `store_id` is the batch's `supplier_channel_id` (0 = no store), `warehouse_id` where the batch sits, `product_id` the
-- batch's product; a batch naming no supplier (0) is not counted. Every *_id is another service's or a key: no FK.
-- No surrogate id and no second index: one index on every take's and rollback's path.
CREATE TABLE inventory_supplier_sold_totals (
    supplier_id     BIGINT      NOT NULL CHECK (supplier_id > 0),
    store_id        BIGINT      NOT NULL DEFAULT 0 CHECK (store_id >= 0),
    product_id      BIGINT      NOT NULL,
    warehouse_id    BIGINT      NOT NULL,
    sold_units      BIGINT      NOT NULL DEFAULT 0,
    orders          BIGINT      NOT NULL DEFAULT 0,
    orders_store    BIGINT      NOT NULL DEFAULT 0,
    orders_supplier BIGINT      NOT NULL DEFAULT 0,
    last_order_at   TIMESTAMPTZ,

    PRIMARY KEY (supplier_id, store_id, product_id, warehouse_id)
);

-- THE BACKFILL — once, from the order rows already in the ledger: per order transaction and key its net, then per key,
-- with the same netting as the old reads, so a rolled-back take adds nothing and a key whose every order was rolled
-- back keeps a row of zeros (as the running writer leaves it). The marks pick the same first key as the writer
-- (inventory_ledgers/sold_totals.go): the lowest product of the store, the lowest (store, product) of the supplier.
-- Equal to the writer's rows on a fixture (TestSoldTotals_TheBackfillEqualsTheWriter reads this statement from here).
WITH per_tx AS (
    SELECT b.supplier_id, b.supplier_channel_id AS store_id, b.product_id, b.warehouse_id, l.transaction_id,
           SUM(l.change_count) AS net,
           MAX(l.created_at) FILTER (WHERE l.change_count < 0) AS taken_at
    FROM batch_logs l
    JOIN batches b ON b.id = l.batch_id
    WHERE l.change_type = 'order' AND b.supplier_id <> 0
    GROUP BY 1, 2, 3, 4, 5
), marked AS (
    SELECT per_tx.*,
           ROW_NUMBER() OVER (PARTITION BY transaction_id, supplier_id, store_id, warehouse_id ORDER BY product_id) AS in_store,
           ROW_NUMBER() OVER (PARTITION BY transaction_id, supplier_id, warehouse_id ORDER BY store_id, product_id) AS in_supplier
    FROM per_tx
)
INSERT INTO inventory_supplier_sold_totals
    (supplier_id, store_id, product_id, warehouse_id, sold_units, orders, orders_store, orders_supplier, last_order_at)
SELECT supplier_id, store_id, product_id, warehouse_id,
       -SUM(net),
       COUNT(*) FILTER (WHERE net < 0),
       COUNT(*) FILTER (WHERE net < 0 AND in_store = 1),
       COUNT(*) FILTER (WHERE net < 0 AND in_supplier = 1),
       MAX(taken_at) FILTER (WHERE net < 0)
FROM marked
GROUP BY 1, 2, 3, 4;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE inventory_supplier_sold_totals;
-- +goose StatementEnd
