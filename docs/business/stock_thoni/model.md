# Model data — Inventory Service

Semua tabel Inventory Service. Rancangannya untuk mendukung **FIFO**: stok disimpan per **slot**, dan setiap slot ingat
transaksi asalnya, raknya, dan harga per unitnya. Arti istilahnya ada di [context.md](./context.md#istilah).

## Gambaran besar

```mermaid
---
config:
    layout: elk
---

erDiagram
    TRANSACTIONS ||--|{ TRANSACTION_ITEMS : "berisi"
    TRANSACTIONS ||--|{ TRANSACTION_STATUS_LOGS : "punya log"
    TRANSACTIONS ||--o{ SKU_SLOT : "menghasilkan"
    TRANSACTIONS ||--o{ SKU_BROKEN_SLOT : "menghasilkan"
    TRANSACTIONS ||--o{ SKU_LOST_SLOT : "menghasilkan"
    RACKS ||--o{ SKU_SLOT : "menyimpan"
    RACKS ||--o{ SKU_BROKEN_SLOT : "menyimpan"
    RACKS ||--o{ SLOT_MOVES : "asal dan tujuan"
    SLOT_MOVES ||--|{ SLOT_MOVE_ITEMS : "berisi"
    SKU_SLOT ||--o{ SLOT_MOVE_ITEMS : "kind good"
    SKU_BROKEN_SLOT ||--o{ SLOT_MOVE_ITEMS : "kind broken"
    RACKS ||--o{ ADJUSTMENTS : "rak kejadian"
    ADJUSTMENTS ||--|{ ADJUSTMENT_ITEMS : "berisi"
    ADJUSTMENTS |o--o{ SKU_BROKEN_SLOT : "rusak di gudang"
    ADJUSTMENTS |o--o{ SKU_LOST_SLOT : "hilang di gudang"
    SKU_SLOT |o--o{ TRANSACTION_ITEMS : "asal item retur"
    ORDER_TAKES ||--o{ ORDER_SLOT_MAP : "dirinci per slot"
    SKU_SLOT ||--o{ ORDER_SLOT_MAP : "diambil lewat"
    SKU_STATEMENT
```

Tabelnya terbagi tiga kelompok — [Transaksi stok](#transaksi-stok), [Stok di rak](#stok-di-rak), [Order](#order) — ditambah
[SKU_STATEMENT](#sku_statement) yang berdiri sendiri. Di gambar rinci, kotak tanpa kolom adalah tabel kelompok lain yang
dirujuk.

## Transaksi stok

```mermaid
---
config:
    layout: elk
---

erDiagram
    TRANSACTIONS ||--|{ TRANSACTION_ITEMS : "berisi"
    TRANSACTIONS ||--|{ TRANSACTION_STATUS_LOGS : "punya log"
    SKU_SLOT |o--o{ TRANSACTION_ITEMS : "asal item retur"

    TRANSACTIONS {
        int id pk
        string type "restock | return"
        int team_id "tim pemilik"
        int warehouse_id "gudang tujuan"
        int created_by "pengguna pembuat"
        int shipping_id "jasa kirim (shipping_agent_id)"
        string receipt "resi"
        string receipt_image_url "foto resi, nullable"
        string notes "nullable"
        string order_id "restock: order id supplier, nullable"
        int payment_id "restock: dibayar dari, nullable"
        bigint shipping_fee "restock: ongkir belanja, default 0"
        int ref_order_id "retur: order di Order Service, nullable"
        string take_ref "retur: idempotency_key order, nullable"
        string return_source "retur: cs | warehouse, nullable"
        bigint additional_shipping_fee "saat tiba: ongkir tambahan, default 0"
        string additional_shipping_proof_url "saat tiba: foto nota kurir, nullable"
        bool publish_created "kabar restock dibuat terkirim"
        bool publish_cancelled "kabar restock batal terkirim"
        bool publish_billed "kabar penagihan terkirim"
        bool publish_approved "kabar retur diterima terkirim"
        timestamptz created_at
    }

    TRANSACTION_ITEMS {
        int id pk
        int tx_id fk
        int sku_id
        int team_id "tim pemilik"
        int supplier_id
        int supplier_channel_id "toko supplier tempat beli, nullable"
        int count
        bigint total
        int origin_sku_id "retur: sku saat order, nullable"
        int origin_slot_id fk "retur: slot asal, nullable"
    }

    TRANSACTION_STATUS_LOGS {
        int id pk
        int tx_id fk
        string status "ongoing | arrived | approved | cancelled"
        int created_by "pelaku langkah ini"
        timestamptz created_at
    }
```

**`TRANSACTIONS`** — satu restock atau satu retur. `type` berupa enum `restock | return`. Kolom yang hanya dipakai satu
jenis:

| kolom                                  | hanya untuk | artinya                                                                                         |
| -------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------- |
| `order_id`                             | restock     | order id dari **supplier** saat belanja. **Bukan** rujukan ke order atau outbound di sistem ini |
| `payment_id`                           | restock     | dibayar dari (rekening). Kosong untuk retur                                                     |
| `shipping_fee`                         | restock     | ongkir belanja                                                                                  |
| `ref_order_id`                         | retur       | id order di Order Service yang barangnya diretur                                                |
| `take_ref`                             | retur       | `idempotency_key` order itu, untuk menemukan take-nya                                           |
| `return_source`                        | retur       | siapa yang mengklaim retur: `cs` atau `warehouse`                                               |
| `publish_created`, `publish_cancelled` | restock     | `true` = kabar _restock dibuat_ / _restock batal_ sudah pernah terkirim ke message broker       |
| `publish_approved`                     | retur       | `true` = kabar _retur diterima_ sudah pernah terkirim                                           |

Kolom lain dipakai keduanya. `additional_shipping_fee` dan `additional_shipping_proof_url` diisi gudang saat **Tiba**;
`publish_billed` = kabar _penagihan ongkir tambahan_ sudah pernah terkirim. Aturan pengirimannya:
[kirim kabar](./context.md#istilah).

**`TRANSACTION_ITEMS`** — satu SKU di dalam transaksi stok.

| kolom                 | artinya                                                                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `total`               | restock: total belanja SKU ini, **tanpa** ongkir. Retur: dihitung dari slot asal — rumusnya di [return_flow.md](./return_flow.md#membuat-retur) |
| `team_id`             | tim pemilik, sama dengan `TRANSACTIONS.team_id`                                                                                                 |
| `supplier_id`         | supplier barang ini. Retur: disalin dari slot asal                                                                                              |
| `supplier_channel_id` | toko supplier tempat beli; kosong = offline                                                                                                     |
| `origin_sku_id`       | hanya retur: SKU saat order. Sama dengan `sku_id` kalau barang sendiri, beda kalau barang cross                                                 |
| `origin_slot_id`      | hanya retur: slot asal barang ini                                                                                                               |

**`TRANSACTION_STATUS_LOGS`** — riwayat status, enum `ongoing | arrived | approved | cancelled`. Status sebuah transaksi
stok = log terakhirnya ([aturannya](./context.md#status-transaksi-stok)). `created_by` = pelaku langkah itu.

## Stok di rak

```mermaid
---
config:
    layout: elk
---

erDiagram
    TRANSACTIONS ||--o{ SKU_SLOT : "menghasilkan"
    TRANSACTIONS ||--o{ SKU_BROKEN_SLOT : "menghasilkan"
    TRANSACTIONS ||--o{ SKU_LOST_SLOT : "menghasilkan"
    RACKS ||--o{ SKU_SLOT : "menyimpan"
    RACKS ||--o{ SKU_BROKEN_SLOT : "menyimpan"
    RACKS ||--o{ SLOT_MOVES : "asal dan tujuan"
    SLOT_MOVES ||--|{ SLOT_MOVE_ITEMS : "berisi"
    SKU_SLOT ||--o{ SLOT_MOVE_ITEMS : "kind good"
    SKU_BROKEN_SLOT ||--o{ SLOT_MOVE_ITEMS : "kind broken"

    RACKS {
        int id pk
        int warehouse_id
        string name "UNIQUE (warehouse_id, lower(name))"
        string image_url "nullable"
        timestamptz created_at
    }

    SKU_SLOT {
        int id pk
        int tx_id fk
        int rack_id fk
        int warehouse_id
        int sku_id
        int team_id
        int supplier_id
        int count "sisa"
        bigint unit_price
        bigint unit_shipping_cost
        bigint unit_additional_shipping_cost
        timestamptz created_at "urutan FIFO"
    }

    SKU_BROKEN_SLOT {
        int id pk
        int tx_id fk
        int adjustment_id fk "nullable, kosong = saat penerimaan"
        int rack_id fk
        int warehouse_id
        int sku_id
        int team_id
        int supplier_id
        int count
        bigint unit_price
        bigint unit_shipping_cost
        bigint unit_additional_shipping_cost
        string notes "nullable"
        string image_of_proof_url "foto barang rusak, nullable"
        timestamptz created_at
    }

    SKU_LOST_SLOT {
        int id pk
        int tx_id fk
        int adjustment_id fk "nullable, kosong = saat penerimaan"
        int warehouse_id
        int sku_id
        int team_id
        int supplier_id
        int count
        bigint unit_price
        bigint unit_shipping_cost
        bigint unit_additional_shipping_cost
        string notes "nullable"
        timestamptz created_at
    }

    SLOT_MOVES {
        int id pk
        int warehouse_id
        int from_rack_id fk
        int to_rack_id fk "beda dari from_rack_id"
        int created_by
        timestamptz created_at
    }

    SLOT_MOVE_ITEMS {
        int id pk
        int move_id fk
        int sku_id
        string kind "good atau broken"
        int from_slot_id "tanpa FK, menurut kind"
        int to_slot_id "slot baru, tanpa FK"
        int count
    }

    ADJUSTMENTS {
        int id pk
        int warehouse_id
        string type "broken | lost | found"
        int rack_id fk "rak kejadian, atau rak tempat ketemu"
        int created_by "admin gudang"
        timestamptz created_at
    }

    ADJUSTMENT_ITEMS {
        int id pk
        int adjustment_id fk
        int sku_id
        int from_slot_id "tanpa FK, menurut type, nullable"
        int to_slot_id "slot baru, tanpa FK, menurut type"
        int count
    }
```

**`SKU_SLOT`** — unit **baik** satu SKU di satu rak, dari satu transaksi stok. Dibuat saat barang **ditempatkan** di rak
(Penempatan), bukan saat Tiba.

| kolom                                                               | artinya                                                                                                                                                                        |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `count`                                                             | **sisa** unit di slot: berkurang saat order mengambil, bertambah lagi saat order batal                                                                                         |
| `unit_price`, `unit_shipping_cost`, `unit_additional_shipping_cost` | harga per unit: barang, ongkir, ongkir tambahan. Dihitung saat penempatan — rumusnya di [restock_flow.md](./restock_flow.md) dan [return_flow.md](./return_flow.md#penempatan) |
| `created_at`                                                        | urutan FIFO: slot tertua diambil lebih dulu. Retur barang sendiri menyalinnya dari slot asal                                                                                   |
| `team_id`                                                           | tim pemilik unit                                                                                                                                                               |
| `supplier_id`                                                       | asal fisik barang                                                                                                                                                              |

- **`SKU_BROKEN_SLOT`** — unit rusak. Tetap di rak, boleh dengan catatan dan foto barang rusak.
- **`SKU_LOST_SLOT`** — unit hilang. Tanpa rak, boleh dengan catatan.

Harga per unit keduanya dihitung sama seperti `SKU_SLOT`.

**`RACKS`** — rak di satu gudang. Nama unik per gudang, huruf besar dan kecil dianggap sama. Gambar boleh kosong. Aturannya
di [rack_flow.md](./rack_flow.md).

**`SLOT_MOVES`**: satu kali pindah rak, dari satu rak asal ke satu rak tujuan di gudang yang sama. Boleh memuat banyak SKU.
`created_by` = staf yang memindah. Aturannya di [rack_flow.md](./rack_flow.md#pindah-rak).

**`SLOT_MOVE_ITEMS`**: satu baris per slot asal yang diambil. Satu SKU yang diambil dari dua slot menjadi dua baris.

| kolom          | artinya                                                                         |
| -------------- | ------------------------------------------------------------------------------- |
| `kind`         | tabel slotnya: `good` = `SKU_SLOT`, `broken` = `SKU_BROKEN_SLOT`                |
| `from_slot_id` | slot asal. Tanpa foreign key, karena tabelnya tergantung `kind`                 |
| `to_slot_id`   | slot baru di rak tujuan. Tanpa foreign key, dan selalu sejenis dengan slot asal |
| `count`        | jumlah unit yang pindah dari slot asal itu                                      |

**`ADJUSTMENTS`**: satu kali penyesuaian stok di satu rak, boleh memuat banyak SKU. `created_by` = admin gudang yang
mencatat. Aturannya di [adjustment_flow.md](./adjustment_flow.md).

**`ADJUSTMENT_ITEMS`**: satu baris per slot asal. Tabel slotnya tergantung `type`, jadi tanpa foreign key.

| `type`   | `from_slot_id`                                          | `to_slot_id`      |
| -------- | ------------------------------------------------------- | ----------------- |
| `broken` | `SKU_SLOT`                                              | `SKU_BROKEN_SLOT` |
| `lost`   | `SKU_SLOT`                                              | `SKU_LOST_SLOT`   |
| `found`  | `SKU_LOST_SLOT`, atau kosong kalau tanpa catatan hilang | `SKU_SLOT`        |

`adjustment_id` di `SKU_BROKEN_SLOT` dan `SKU_LOST_SLOT`: kosong = rusak atau hilang saat penerimaan, terisi = terjadi di
gudang. `SKU_LOST_SLOT.count` bisa menjadi 0 kalau semua barangnya sudah ketemu.

## Order

```mermaid
---
config:
    layout: elk
---

erDiagram
    ORDER_TAKES ||--o{ ORDER_SLOT_MAP : "dirinci per slot"
    SKU_SLOT ||--o{ ORDER_SLOT_MAP : "diambil lewat"

    ORDER_TAKES {
        int id pk
        string take_ref "unique, idempotency_key order"
        timestamptz created_at
    }

    ORDER_SLOT_MAP {
        int id pk
        int take_id fk
        int slot_id fk
        string type "taken | released"
        int count
        bigint unit_fee "fee cross per unit"
    }
```

**`ORDER_TAKES`** — satu order yang mengambil stok. `take_ref` = `idempotency_key` order itu, unik.

**`ORDER_SLOT_MAP`** — slot mana yang diambil take itu, dan berapa unit.

- `type`: `taken` saat diambil, diubah menjadi `released` saat order batal.
- `unit_fee`: fee cross per unit, dihitung saat order dibuat; 0 untuk barang sendiri. Rumusnya di
  [order_creation_provide.md](./order_creation_provide.md).

## SKU_STATEMENT

```mermaid
erDiagram
    SKU_STATEMENT {
        int id pk
        int sku_id "UNIQUE bersama warehouse_id"
        int warehouse_id
        int stock_ongoing "dalam perjalanan"
        int stock_ready "siap"
        int stock_broken "rusak"
        int stock_lost "hilang"
        timestamptz created_at
        timestamptz updated_at
    }
```

- Ringkasan stok per SKU per gudang, supaya kondisi satu SKU mudah disimpulkan.
- `UNIQUE (sku_id, warehouse_id)`. Kalau pasangan itu belum ada, buat baris baru; kalau sudah ada, angkanya diperbarui.
- Baris statement selalu ditulis urut `sku_id`.
- Tidak bergaris ke tabel lain: ia tidak menyimpan id tabel mana pun di service ini, hanya angka ringkasan.
- Angkanya bisa meleset saat proses restock, retur, ataupun order. Karena itu:
    - rencananya dihitung ulang (direkonsiliasi) **setiap tengah malam**;
    - bisa juga ada tombol **force reconcile** yang ditekan pengguna untuk memicu rekonsiliasi. Kalau ditekan di **jam
      kerja**, pengguna diberi peringatan.
