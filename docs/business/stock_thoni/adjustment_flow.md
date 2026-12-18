# Penyesuaian stok

Mengoreksi stok di rak saat barangnya **rusak**, **hilang**, atau **ketemu** lagi. Rusak dan hilang saat restock atau retur
diterima tidak dicatat di sini, tapi di penempatannya.

## Ketentuan

- Yang boleh mencatat: hanya **admin gudang**.
- Sekali mencatat untuk satu jenis (`broken`, `lost`, atau `found`) di satu rak. Boleh banyak `sku`.
- Langsung berlaku, dan catatannya tidak bisa diubah atau dihapus.
- Setiap pencatatan disimpan di [`ADJUSTMENTS` dan `ADJUSTMENT_ITEMS`](./model.md#stok-di-rak).
- Baris `SKU_STATEMENT` setiap `sku` dikunci dengan [kunci sku_statement](./rules.md#kunci).

| jenis    | siap | rusak | hilang                               |
| -------- | ---- | ----- | ------------------------------------ |
| `broken` | −    | +     | tetap                                |
| `lost`   | −    | tetap | +                                    |
| `found`  | +    | tetap | − sebanyak yang punya catatan hilang |

## Rusak dan hilang

- Admin memilih rak, lalu mengisi `sku` dan jumlahnya.
- Unit diambil dari slot baik `sku` itu di rak tersebut, mulai dari yang **tertua** (`created_at`, lalu `id`).
- Jumlahnya tidak boleh melebihi sisa di rak. Kalau satu `sku` saja kurang, seluruh pencatatan ditolak.
- Setiap slot asal yang diambil menghasilkan satu slot rusak atau slot hilang baru. Harga dan data asalnya disalin dari
  slot itu.
- **Rusak:** admin memilih rak barang rusaknya, tetap di rak yang sama atau langsung ke rak lain di gudang itu. Awalnya
  terisi rak yang sama. Catatan dan foto boleh kosong.
- **Hilang:** tanpa rak. Catatan boleh kosong.

Contoh: 2 Kaos hilang di A-01. Slot Oktober 50 @ Rp 12.000, slot November 30 @ Rp 13.000.

```mermaid
flowchart LR
  A["A-01: slot Oktober 50, slot November 30"] -->|"2 Kaos hilang, tertua dulu"| O["slot Oktober jadi 48"]
  O --> L["slot hilang: 2 @ Rp 12.000"]
```

## Ketemu

- Admin memilih rak **tempat barang ditemukan**, lalu mengisi `sku` dan jumlahnya.
- Unitnya dicocokkan dengan catatan hilang `sku` itu di gudang tersebut, mulai dari yang **tertua**. Jumlah di catatan
  hilang itu berkurang.
- Barangnya masuk sebagai **slot baru** di rak tempat ditemukan. Harga dan data asalnya disalin dari catatan hilang.
- `created_at` slot baru mengikuti slot baik sebelum barang itu hilang, supaya urutan FIFO-nya kembali seperti semula. Kalau
  hilangnya saat penerimaan, ikut `created_at` catatan hilang.
- Kalau catatan hilangnya tidak ada atau tidak cukup, sisanya menyalin harga dan data asal dari slot baik **terbaru** `sku`
  itu di gudang tersebut, dengan `created_at` saat dicatat.
- Kalau `sku` itu belum pernah punya slot baik di gudang tersebut, pencatatan ditolak. Tidak ada harga yang bisa dipakai.

Contoh: seminggu kemudian 1 Kaos ketemu di C-02.

```mermaid
flowchart LR
  F["1 Kaos ketemu di C-02"] --> Q{"ada catatan hilang?"}
  Q -->|"ada"| L["catatan hilang tertua: 2 jadi 1"]
  L --> S["C-02: slot baru 1 @ Rp 12.000"]
  Q -->|"tidak ada"| N["C-02: slot baru 1, harga slot terbaru"]
```

## Ditunda

- Opname.
- Tagihan ke gudang untuk barang rusak, hilang, dan ketemu.
- Barang rusak yang ikut hilang atau dibuang, dan barang yang salah dicatat rusak.
- Barang yang sudah diambil order tapi belum dipacking. Yang bisa dicatat hanya sisa `count` di slot.
