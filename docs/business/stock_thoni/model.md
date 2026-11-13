```mermaid

---
config:
    layout: elk
---

erDiagram

TRANSACTIONS ||--|{ TRANSACTION_ITEMS: "memiliki beberapa"
TRANSACTIONS ||--|{ TRANSACTION_STATUS_LOGS: "memiliki beberapa"

TRANSACTIONS ||--o{ SKU_SLOT: "terhubung dengan"
TRANSACTIONS ||--o{ SKU_LOST_SLOT: ""
TRANSACTIONS ||--o{ SKU_BROKEN_SLOT: ""
SKU_SLOT ||--o{ ORDER_SLOT_MAP: ""
ORDER_TAKES ||--o{ ORDER_SLOT_MAP: ""

RACKS ||--o{ SKU_SLOT: ""
RACKS ||--o{ SKU_BROKEN_SLOT: ""

SKU_SLOT ||--o{ TRANSACTION_ITEMS: "slot asal retur"

SKU_STATEMENT {
    int id pk
    int sku_id "unique bersama warehouse_id"
    int warehouse_id
    int stock_ongoing
    int stock_ready
    int stock_lost
    int stock_broken
    timestamptz created_at
    timestamptz updated_at
}

RACKS {
    int id pk
    string name "UNIQUE (warehouse_id, lower(name))"
    int warehouse_id
    string image_url "nullable"
    timestamptz created_at
}

TRANSACTIONS {
    int id pk

    int ref_order_id "ref to order_id when return, nullable"
    string return_source "cs | warehouse, hanya retur, nullable"
    string take_ref "idempotency_key order, hanya retur, nullable"

    int created_by "ref to user"
    int team_id "ref to user team"
    int shipping_id "ref to shipping_agent_id"
    int warehouse_id
    string type "restock | return"
    string receipt
    string receipt_image_url "foto resi, nullable"

    bigint shipping_fee "default 0"
    bigint additional_shipping_fee "default 0"
    string additional_shipping_proof_url  "foto nota kurir, nullable"
    string order_id "nullable"
    string notes "nullable"
    int payment_id "nullable — kosong untuk retur"

    %% tanda dia pernah publishTopicBilled ke msg broker
    bool publish_billed

    %% tanda dia pernah publishTopicCreated ke msg broker
    bool publish_created

    %% tanda dia pernah publishTopicCancelled ke msg broker
    bool publish_cancelled

    %% tanda dia pernah publishTopicApproved ke msg broker (retur diterima)
    bool publish_approved

    timestamptz created_at
}

TRANSACTION_STATUS_LOGS {
    int id pk
    int created_by
    int tx_id fk
    string status
    timestamptz created_at
}

TRANSACTION_ITEMS {
    int id pk
    int tx_id fk
    int sku_id
    int origin_sku_id "sku saat order — hanya retur, sama dengan sku_id kalau barang sendiri, nullable"
    int origin_slot_id fk "slot asal — hanya retur, nullable"
    int team_id
    int supplier_id
    int supplier_channel_id "toko supplier tempat beli, nullable"
    int count
    bigint total
}

SKU_SLOT {
    int id pk
    int count

    int sku_id
    int supplier_id
    int tx_id fk
    int warehouse_id
    int rack_id fk
    int team_id

    bigint unit_price
    bigint unit_shipping_cost
    bigint unit_additional_shipping_cost

    timestamptz created_at
}

SKU_LOST_SLOT {
    int id pk
    int sku_id
    int team_id
    int tx_id fk
    int warehouse_id
    int supplier_id

    int count

    bigint unit_price
    bigint unit_shipping_cost
    bigint unit_additional_shipping_cost

    string notes "nullable"

    timestamptz created_at
}

SKU_BROKEN_SLOT {
    int id pk
    int sku_id
    int team_id
    int tx_id fk
    int warehouse_id
    int supplier_id

    int count
    int rack_id fk

    bigint unit_price
    bigint unit_shipping_cost
    bigint unit_additional_shipping_cost

    string notes "nullable"
    string image_of_proof_url "nullable"

    timestamptz created_at
}

ORDER_TAKES {
    int id pk
    string take_ref "unique"
    timestamptz created_at
}

ORDER_SLOT_MAP {
    int id pk
    int take_id "ref to ORDER_TAKES"
    int slot_id fk "ref to SKU_SLOT"
    string type "taken | released"

    int count
    bigint unit_fee
}

```

ERD di atas dibuat untuk mendukung mekanisme FIFO.
SKU_SLOT akan dibuat ketika barang sampai di gudang.

- TRANSACTIONS `type` berupa enum `(restock | return)`.
- TRANSACTIONS `order_id` adalah order id untuk restock bukan order atau ref ke order / outbound tertentu.
- TRANSACTIONS `ref_order_id` merujuk ke id pesanan yang retur.

### SKU_STATEMENT

Table ini `UNIQUE (sku_id, warehouse_id)`, jika kombinasi keduanya belum ada maka buat baru, jika sudah ada maka tambahkan nilai nya.
baris statement selalu ditulis urut `sku_id`.
Table ini bersifat statement artinya dia bertujuan agar kita gampang menyimpulkan kondisi suatu SKU, dia bisa saja miss dalam perhitungan saat proses `restock`, `return`, ataupun `order`, maka dari itu saya berencana mentrigger kalkulasi ulang setiap tengah malam untuk merekonsiliasi statement, bisa juga ada fungsi untuk "force reconcile" yang bisa di tekan user untuk memicu reconcile, tapi saya ingin ketika force reconcile di tekan saat jam kerja berikan user warning.

### TRANSACTION_STATUS_LOGS

status berupa enum `ongoing | arrived | approved | cancelled`

---

> Todo mekanisme `adjustment`, sedang saya pikirkan dulu.
