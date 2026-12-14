# Aturan bersama — Inventory Service

Aturan yang dipakai lebih dari satu alur. Alur cukup menyebut namanya — _kunci resi_, _kirim kabar_ — rinciannya di sini.

## Kunci

Supaya dua orang yang bekerja bersamaan tidak saling menimpa. Setiap kunci lepas sendiri saat DB transaction-nya selesai,
baik commit maupun rollback.

| kunci                    | mengunci                                        | dipakai di                                        |
| ------------------------ | ----------------------------------------------- | ------------------------------------------------- |
| **kunci resi**           | satu resi — huruf besar dan kecil dianggap sama | restock: buat                                     |
| **kunci retur**          | satu order                                      | retur: buat                                       |
| **kunci transaksi stok** | satu transaksi stok (`lockTxId`)                | restock dan retur: tandai tiba, penempatan, batal |
| **kunci sku_statement**  | baris statement satu SKU di satu gudang         | setiap langkah yang mengubah statement            |

```sql
-- kunci resi
select pg_advisory_xact_lock(hashtextextended('resi:' || lower(${resi}::text), 0));

-- kunci retur
select pg_advisory_xact_lock(hashtextextended('retur:' || ${order_id}::text, 0));

-- kunci transaksi stok
select pg_advisory_xact_lock(hashtextextended('stock-tx:' || ${tx_id}::text, 0));
```

**Kunci sku_statement** tanpa advisory lock — baris `(sku_id, warehouse_id)` yang unik sudah menjadi kuncinya. Syaratnya:
satu perintah per SKU, urut `sku_id`, dan hitungan dilakukan di SQL, bukan di kode.

## Kirim kabar

Kabar ke message broker:

- Publish selalu **sesudah commit**.
- Kalau berhasil, tandai kolomnya `true`. Kalau gagal, catat error dan **jangan** balas error ke pengguna — langkahnya
  sudah berhasil.
- Tugas berkala mengirim ulang yang belum ditandai.
- Pendengar menolak kabar yang sama dua kali (`tx_id` + jenis kabar).

| kabar                                         | kolom               | dikirim ulang kalau                                                                          |
| --------------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------- |
| restock dibuat                                | `publish_created`   | `publish_created` false                                                                      |
| restock batal                                 | `publish_cancelled` | status terakhir `cancelled`, `publish_cancelled` false, **dan `publish_created` sudah true** |
| penagihan ongkir tambahan — restock dan retur | `publish_billed`    | `additional_shipping_fee` > 0 dan `publish_billed` false                                     |
| retur diterima                                | `publish_approved`  | status terakhir `approved` dan `publish_approved` false                                      |

Skema setiap kabar ada di [events.md](./events.md).

```ts
async function publishAndMark(
    kind: "created" | "cancelled" | "billing",
    txId: number,
    event: unknown,
) {
    try {
        await sendEvent({ eventId: `stock-restock:${txId}:${kind}`, event })

        await db.transaction(async function (tx) {
            await markPublished(tx, txId, kind) // publish_created, publish_cancelled, atau publish_billed = true
        })
    } catch (err) {
        logError(err) // tugas berkala akan mengirim ulang
    }
}
```

Untuk retur, `eventId`-nya `stock-return:${txId}:${kind}`, dan `kind` bisa `billing` atau `approved`.
