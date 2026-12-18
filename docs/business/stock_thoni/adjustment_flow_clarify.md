# Clarity — `stock_thoni/adjustment_flow.md`

## Critique

### harga-dari-catatan-hilang

Dokumen menulis: *"Kalau `sku` itu belum pernah punya slot baik di gudang tersebut, pencatatan ditolak. Tidak ada harga yang
bisa dipakai."* Ada satu keadaan di mana slot baik tidak pernah ada, tetapi harganya ada: seluruh kiriman hilang saat
diterima. Catatan hilangnya menyimpan harga.

Contoh: restock 10 Kaos, saat ditempatkan kesepuluhnya hilang. Besoknya 10 Kaos itu ketemu di C-02.

| ketemu | menurut kalimat dokumen | yang dijalankan server sekarang |
| --- | --- | --- |
| 10 Kaos | ditolak | diterima, dengan harga dari catatan hilang |
| 11 Kaos | ditolak | ditolak: satu unit lebihnya tidak punya harga |

```mermaid
flowchart LR
  F["ketemu"] --> Q{"tertutup catatan hilang?"}
  Q -->|"semua"| A["diterima, harga dari catatan hilang"]
  Q -->|"ada sisa"| S{"pernah ada slot baik?"}
  S -->|"pernah"| B["sisanya memakai harga slot terbaru"]
  S -->|"belum"| X["seluruh pencatatan ditolak"]
```

**→ Recommend:** tetap seperti yang dijalankan server. Kalau ditolak, barangnya ada di rak tetapi tidak bisa dicatat.

## Question

1. Setuju [harga-dari-catatan-hilang](#harga-dari-catatan-hilang)? Kalau setuju, kalimat terakhir bagian *Ketemu* perlu
   berbunyi: *"Kalau masih ada sisa dan `sku` itu belum pernah punya slot baik di gudang tersebut, pencatatan ditolak."*
