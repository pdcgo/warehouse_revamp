# Stok Gudang — Inventory Service

Peta folder ini: apa yang diurus service ini, istilah yang dipakai di semua dokumennya, dan di mana tiap alur ditulis.
Baca ini dulu, baru alurnya.

> **Nama di kode.** Service ini nantinya **menggantikan** `inventory_service` yang ada sekarang. Selama yang lama masih
> ada, kode service ini berada di `backend/services/stock_service` (proto `warehouse.stock.v1`, tabel `stock_*`). Di
> dokumen, namanya tetap **Inventory Service**.

## Apa yang diurus

Service ini mencatat semua yang terjadi pada stok SKU di gudang:

- barang **masuk** lewat restock dan retur;
- barang **keluar** lewat order — service ini menyediakan stoknya saat order dibuat, dan mengembalikannya saat order batal;
- di **rak** mana barang disimpan, dan riwayat penempatannya.

**Batasnya:** service ini hanya **mencatat** tagihan, misalnya ongkir tambahan. Penagihannya diurus service lain.

Yang memakai service ini: **Order Service** — batasannya di [OrderCreation](../order/order_creation.md).

## Service lain yang dipakai

```mermaid
flowchart LR
    O["Order Service"] -->|"ambil stok, buat dan batal retur"| S["Inventory Service"]
    S -->|"pemilik, kunci, cadangan, markup"| P["Product Service"]
    S -->|"toko milik supplier"| SU["Supplier Service"]
    S -->|"tim dan gudang"| T["Team Service"]
    S -->|"pengguna dan peran"| U["User Service"]
    S --> B["Balance Service"]
    S -->|"kirim kabar"| M["Message broker"]
    M -->|"retur diterima"| O
    M -->|"order batal"| S
```

| service                                    | dipakai untuk                                                           |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| [Product Service](../product/context.md)   | pemilik produk, produk dikunci atau tidak, stok cadangan, cross markup  |
| [Supplier Service](../supplier/context.md) | memastikan toko yang disebut di baris restock memang milik supplier-nya |
| [Team Service](../teams/context.md)        | tim dan gudang                                                          |
| [User Service](../user/context.md)         | pengguna dan perannya                                                   |
| [Balance Service](../balance/context.md)   | belum dirinci                                                           |

## Istilah

| istilah                     | artinya                                                                                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SKU**                     | produk. Di folder ini _produk_ dan _SKU_ sama artinya. Setiap SKU dimiliki satu tim                                                                                                                           |
| **tim**                     | tim penjual pemilik SKU; tim yang membuat restock dan order                                                                                                                                                   |
| **gudang**                  | tim bertipe gudang. `warehouse_id` adalah id tim gudang itu                                                                                                                                                   |
| **transaksi stok**          | satu baris `TRANSACTIONS`: satu restock atau satu retur                                                                                                                                                       |
| **item**                    | satu baris `TRANSACTION_ITEMS`: satu SKU di dalam transaksi stok, dengan jumlah dan total belanjanya                                                                                                          |
| **DB transaction**          | `BEGIN … COMMIT` di database. Selalu ditulis begini, tidak pernah disebut "transaksi", supaya tidak tertukar dengan transaksi stok                                                                            |
| **rak**                     | tempat menyimpan SKU di gudang (`RACKS`)                                                                                                                                                                      |
| **slot**                    | sejumlah unit satu SKU di satu rak, dari satu transaksi stok, dengan harga per unitnya sendiri (`SKU_SLOT`). Dibuat saat barang ditempatkan di rak                                                            |
| **slot rusak, slot hilang** | unit yang rusak (tetap di rak) atau hilang (tanpa rak), dicatat saat penempatan atau lewat penyesuaian stok (`SKU_BROKEN_SLOT`, `SKU_LOST_SLOT`)                                                              |
| **statement**               | ringkasan per SKU per gudang: dalam perjalanan, siap, rusak, hilang (`SKU_STATEMENT`). Bisa meleset, jadi direkonsiliasi tiap tengah malam — rinciannya di [model.md](./model.md)                             |
| **FIFO**                    | barang yang datang lebih dulu keluar lebih dulu: slot diambil urut `created_at` tertua, lalu `id` terkecil                                                                                                    |
| **take**                    | stok yang diambil satu order (`ORDER_TAKES`), dikenali dari `take_ref` = idempotency key order itu. Slot mana yang diambil, dan berapa, ada di `ORDER_SLOT_MAP`                                               |
| **cross**                   | SKU milik tim lain yang dijual oleh tim pemesan order                                                                                                                                                         |
| **ongkir tambahan**         | biaya kurir tambahan yang dicatat gudang saat barang tiba, lalu ditagih ke tim                                                                                                                                |
| **kunci**                   | penguncian di database supaya dua orang yang bekerja bersamaan tidak saling menimpa: _kunci resi_, _kunci retur_, kunci per transaksi stok, _kunci sku_statement_. Rinciannya di [rules.md](./rules.md#kunci) |
| **kirim kabar**             | mengirim event ke message broker **sesudah** commit. Kalau gagal, tugas berkala mengirim ulang. Rinciannya di [rules.md](./rules.md#kirim-kabar)                                                              |
| **penyesuaian stok**        | koreksi stok di rak karena barang rusak, hilang, atau ketemu (`ADJUSTMENTS`). Bukan transaksi stok                                                                                                            |

## Status transaksi stok

```mermaid
stateDiagram-v2
    [*] --> ongoing: dibuat
    ongoing --> arrived: tandai tiba
    ongoing --> cancelled: batal
    arrived --> approved: penempatan
    approved --> [*]
    cancelled --> [*]
```

| status      | di layar         | artinya                                                |
| ----------- | ---------------- | ------------------------------------------------------ |
| `ongoing`   | Dalam perjalanan | transaksi stok dibuat, barang sedang dikirim ke gudang |
| `arrived`   | Tiba             | staf gudang menandai paketnya sudah tiba               |
| `approved`  | Diterima         | staf gudang sudah menempatkan barangnya di rak         |
| `cancelled` | Dibatalkan       | dibatalkan sebelum tiba                                |

Aturannya:

- Status disimpan sebagai log (`TRANSACTION_STATUS_LOGS`). Status sebuah transaksi stok adalah **log terakhirnya**.
- Status hanya bergerak maju dan berurutan: `ongoing` → `arrived` → `approved`, atau `ongoing` → `cancelled`.
- Satu status tidak boleh tercatat dua kali untuk transaksi stok yang sama.
- **Batal hanya selama `ongoing`.** Yang sudah tiba atau sudah diterima tidak bisa dibatalkan.
- `approved` dan `cancelled` adalah status akhir: sesudahnya transaksi stok tidak bisa diapa-apakan lagi, dan yang
  `cancelled` tidak bisa menjadi `approved`.

## Jenis transaksi stok

| `type`    | apa                                                     | alurnya                              |
| --------- | ------------------------------------------------------- | ------------------------------------ |
| `restock` | barang yang dibeli tim dari supplier, dikirim ke gudang | [restock_flow.md](./restock_flow.md) |
| `return`  | barang order yang kembali ke gudang                     | [return_flow.md](./return_flow.md)   |

Setiap RPC hanya menerima transaksi stok dengan `type` miliknya. Transaksi stok dengan `type` lain dianggap **tidak
ditemukan**.

## Alur

| alur                                                                        | siapa                                                                                                                 | file                                                                     |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Restock** — buat, tandai tiba, penempatan, batal, cari                    | tim (CS, admin) membuat dan membatalkan · staf gudang menandai tiba dan menempatkan                                   | [restock_flow.md](./restock_flow.md)                                     |
| **Retur** — buat, tandai tiba, penempatan, batal                            | Order Service membuat dan membatalkan (diklaim CS atau staf gudang) · staf gudang retur menandai tiba dan menempatkan | [return_flow.md](./return_flow.md)                                       |
| **Stok untuk order** — ambil saat order dibuat, kembalikan saat order batal | Order Service                                                                                                         | [order_creation_provide.md](./order_creation_provide.md)                 |
| **Riwayat penempatan SKU** — saran rak saat menempatkan retur               | staf gudang                                                                                                           | [item_placement_history_provide.md](./item_placement_history_provide.md) |
| **Rak** — buat, cari, ubah nama dan gambar                                  | admin gudang membuat dan mengubah · semua anggota gudang mencari                                                      | [rack_flow.md](./rack_flow.md)                                           |
| **Pindah rak**                                                              | semua anggota gudang                                                                                                  | [rack_flow.md](./rack_flow.md#pindah-rak)                                |
| **Penyesuaian stok** — rusak, hilang, ketemu                                | admin gudang                                                                                                          | [adjustment_flow.md](./adjustment_flow.md)                               |
| **Opname, pindah gudang**                                                   | belum dirancang                                                                                                       | —                                                                        |

**Isian restock, ringkas.** Tim pemilik SKU mengisi: gudang tujuan, jasa kirim, dibayar dari (rekening untuk belanja
barangnya), resi, foto resi (opsional), order id dari supplier (opsional), ongkir (opsional), catatan (opsional), dan
daftar SKU. Setiap SKU membawa supplier-nya, toko supplier (opsional), total harga belanjanya, dan jumlahnya.

Selain alur: [model.md](./model.md) berisi ERD semua tabel, [rules.md](./rules.md) berisi aturan kunci dan kirim kabar
yang dipakai semua alur, dan [events.md](./events.md) berisi skema kabar yang dikirim service ini.

**Urutan baca:** dokumen ini → [model.md](./model.md) → [rules.md](./rules.md) → [restock_flow.md](./restock_flow.md) →
[return_flow.md](./return_flow.md) → [order_creation_provide.md](./order_creation_provide.md) →
[rack_flow.md](./rack_flow.md) → [adjustment_flow.md](./adjustment_flow.md).
