# Mekanisme Rak Gudang

Pada real world `rak` adalah tempat penyimpanan `sku`, di sistem kita rak kita simpan di table `racks`.

## Ketentuan rak:

- Rak hanya bisa di buat oleh admin gudang.
- Di satu gudang nama rak bersifat `unique`.
- Rak boleh memiliki gambar yang merepresentasikan rak itu sendiri.
- Gambar rak boleh di ganti.
- 1 rak boleh memuat banyak `sku`
- Rak tidak bisa dihapus

## RPC yang diperlukan:

- Untuk create rak
- Untuk cari rak, aksi bisa dilakukan oleh semua anggota gudang semua level. Tambahkan support paginasi.
  sorting yang diperlukan:
    - `(sku_count, id)`: count(unique(sku)), hitung termasuk yang rusak, abaikan yang 0
    - `(sku_sum, id)`: sku x quantity, hitung termasuk yang rusak, abaikan yang 0
    - `(created_at, id)`
    - `name`

    Filter yang diperlukan:
    - nama
    - hanya rak yang kosong

- Untuk update attribute rak seperti: `nama`, `gambar`. Aksi ini bisa dilakukan hanya oleh `admin` gudang.
- Untuk pindah rak, aturannya di [Pindah rak](#pindah-rak).

## Pindah rak

Memindahkan `sku` dari satu rak ke rak lain di gudang yang sama.

- Yang boleh memindah: **semua anggota gudang**.
- Staf memilih rak asal dan rak tujuan, lalu mengisi `sku` dan jumlahnya. Sekali pindah boleh banyak `sku`.
- Rak asal dan rak tujuan harus berbeda, dan keduanya milik gudang itu.
- Barang rusak juga bisa dipindah. Jumlah barang baik dan barang rusak diisi terpisah.
- Unit diambil dari slot `sku` itu di rak asal, mulai dari yang **tertua** (`created_at`, lalu `id`).
- Jumlah yang diminta tidak boleh melebihi sisa di rak asal. Kalau satu `sku` saja kurang, seluruh perpindahan ditolak.
- Setiap slot asal yang diambil menghasilkan **slot baru** di rak tujuan, tidak digabung dengan slot yang sudah ada.
- Slot baru menyalin semua data slot asal, termasuk harga, ongkir, dan `created_at`, kecuali rak dan jumlahnya. Jadi
  urutan FIFO dan harga pokok tidak berubah.
- Setiap perpindahan dicatat di [`SLOT_MOVES` dan `SLOT_MOVE_ITEMS`](./model.md#stok-di-rak).

Contoh: pindah 70 Kaos dari A-01 ke B-02.

```mermaid
flowchart LR
  A["A-01: Kaos slot #11 Okt 50, slot #12 Nov 50"] -->|"pindah 70 Kaos ke B-02, tertua dulu"| M["SLOT_MOVES: A-01 ke B-02"]
  M --> I1["baris 1: #11 ke #31, 50"]
  M --> I2["baris 2: #12 ke #32, 20"]
  I1 --> B["B-02: slot #31 Okt 50, slot #32 Nov 20"]
  I2 --> B
  A -.->|"sisa"| S["A-01: slot #11 0, slot #12 30"]
```

Ditunda: barang yang sudah diambil order tapi belum dipacking. Untuk sekarang yang bisa dipindah hanya sisa `count` di slot.
