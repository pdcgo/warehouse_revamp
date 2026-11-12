# Alur Return

## Berikut Alur Utama antar Service

```mermaid

sequenceDiagram

    participant U as CS atau Staff Gudang Retur
    participant O as Order Service
    participant I as Inventory Service
    participant S as Staff Gudang Retur
    participant M as Message Broker

    U->>O: Klaim trx return order X
    O->>I: Create Return — order X, idempotency_key, cross_skus
    I->>I: Create Return TRX dengan ref order X, item dibaca dari take, status ongoing
    I-->>O: tx_id
    S->>I: Tandai Retur sampai di gudang, ongkir tambahan opsional
    I->>I: ongoing jadi arrived
    I-->>M: kabar penagihan ongkir tambahan, kalau ada
    S->>I: Minta History Penempatan by `sku_ids`
    I-->>S: Mengembalikan riwayat penempatan
    S->>S: Staff melakukan input penempatan
    S->>I: Staff gudang mengirim req. placement
    I->>I: Buat slot baru dari item retur, arrived jadi approved
    I-->>M: kabar retur diterima
    M-->>O: retur diterima
    O->>O: retur selesai

```

## Ketentuan Transaksi Return

- Transaksi `return` berasal dari transaksi `order` dari `order service`.
- Gudang penerima return bisa jadi beda dengan gudang yang memproses orderan.
- Dalam 1 transaksi return bisa memuat: `barang dia sendiri`, `barang dari cross team`
- permintaan transaksi return bisa dibuat oleh:
    - cs / yang membuat orderan.
    - pihak gudang, misal ada paket tiba di gudang dan staff tahu itu paket return
      tapi dari pihak cs belum membuat transaksi return.
- Retur selalu memuat seluruh barang order, jumlah setiap item dibaca dari take (`ORDER_SLOT_MAP`), bukan dari payload.
- Satu order hanya boleh punya satu retur berjalan, selama status terakhirnya bukan `cancelled`.
- Barang cross sudah di akuisisi ke team pembuat `order`-an, sehingga seluruh item retur milik team itu.
- Slot hasil retur:
    - barang sendiri = penjualan batal, slot baru menyalin slot asal (harga dan `created_at`).
    - barang cross = pembelian baru team pembuat `order`-an, harga = COGS saat order, `created_at` = saat ditempatkan.
    - `supplier_id` = asal fisik barang, disalin dari slot asal.
- Ongkir tambahan saat retur tiba dibagi ke setiap unit retur dan ditagih ke team pembuat `order`-an, sama seperti restock.

## Penguncian dan Kirim Kabar

1. `kunci retur`, satu per order:

```sql
select pg_advisory_xact_lock(hashtextextended('retur:' || ${order_id}::text, 0));
```

2. `lockTxId` dan `kunci sku_statement` sama dengan [restock](./restock_flow.md).

3. `kirim kabar` sama dengan restock (`publishAndMark`), dengan `eventId` = `stock-return:${txId}:${kind}`:

| kabar                           | kolom              | dikirim ulang kalau                                      |
| ------------------------------- | ------------------ | -------------------------------------------------------- |
| penagihan ongkir tambahan retur | `publish_billed`   | `additional_shipping_fee` > 0 dan `publish_billed` false |
| retur diterima                  | `publish_approved` | status terakhir `approved` dan `publish_approved` false  |

Skema `StockReturnBilling` dan `StockReturnApproved` ada di [events](./events.md).

## Alur Logika dalam Service Inventory

```mermaid
---
config:
    layout: elk
---

flowchart TB

    reqReturn["`RPC Call: Transaksi <b>return</b> dibuat`"]
    validateTake{Validasi take}
    validateCross{Validasi sku cross}
    errorTake[Error take tidak cocok]
    errorCross[Error sku cross bukan milik tim]

    subgraph "DB Transaction — kunci retur"
        validateStatus{Validasi status}
        makeTrxRow[Buat record transaksi baru]
        makeItems[Buat item retur dari take]
        makeLog[Buat log ongoing]
        updateStmt[Perbarui SKU_STATEMENT]
    end

    errorTrxExist[Error record sudah ada]
    sendRes[Kirim response]
    waitingShipping[Retur sedang dikirim Jasa Kirim]

    reqReturn --> validateTake
    validateTake --tidak cocok--> errorTake
    validateTake --cocok--> validateCross
    validateCross --bukan milik tim--> errorCross
    validateCross --cocok atau tanpa cross--> validateStatus
    validateStatus --belum ada atau cancelled--> makeTrxRow
    validateStatus --masih berjalan, rollback--> errorTrxExist
    makeTrxRow --> makeItems --> makeLog --> updateStmt
    updateStmt --commit--> sendRes --> waitingShipping

    subgraph "RPC Procedure: Mark Arrived"
        checkPic["Check PIC Staff Gudang (Arrived)"]
        markArrived[Tandai Tiba di Gudang]
    end

    subgraph "RPC Procedure: Mark Placement"
        checkPic2["Check PIC Staff Gudang (Placement)"]
        itemPlacement[Penempatan Rak]
        markApproved[Tandai Di terima Gudang]
    end

    errorAccessDenied[Lempar Error Access Ditolak]
    createTrxCancel[Catat Pembatalan]
    finish([Selesai])

    waitingShipping --Tiba di gudang--> checkPic
    waitingShipping --Dibatalkan--> createTrxCancel
    createTrxCancel --> finish
    checkPic --no access--> errorAccessDenied
    checkPic --allowed access--> markArrived
    markArrived --> checkPic2
    checkPic2 --no access--> errorAccessDenied
    checkPic2 --allowed access--> itemPlacement
    itemPlacement --> markApproved --> finish

    style errorTake fill:#fff1f2,stroke:#f43f5e,color:#f43f5e
    style errorCross fill:#fff1f2,stroke:#f43f5e,color:#f43f5e
    style errorTrxExist fill:#fff1f2,stroke:#f43f5e,color:#f43f5e
    style errorAccessDenied fill:#fff1f2,stroke:#f43f5e,color:#f43f5e

    style finish fill:#14b8a6,stroke:#14b8a6,color:#fff

```

### Membuat Retur

- RPC Call: Transaksi <b>return</b> dibuat

    Diterima dari `Order Service`, membawa payload berbentuk `CreateReturnPayload`:

    ```proto

    message CreateReturnPayload {
        option (warehouse.role_base.v1.request_policy) = { roles: [/* dipanggil Order Service — pola antar-service belum ada */] };

        uint64              team_id = 1 [(buf.validate.field).uint64.gt = 0];               // tim pengorder — Melati, pemilik transaksi retur
        uint64              warehouse_id = 2 [(buf.validate.field).uint64.gt = 0];          // gudang retur — dari konfigurasi retur tim
        uint64              order_id = 3 [(buf.validate.field).uint64.gt = 0];              // order 78
        string              idempotency_key = 4 [(buf.validate.field).string.min_len = 1];  // K-78 — idempotency_key saat order dibuat
        uint64              created_by = 5 [(buf.validate.field).uint64.gt = 0];            // yang mengklaim — Ani (CS) atau Budi (staff)
        ReturnSource        source = 6 [(buf.validate.field).enum = { defined_only: true, not_in: [0] }];
        uint64              shipping_id = 7;   // kurir retur, default kurir saat order
        string              receipt = 8;       // resi retur, default resi order

        // Hanya barang cross: sku lama (milik pemilik stok) → sku milik tim pengorder.
        // Kosong kalau order tanpa barang cross. Jumlah dan item lainnya dibaca inventory dari take.
        map<uint64, uint64> cross_skus = 9 [(buf.validate.field).map = {
            keys:   { uint64: { gt: 0 } },
            values: { uint64: { gt: 0 } }
        }];
    }

    enum ReturnSource {
        RETURN_SOURCE_UNSPECIFIED = 0;
        RETURN_SOURCE_CS = 1;          // CS mengklaim lebih dulu
        RETURN_SOURCE_WAREHOUSE = 2;   // paket tiba lebih dulu, gudang mem-force
    }

    message CreateReturnResponse {
        uint64 tx_id = 1;
    }

    ```

    Pemetaan payload - table:

    | payload            | disimpan ke                       | dicocokkan dengan                       |
    | ------------------ | --------------------------------- | --------------------------------------- |
    | `order_id`         | `transactions.ref_order_id`       |                                         |
    | `idempotency_key`  | `transactions.take_ref`           | `order_takes.take_ref`                  |
    | `source`           | `transactions.return_source`      |                                         |
    | `cross_skus` kunci | `transaction_items.origin_sku_id` | `sku_slot.sku_id` (slot milik tim lain) |
    | `cross_skus` nilai | `transaction_items.sku_id`        |                                         |

- Validasi take

    Cari `ORDER_TAKES` dengan syarat `take_ref == payload.idempotency_key`, kemudian ambil semua baris `ORDER_SLOT_MAP` take tersebut yang bertipe `taken` beserta slot-nya. Tolak jika:
    - take tidak ditemukan.
    - tidak ada baris bertipe `taken` (order sudah dibatalkan).
    - ada slot milik tim lain (`slot.team_id != payload.team_id`) yang `sku_id`-nya tidak ada di `cross_skus`.
    - ada kunci `cross_skus` yang bukan sku cross di take tersebut.

- Validasi sku cross

    Jika `cross_skus` tidak kosong, tanyakan pemilik setiap nilai `cross_skus` ke `Product Service`, semuanya harus milik `payload.team_id`. Satu saja bukan, tolak seluruh retur. Dilakukan di luar kunci, sama seperti restock memanggil `Product Service` sebelum `kunci resi`.

- Validasi status

    Buat DB Transaction dengan `kunci retur`. Cari di table `transactions` dengan syarat `ref_order_id == payload.order_id`, kemudian jika belum ada maka lanjut, dan jika sudah ada lihat status terakhirnya, jika status terakhirnya `cancelled` maka boleh lanjut, jika bukan, maka jangan lanjut.

    Jika ditemukan retur sebelumnya untuk order ini, `take_ref`-nya harus sama dengan `payload.idempotency_key`, jika beda maka tolak.

- Buat record transaksi baru

    Buat transaksi baru bertipe `return` sesuai tabel pemetaan payload - table, ditambah `team_id`, `warehouse_id`, `created_by`, `shipping_id`, dan `receipt` dari payload. `payment_id` dikosongkan.

- Buat item retur dari take

    Buat satu baris `transaction_items` untuk setiap baris `order_slot_map` (`m`) bertipe `taken` beserta slot-nya (`s`):

    | kolom            | isi                                                                                              |
    | ---------------- | ------------------------------------------------------------------------------------------------ |
    | `origin_sku_id`  | `s.sku_id`                                                                                       |
    | `sku_id`         | `cross_skus[s.sku_id]` jika cross, selain itu `s.sku_id`                                         |
    | `origin_slot_id` | `m.slot_id`                                                                                      |
    | `supplier_id`    | `s.supplier_id`                                                                                  |
    | `count`          | `m.count`                                                                                        |
    | `total`          | `m.count * (s.unit_price + s.unit_shipping_cost + s.unit_additional_shipping_cost + m.unit_fee)` |
    | `team_id`        | `payload.team_id`, karena barang cross sudah di akuisisi ke team pembuat `order`-an              |

- Buat log ongoing

    Buat log baru terkait transaksi dengan status `ongoing`, isi `created_by` dari payload, jika dibuat cs maka berisi ID cs, jika dibuat oleh gudang maka berisi ID staff gudang.

- Perbarui SKU_STATEMENT

    `kunci sku_statement` (urut `sku_id`, dengan `sku_id` item baru di gudang retur), buat kalau belum ada, lalu tambahkan `stock_ongoing` dengan setiap `count`.

- Kirim response

    Kembalikan `CreateReturnResponse` dengan `tx_id` transaksi retur yang baru dibuat. Retur tidak mengirim kabar created, karena `Order Service` sendiri yang membuatnya.

    Bayangan saya dalam typescript dan drizzle:

    ```ts
    const take = await findTakenRows(db, payload.idempotencyKey) // order_takes + order_slot_map taken + sku_slot

    if (!take || take.rows.length === 0) throw InvalidTakeError()

    if (!isCrossMapValid(take.rows, payload.teamId, payload.crossSkus)) throw InvalidTakeError()

    const crossSkuIds = Object.values(payload.crossSkus)

    if (crossSkuIds.length > 0) {
        const owners = await productService.ownersOf(crossSkuIds)

        if (owners.some((o) => o.teamId !== payload.teamId)) throw CrossSkuNotOwnedError()
    }

    const trx = await db.transaction(async (tx) => {
        await lockReturn(tx, payload.orderId) // kunci retur

        const previous = await findReturnsOfOrder(tx, payload.orderId)

        if (previous.some((r) => r.lastStatus !== "cancelled")) throw TrxExistError() // rollback otomatis lepas kunci

        if (previous.some((r) => r.take_ref !== payload.idempotencyKey)) throw InvalidTakeError()

        const trx = await createTrx(tx, {
            ...mapPayload(payload),
            type: "return",
            payment_id: null,
        })

        await createReturnItems(tx, trx.id, take.rows, payload) // satu baris per baris map taken
        await createTrxLog(tx, { txId: trx.id, status: "ongoing", createdBy: payload.createdBy })
        await incrementOngoing(tx, trx) // kunci sku_statement

        return trx
        // sampai disini commit otomatis lepas kunci.
    })

    return { txId: trx.id }
    ```

- Retur sedang dikirim Jasa Kirim

    Paket retur sedang dikirim menuju gudang retur.

### Tandai Tiba

- Check PIC Staff Gudang (Arrived)

    Sama dengan restock, payload kurang lebih:

    ```proto

    message ReturnArrivedPayload {
        option (warehouse.role_base.v1.request_policy) = { roles: [/* peran staff gudang */] };

        uint64                         warehouse_id = 1 [(warehouse.role_base.v1.use_scope) = true];
        uint64                         tx_id = 2 [(buf.validate.field).uint64.gt = 0];
        optional AdditionalShippingFee additional_shipping_fee = 3; // sama dengan restock
    }

    ```

    warehouse_id di kiriman adalah scope. Handler memastikan transaksinya bertipe `return` dan milik gudang itu (`transactions.warehouse_id = warehouse_id`); kalau bukan, tolak.

- Tandai Tiba di Gudang

    Sama dengan restock:
    - status terakhir harus `ongoing`, termasuk retur yang dibuat gudang — tidak boleh lompat langsung ke `arrived`.
    - buat log baru dengan status `arrived`, created_by user_id dari jwt penerima.
    - jika ada ongkir tambahan catat di `additional_shipping_fee`, `additional_shipping_proof_url` (optional), lalu kirim kabar penagihan sesudah commit.
    - statement tidak berubah.

    ```ts
    await db.transaction(async function (tx) {
        await lockTxId(tx, payload.txId)

        const trx = await findTrx(tx, payload.txId)

        if (!trx || trx.type !== "return") throw NotFoundError()

        if (trx.warehouse_id !== payload.warehouseId) throw AccessDenied() // retur gudang lain

        if ((await lastStatus(tx, trx.id)) !== "ongoing") throw IllegalOperation()

        await createTrxLog(tx, { txId: trx.id, status: "arrived", createdBy: 134 /* dari jwt */ })

        if (additionalShippingFee > 0) {
            await updateAdditionalShippingFee(tx, {
                txId: trx.id,
                additionalShippingFee,
                additionalShippingProofUrl,
            })
        }
    })

    if (additionalShippingFee > 0) {
        publishAndMark("billing", payload.txId, {
            stockReturnBilling: {
                /* isi data */
            },
        })
    }
    ```

### Penempatan

- Check PIC Staff Gudang (Placement)

    Sebelum menempatkan, staff bisa meminta saran rak lewat [riwayat penempatan](./item_placement_history_provide.md). Payload kurang lebih:

    ```proto

    message ReturnPlacementPayload {
        option (warehouse.role_base.v1.request_policy) = { roles: [/* peran staff gudang */] };

        uint64             warehouse_id = 1 [(warehouse.role_base.v1.use_scope) = true];
        uint64             tx_id = 2 [(buf.validate.field).uint64.gt = 0];
        repeated Placement placements = 3; // sama dengan restock, item_id = TRANSACTION_ITEMS.id retur
    }

    ```

    Validasinya sama dengan restock: transaksi bertipe `return` milik gudang itu, status terakhir `arrived`, setiap `item_id` milik transaksi ini, jumlah setiap item sama dengan `transaction_items.count`, dan setiap rak ada serta milik gudang transaksi.

- Penempatan Rak

    Sama dengan restock: satu item bisa disebar ke beberapa rak, dan bisa ditandai rusak atau hilang. Setiap slot baru (baik, rusak, hilang) diisi `tx_id` = transaksi retur, `team_id` = `transactions.team_id`, `sku_id` dan `supplier_id` dari item retur.

- Tandai Di terima Gudang

    Berbeda dengan restock, harga slot **tidak dihitung dari total belanja**, tetapi disalin:

    ```
    ongkir_per_unit = ⌊ transactions.additional_shipping_fee ÷ Σ transaction_items.count ⌋   // pembulatan ke bawah
    ```

    | kolom slot baru                 | barang sendiri (`sku_id == origin_sku_id`)     | barang cross (`sku_id != origin_sku_id`) |
    | ------------------------------- | ---------------------------------------------- | ---------------------------------------- |
    | `unit_price`                    | slot asal (`origin_slot_id`)                   | `⌊ total ÷ count ⌋`                      |
    | `unit_shipping_cost`            | slot asal                                      | 0                                        |
    | `unit_additional_shipping_cost` | slot asal + `ongkir_per_unit`                  | `ongkir_per_unit`                        |
    | `created_at`                    | slot asal, agar kembali ke urutan FIFO aslinya | saat ditempatkan, sama seperti restock   |

    Harga yang sama berlaku untuk `SKU_BROKEN_SLOT` dan `SKU_LOST_SLOT`. Kemudian buat log `approved`, ubah statement (`stock_ongoing` berkurang, `stock_ready` / `stock_broken` / `stock_lost` bertambah), dan sesudah commit kirim kabar retur diterima.

    ```ts
    await db.transaction(async function (dbTx) {
        await lockTxId(dbTx, payload.txId)

        const tx = await dbTx.findOne("transactions", {
            where: { id: payload.txId, type: "return" },
        })

        if (!tx) throw new NotFoundError()

        if (tx.warehouse_id !== payload.warehouseId) throw new AccessDenied() // retur gudang lain

        if ((await findLastStatusOf(dbTx, tx.id)) !== "arrived") throw new IllegalOperation()

        const txItems = await dbTx.findMany("transaction_items", { where: { txId: tx.id } })

        // pemeriksaan rak dan jumlah, sama dengan restock
        if (!isPlacementValid(payload, txItems) || !(await isRacksValid(dbTx, payload, tx))) {
            throw new InvalidPlacementProvided()
        }

        const ongkirPerUnit = Math.floor(
            tx.additional_shipping_fee / sum(txItems.map((i) => i.count)),
        )

        for (const item of txItems) {
            const cost =
                item.sku_id === item.origin_sku_id
                    ? await copyFromOriginSlot(dbTx, item.origin_slot_id, ongkirPerUnit) // barang sendiri
                    : {
                          unitPrice: Math.floor(item.total / item.count), // barang cross
                          unitShippingCost: 0,
                          unitAdditionalShippingCost: ongkirPerUnit,
                          createdAt: new Date(),
                      }

            // slot baik, rusak ataupun hilang untuk item ini, sesuai payload
            await createPlacementsOf(dbTx, tx, item, payload, cost)
        }

        await createTrxLog(dbTx, { txId: tx.id, status: "approved", createdBy: 135 /* dari jwt */ })
        await updateSkuStatement(dbTx, payload)
    })

    publishAndMark("approved", payload.txId, {
        stockReturnApproved: {
            /* isi data */
        },
    })
    ```

### Pembatalan

- Catat Pembatalan

    Sama dengan restock batal, hanya bisa ketika status terakhir masih `ongoing`. Bedanya, yang meminta adalah `Order Service` (bukan CS langsung), karena retur dibuat oleh `Order Service`. Payload kurang lebih:

    ```proto
    message CancelReturnPayload {
        option (warehouse.role_base.v1.request_policy) = { roles: [/* dipanggil Order Service — pola antar-service belum ada */] };

        uint64 team_id = 1 [(buf.validate.field).uint64.gt = 0];       // tim pengorder
        uint64 tx_id = 2 [(buf.validate.field).uint64.gt = 0];         // dari CreateReturnResponse
        uint64 cancelled_by = 3 [(buf.validate.field).uint64.gt = 0];  // CS yang membatalkan klaim
    }
    ```

    Ketika ini terjadi lakukan:
    - `lockTxId` terkait
    - pastikan transaksi bertipe `return` dan `transactions.team_id` sama dengan `team_id` kiriman, kalau bukan tolak
    - periksa status terakhir masih `ongoing`, kalau bukan tolak
    - create log baru dengan status `cancelled`, created_by diisi `cancelled_by`
    - ubah `sku_statement` dengan mengurangi `stock_ongoing`
    - tidak ada kabar ke message broker, karena `Order Service` sendiri yang meminta batal

    Sesudah dibatalkan, order yang sama boleh dibuatkan retur baru (lihat Validasi status).

    ```ts
    await db.transaction(async function (tx) {
        // lock menggunakan pg_advisory_xact_lock
        await lockTxId(tx, payload.txId)

        const trx = await findTrx(tx, payload.txId)

        if (!trx || trx.type !== "return") throw NotFoundError()

        if (trx.team_id !== payload.teamId) throw AccessDenied() // retur tim lain

        if ((await lastStatus(tx, trx.id)) !== "ongoing") throw IllegalOperation() // arrived, approved, cancelled ditolak

        await createTrxLog(tx, {
            txId: trx.id,
            status: "cancelled",
            createdBy: payload.cancelledBy, // CS yang membatalkan klaim, dari payload
        })

        // kunci sku_statement: satu perintah per SKU, urut sku_id — stock_ongoing = stock_ongoing - count
        await decrementOngoing(tx, trx)
    })

    // tidak ada kabar: Order Service sendiri yang meminta batal
    ```
