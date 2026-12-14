# Restock — Inventory Service

Barang yang dibeli tim dari supplier, dikirim ke gudang. CS atau admin tim membuat dan membatalkannya; staf gudang menandai
tiba lalu menempatkannya di rak. Kunci dan kirim kabar yang disebut di sini dijelaskan di [rules.md](./rules.md).

## Alur

```mermaid
---
config:
    layout: elk
---

flowchart TB

    subgraph buat ["1. Buat restock"]
        createTrx["Permintaan dari CS atau admin tim"]
        requestItemsData["Minta data produk ke Product Service"]
        checkAttachedItems{"Periksa item"}

        subgraph kunciResi ["DB transaction — kunci resi"]
            checkCreatedTrx{"Resi sedang dipakai?"}
            createTrxRc["Simpan restock baru"]
        end
    end

    errorInvalidItem["Tolak: item tidak valid"]
    errorExist["Tolak: resi sedang dipakai"]
    waitingShipping["Dalam perjalanan — dikirim jasa kirim"]

    createTrx --> requestItemsData --> checkAttachedItems
    checkAttachedItems --tidak valid--> errorInvalidItem
    checkAttachedItems --valid--> checkCreatedTrx
    checkCreatedTrx --dipakai, rollback--> errorExist
    checkCreatedTrx --bebas--> createTrxRc
    createTrxRc --commit--> waitingShipping

    subgraph tiba ["2. Tandai tiba"]
        checkPic["Periksa akses staf gudang"]
        markArrived["Tandai tiba"]
    end

    subgraph tempat ["3. Penempatan"]
        checkPic2["Periksa akses staf gudang"]
        itemPlacement["Tempatkan di rak"]
        markApproved["Tandai diterima"]
    end

    subgraph batal ["4. Batal"]
        createTrxCancel["Catat pembatalan"]
    end

    errorAccessDenied["Tolak: akses ditolak"]
    finish(["Selesai"])

    waitingShipping --tiba di gudang--> checkPic
    waitingShipping --dibatalkan--> createTrxCancel
    checkPic --tanpa akses--> errorAccessDenied
    checkPic --boleh--> markArrived
    markArrived --> checkPic2
    checkPic2 --tanpa akses--> errorAccessDenied
    checkPic2 --boleh--> itemPlacement
    itemPlacement --> markApproved --> finish
    createTrxCancel --> finish

    style errorAccessDenied fill:#fff1f2,stroke:#f43f5e,color:#f43f5e
    style errorInvalidItem fill:#fff1f2,stroke:#f43f5e,color:#f43f5e
    style errorExist fill:#fff1f2,stroke:#f43f5e,color:#f43f5e
    style finish fill:#14b8a6,stroke:#14b8a6,color:#fff
```

Setiap kotak bernomor adalah satu RPC. Sesudah dibuat, restock berstatus **Dalam perjalanan** (`ongoing`) sampai gudang
menandainya tiba, atau tim membatalkannya. Status dan perpindahannya ada di [context.md](./context.md#status-transaksi-stok).

## 1. Buat restock

### Isian restock

CS atau admin tim membuat restock. Yang dikirim kurang lebih:

```proto
message Item {
    uint64 sku_id = 1 [(buf.validate.field).uint64.gt = 0];
    uint64 supplier_id = 2 [(buf.validate.field).uint64.gt = 0];
    uint64 count = 3 [(buf.validate.field).uint64.gt = 0];
    uint64 total = 4 [(buf.validate.field).uint64.gte = 0]; // total saat belanja exclude ongkir
    optional uint64 supplier_channel_id = 5;   // toko supplier tempat beli, kosong = offline
}

message CreateRestockPayload {
    option (warehouse.role_base.v1.request_policy) = { roles: [/* CS dan admin tim */] };

    uint64          team_id = 1 [(warehouse.role_base.v1.use_scope) = true];
    uint64          warehouse_id = 2 [(buf.validate.field).uint64.gt = 0];
    uint64          shipping_id = 3 [(buf.validate.field).uint64.gt = 0];
    string          receipt = 4 [(buf.validate.field).string.min_len = 1];
    uint64          payment_id = 5 [(buf.validate.field).uint64.gt = 0];
    uint64          shipping_fee = 6 [(buf.validate.field).uint64.gte = 0];
    optional string order_id = 7;
    repeated Item   items = 8 [(buf.validate.field).repeated.min_items = 1];
    optional string notes = 9;
    optional string receipt_image_url = 10;    // foto resi
}
```

`team_id` di kiriman adalah scope: sistem akses memastikan pengirim adalah CS atau admin tim itu sebelum handler berjalan.

### Periksa item

1. Minta data setiap item ke **Product Service**: produk ini milik siapa, apakah produk dikunci, apakah produk reserved.
2. **Semua** item harus milik tim pengirim — bandingkan jawaban Product Service dengan `CreateRestockPayload.team_id`.
   Satu saja bukan milik tim itu, tolak.
3. Kalau `supplier_channel_id` diisi, toko itu harus milik `supplier_id` di baris yang sama. Tanyakan ke
   **Supplier Service**; kalau bukan, tolak.

### Periksa resi lalu simpan

Satu DB transaction dengan **kunci resi**:

1. **Resi sedang dipakai?** Kalau resi belum pernah ada, lanjut. Kalau sudah ada, lihat status terakhir transaksi yang
   ditemukan: `cancelled` → lanjut, status lain → tolak.
2. **Simpan restock baru:**
    - baris baru di `transactions` dengan data kiriman, termasuk `receipt_image_url`;
    - log baru berstatus `ongoing`, `created_by` = pembuat request;
    - satu baris `TRANSACTION_ITEMS` per item, dengan `team_id` = `payload.team_id` dan `supplier_channel_id`-nya;
    - **kunci sku_statement**: kalau barisnya belum ada, buat baru; kalau sudah ada, tambah `stock_ongoing` dengan setiap
      `Item.count`.
3. Commit, dan kunci lepas sendiri. Gagal di tengah jalan → rollback, kunci juga lepas.
4. Sesudah commit, **kirim kabar** _restock dibuat_.

Bayangan saya dalam TypeScript dan Drizzle — semua fungsi hanya ilustrasi:

```ts
// proses ini hanya membandingkan response dari product service dengan payload.
if (!isItemsValid(payload, itemsResponse)) {
    throw InvalidItemsIncludedError() // rollback otomatis lepas kunci
}

const trx = await db.transaction(async (tx) => {
    await lockReceipt(tx, payload.receipt)

    if (await isReceiptInUse(tx, payload.receipt)) {
        throw TrxExistError() // rollback otomatis lepas kunci
    }

    const trx = await createTrx(tx, {
        payload,
        type: "restock",
        created_by: 1 /* ambil dari jwt token user id*/,
    })

    await createTrxItems(tx, trx.id, payload)
    await createTrxLog(tx, { txId: trx.id, status: "ongoing", createdBy: 1 /* dari jwt */ })
    await createOrUpdateStmt(tx, payload)

    return trx
    // sampai disini commit otomatis lepas kunci.
})

// sesudah commit
publishAndMark("created", trx.id, {
    stockRestockCreated: {
        /* isi data */
    },
})
```

## 2. Tandai tiba

Saat paket sampai di gudang, staf gudang menandainya tiba. Yang dikirim kurang lebih:

```proto
message ArrivedConfirmationRestockPayload {
    option (warehouse.role_base.v1.request_policy) = { roles: [/* peran staff gudang */] };

    uint64                           warehouse_id = 1 [(warehouse.role_base.v1.use_scope) = true];
    uint64                           tx_id = 2 [(buf.validate.field).uint64.gt = 0];
    optional AdditionalShippingFee   additional_shipping_fee = 3;
}

message AdditionalShippingFee {
    uint64              value = 1; // nilai ongkir tambahan
    optional string     image_of_proof_url = 2; // bukti nota tidak wajib
}
```

- `warehouse_id` di kiriman adalah scope: sistem akses memastikan staf anggota gudang itu sebelum handler berjalan.
- Foto nota (`image_of_proof_url`) **opsional**: gudang dan tim berada dalam satu manajemen, jadi gudang hampir bisa
  dipastikan tidak memanipulasi ongkir meskipun tanpa bukti nota.

Satu DB transaction dengan **kunci transaksi stok**:

1. Transaksinya harus bertipe `restock` dan milik gudang itu (`transactions.warehouse_id = warehouse_id`); kalau bukan,
   tolak.
2. Status terakhirnya harus `ongoing`; kalau bukan, tolak.
3. Log baru berstatus `arrived`, `created_by` = staf yang menandai (dari JWT).
4. Kalau ada ongkir tambahan, simpan ke `additional_shipping_fee` dan `additional_shipping_proof_url` (opsional).
5. Statement tidak berubah.

Sesudah commit, kalau ada ongkir tambahan: **kirim kabar** _penagihan ongkir tambahan_.

```ts
await db.transaction(async function (tx) {
    // lock menggunakan pg_advisory_xact_lock
    await lockTxId(tx, txId)

    const trx = await findTrx(tx, txId)

    if (!trx || trx.type !== "restock") throw NotFoundError()

    if (trx.warehouse_id !== payload.warehouseId) throw AccessDenied() // tx gudang lain

    if ((await lastStatus(tx, txId)) !== "ongoing") throw IllegalOperation()

    await createTrxLog(tx, {
        txId,
        status: "arrived",
        createdBy: 134, // id dari jwt token yang menandai tiba di gudang, dalam hal ini pasti staff gudang
    })

    if (additionalShippingFee > 0) {
        await updateAdditionalShippingFee(tx, {
            txId,
            additionalShippingFee,
            additionalShippingProofUrl,
        })
    }
})

if (additionalShippingFee > 0) {
    publishAndMark("billing", txId, {
        stockRestockBilling: {
            /* isi data */
        },
    })
}
```

## 3. Penempatan

Staf gudang mengirim data penempatan. Staf yang menempatkan boleh berbeda dengan staf yang menandai tiba. Yang dikirim
kurang lebih:

```proto
message PlacementRestockPayload {
    option (warehouse.role_base.v1.request_policy) = { roles: [/* peran staff gudang */] };

    uint64             warehouse_id = 1 [(warehouse.role_base.v1.use_scope) = true];
    uint64             tx_id = 2 [(buf.validate.field).uint64.gt = 0];
    repeated Placement placements = 3;
}

// item_id diperoleh dari `TRANSACTION_ITEMS.id`

message Placement {
    oneof placement {
        option (buf.validate.oneof).required = true;

        SlotPlacement       slot = 1;
        BrokenSlotPlacement broken = 2;
        LostSlotPlacement   lost = 3;
    }
}

message SlotPlacement {
    uint64 item_id = 1 [(buf.validate.field).uint64.gt = 0];
    uint64 count = 2 [(buf.validate.field).uint64.gt = 0];
    uint64 rack_id = 3 [(buf.validate.field).uint64.gt = 0];
}

message LostSlotPlacement {
    uint64 item_id = 1 [(buf.validate.field).uint64.gt = 0];
    uint64 count = 2 [(buf.validate.field).uint64.gt = 0];
    optional string notes = 3;
}

message BrokenSlotPlacement {
    uint64 item_id = 1 [(buf.validate.field).uint64.gt = 0];
    uint64 count = 2 [(buf.validate.field).uint64.gt = 0];
    uint64 rack_id = 3 [(buf.validate.field).uint64.gt = 0];
    optional string notes = 4;
    optional string image_of_proof_url = 5;   // foto barang rusak
}
```

### Aturan penempatan

- Satu SKU boleh disebar ke beberapa rak. Misal **Kaos 1000 pcs** → **rak A 500 pcs** dan **rak B 500 pcs**.
- SKU boleh ditandai **rusak di jalan** atau **hilang di jalan**.

### Periksa penempatan

- Akses: staf harus anggota gudang itu, sama seperti saat tandai tiba.
- Jumlah setiap item di `placements` harus **sama persis** dengan `TRANSACTION_ITEMS.count` saat restock dibuat. Ini
  mencegah salah input jumlah oleh staf, dan kiriman yang ditembak di luar UI. Kalau tidak sama, tolak.
- Ada `item_id` yang bukan milik transaksi ini → tolak.
- Ada `rack_id` yang tidak ditemukan, atau raknya milik gudang lain (`racks.warehouse_id` ≠ `transactions.warehouse_id`) →
  tolak.

### Hitung harga per unit lalu tandai diterima

Satu DB transaction dengan **kunci transaksi stok**. Transaksinya harus bertipe `restock`, milik gudang itu, dan status
terakhirnya `arrived`. Lalu buat slot sesuai `placements` — baik, rusak, atau hilang — dengan harga per unit:

| kolom                           | rumus                                                                                   | pembulatan |
| ------------------------------- | --------------------------------------------------------------------------------------- | ---------- |
| `unit_price`                    | `TRANSACTION_ITEMS.total / TRANSACTION_ITEMS.count`                                     | ke bawah   |
| `unit_shipping_cost`            | `TRANSACTIONS.shipping_fee / sum(TRANSACTION_ITEMS.map(item => item.count))`            | ke bawah   |
| `unit_additional_shipping_cost` | `TRANSACTIONS.additional_shipping_fee / sum(TRANSACTION_ITEMS.map(item => item.count))` | ke bawah   |

Sesudah itu log baru berstatus `approved` (`created_by` = staf yang menempatkan, dari JWT), dan statement diperbarui:
`stock_ongoing` berkurang, `stock_ready` / `stock_broken` / `stock_lost` bertambah.

```ts
// Check PIC di sini...

const payload: PlacementRestockPayload = {}

await db.transaction(async function (dbTx) {
    // lock menggunakan pg_advisory_xact_lock
    await lockTxId(dbTx, payload.txId)

    const tx = await dbTx.findOne("transactions", {
        where: { id: payload.txId, type: "restock" },
    })

    if (!tx) throw new NotFoundError()

    if (tx.warehouse_id !== payload.warehouseId) throw new AccessDenied() // tx gudang lain

    const lastStatus = await findLastStatusOf(dbTx, tx.id)

    if (lastStatus !== "arrived") throw new IllegalOperation()

    const txItems = await dbTx.findMany("transaction_items", { where: { txId: tx.id } })

    const rackIds = [...new Set(rackIdsOf(payload))]
    const racks = await dbTx.findMany("racks", { where: { id: rackIds } })

    if (racks.length !== rackIds.length || racks.some((r) => r.warehouse_id !== tx.warehouse_id)) {
        throw new InvalidPlacementProvided() // rak tidak ada, atau milik gudang lain
    }

    if (!isPlacementValid(payload, txItems)) throw new InvalidPlacementProvided()

    // penempatan di slot masing-masing, normal, broken ataupun lost
    // beserta kalkulasi atribut seperti unitPrice, unitShippingCost, UnitAdditionalShippingCost
    await createPlacements(dbTx, payload)

    await createTrxLog(dbTx, {
        txId: tx.id,
        status: "approved",
        createdBy: 135, // id dari jwt token yang mengirim request penempatan / menerima di gudang, dalam hal ini pasti staff gudang
    })
    await updateSkuStatement(dbTx, payload)
})
```

## 4. Batal

Restock hanya bisa dibatalkan selama statusnya masih `ongoing`, dan hanya oleh CS atau admin tim pemilik restock
(`transactions.team_id`) — bukan staf gudang. Yang dikirim kurang lebih:

```proto
message CancelRestockPayload {
    option (warehouse.role_base.v1.request_policy) = { roles: [/* CS dan admin tim */] };

    uint64 team_id = 1 [(warehouse.role_base.v1.use_scope) = true];
    uint64 tx_id = 2 [(buf.validate.field).uint64.gt = 0];
}
```

`team_id` di kiriman adalah scope: sistem akses memastikan pengirim adalah CS atau admin tim itu sebelum handler berjalan.

Satu DB transaction dengan **kunci transaksi stok**:

1. Transaksinya harus bertipe `restock`, dan `transactions.team_id` sama dengan `team_id` kiriman; kalau bukan, tolak.
2. Status terakhirnya harus masih `ongoing`; kalau bukan, tolak.
3. Log baru berstatus `cancelled`, `created_by` = yang meminta batal (CS atau admin tim).
4. **Kunci sku_statement**: kurangi `stock_ongoing`.

Sesudah commit, **kirim kabar** _restock batal_ — tapi hanya kalau kabar _restock dibuat_ sudah terkirim
(`publish_created` true). Kalau belum, jangan kirim sekarang: tugas berkala akan mengirim _dibuat_ dulu, baru _batal_.

```ts
const trx = await db.transaction(async function (tx) {
    // lock menggunakan pg_advisory_xact_lock
    await lockTxId(tx, payload.txId)

    const trx = await findTrx(tx, payload.txId)

    if (!trx || trx.type !== "restock") throw NotFoundError()

    if (trx.team_id !== payload.teamId) throw AccessDenied() // restock tim lain

    if ((await lastStatus(tx, trx.id)) !== "ongoing") throw IllegalOperation() // arrived, approved, cancelled ditolak

    await createTrxLog(tx, {
        txId: trx.id,
        status: "cancelled",
        createdBy: 12, // id dari jwt token, CS atau admin tim
    })

    // kunci sku_statement: satu perintah per SKU, urut sku_id — stock_ongoing = stock_ongoing - dikirim
    await decrementOngoing(tx, trx)

    return trx
})

// sesudah commit
if (trx.publish_created) {
    publishAndMark("cancelled", trx.id, {
        stockRestockCancelled: {
            /* isi data */
        },
    })
}
// kalau publish_created masih false: jangan kirim sekarang — tugas berkala
// akan mengirim created dulu, baru cancelled
```

## 5. Cari restock

Bisa dilakukan semua anggota tim (CS, admin, owner) dan semua anggota gudang, dengan paginasi.

| filter                                                              | sisi tim | sisi gudang |
| ------------------------------------------------------------------- | -------- | ----------- |
| resi atau order id supplier                                         | ✓        | ✓           |
| status                                                              | ✓        | ✓           |
| rentang tanggal: dibuat (default), tiba, diterima, atau batal       | ✓        | ✓           |
| kurir                                                               | ✓        | ✓           |
| produk — restock yang memuat SKU ini di salah satu barisnya         | ✓        | ✓           |
| dibuat oleh                                                         | ✓        | ✓           |
| tim pengirim                                                        | —        | ✓           |
| gudang tujuan                                                       | ✓        | —           |
| dibayar dari (rekening)                                             | ✓        | —           |
| supplier — restock yang memuat supplier ini di salah satu barisnya  | ✓        | —           |
| toko supplier — restock yang memuat toko ini di salah satu barisnya | ✓        | —           |

Urutan:

- `(created_at, id)` terbaru dulu (default)
- `(created_at, id)` terlama dulu — untuk mengejar kiriman yang lama belum sampai
