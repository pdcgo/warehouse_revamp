-- +goose Up
-- +goose StatementBegin
-- THE MCP IS A BUILT-IN APP (the-mcp-is-a-built-in-app). A second KIND of app beside Root's uploaded ones: the BUILT-IN
-- CONNECTOR — no file and no versions, made by this migration under a fixed key so every database (dev, e2e, the stable
-- build, a deployed one) has it from its first start with no step, and never deleted (the service refuses AppDelete,
-- AppVersionCreate and AppVersionDelete on it).
--
-- THE KIND is `download` (Root's uploaded app — every app before this migration, and every app AppCreate makes) or
-- `connector`. THE KEY is a connector's fixed name the screens find it by — `mcp` here — and '' for an uploaded app
-- (apps_key_kind holds both ways); unique where set (apps_key_key). A connector never has a version (apps_connector_bare):
-- a version write's recompute would break it, so even a direct insert of a version row cannot make one its newest.
--
-- WHO SEES IT: a team sees the apps ticked for its type that have a version — AND the connectors ticked for it, which have
-- none. The three team lists keep reading their own partial index, now with the connector inside it and first in its
-- order: each is rebuilt with the new predicate and a leading `kind = 'connector'` key (same names).
--
-- THE MCP APP: key `mcp`, *Agen AI (MCP)*, shown to Root · Selling · Warehouse, its Cara pakai in Indonesian — the
-- ChatGPT and Claude steps written from the providers' help pages as they read on 2026-12-11 (help.openai.com article
-- 12584461 *Connecting custom MCP servers in ChatGPT*, support.claude.com article 11175166 *Get started with custom
-- connectors using remote MCP*). created_by_id 0 = made by this migration, not by a person. The guide's carriage returns
-- are taken out, so a Windows checkout (CRLF on disk) stores the same text as any other. Root edits the name, the
-- description, the icon, the guide and the ticks as for any app. A database where an uploaded app already holds the name
-- stops here with a message: rename that app, then migrate again.
ALTER TABLE apps
    ADD COLUMN kind TEXT NOT NULL DEFAULT 'download',
    ADD COLUMN key  TEXT NOT NULL DEFAULT '';

ALTER TABLE apps
    ADD CONSTRAINT apps_kind_valid CHECK (kind IN ('download', 'connector')),
    ADD CONSTRAINT apps_key_valid CHECK (key ~ '^([a-z][a-z0-9_]{0,39})?$'),
    ADD CONSTRAINT apps_key_kind CHECK ((kind = 'connector') = (key <> '')),
    ADD CONSTRAINT apps_connector_bare CHECK (kind <> 'connector' OR (latest_version_id IS NULL AND version_count = 0));

CREATE UNIQUE INDEX apps_key_key ON apps (key) WHERE key <> '';

DROP INDEX apps_root_list;
DROP INDEX apps_selling_list;
DROP INDEX apps_warehouse_list;

CREATE INDEX apps_root_list ON apps ((kind = 'connector') DESC, latest_version_at DESC, id DESC)
    WHERE show_root AND (latest_version_id IS NOT NULL OR kind = 'connector');
CREATE INDEX apps_selling_list ON apps ((kind = 'connector') DESC, latest_version_at DESC, id DESC)
    WHERE show_selling AND (latest_version_id IS NOT NULL OR kind = 'connector');
CREATE INDEX apps_warehouse_list ON apps ((kind = 'connector') DESC, latest_version_at DESC, id DESC)
    WHERE show_warehouse AND (latest_version_id IS NOT NULL OR kind = 'connector');

DO $taken$
BEGIN
    IF EXISTS (SELECT 1 FROM apps WHERE lower(name) = lower('Agen AI (MCP)')) THEN
        RAISE EXCEPTION 'an app named "Agen AI (MCP)" already exists: rename it in Aplikasi, then migrate again — the built-in MCP app takes that name';
    END IF;
END
$taken$;

INSERT INTO apps (kind, key, name, description, show_root, show_selling, show_warehouse, usage, created_by_id)
VALUES ('connector', 'mcp', 'Agen AI (MCP)', 'Hubungkan ChatGPT atau Claude ke data tim — agen hanya membaca.',
        TRUE, TRUE, TRUE, replace($guide$Hubungkan **ChatGPT** atau **Claude** ke data tim Anda. Agen hanya **membaca**: ia tidak bisa mengubah, menambah, atau menghapus apa pun.

## Sebelum mulai

1. Salin **alamat MCP** di halaman ini dengan tombol **Salin**.
2. Pemilik dan admin tim selalu boleh menghubungkan agen. CS dan staf hanya bila pemilik tim sudah mengizinkannya di **Pengaturan › Agen AI**.

## ChatGPT

Ada di ChatGPT versi web, untuk paket Business dan Enterprise/Edu. Di ruang kerja Business, hanya admin atau owner yang bisa menambahkannya.

1. Buka **chatgpt.com**, lalu pilih **Plugins**.
2. Klik tombol **+**, lalu **Add custom MCP server**.
3. Isi nama, misalnya *Gudang*. Deskripsi boleh dikosongkan.
4. Di **Connection**, tempel alamat MCP.
5. Di bagian autentikasi, pilih **OAuth**.
6. Centang **I understand and want to continue**, lalu klik **Create as a plugin**.
7. Halaman masuk kami terbuka: masuk, pilih tim, dan beri nama koneksi ini, misalnya *ChatGPT laptop kantor*.
8. Di obrolan baru, ketik **@** lalu pilih plugin tadi.

## Claude

Bisa dipakai di Claude web, Claude Desktop, dan aplikasi ponsel. Paket Free hanya boleh punya satu konektor kustom.

1. Buka **Customize › Connectors**.
2. Klik **+ Add**, lalu **Add custom connector**.
3. Tempel alamat MCP, lalu klik **Continue**.
4. Periksa nama yang diisi Claude, ganti bila perlu.
5. Di **Sign-in method**, pilih **OAuth**. Bila ditanya cara Claude mengenalkan diri, pilih **Automatic registration (DCR)**.
6. Klik **Add**, lalu **Connect**: masuk di halaman kami, pilih tim, dan beri nama koneksi.
7. Di obrolan, klik **+**, buka **Connectors**, lalu nyalakan konektor ini.

Paket Team atau Enterprise: Owner organisasi menambahkannya dulu di **Organization settings › Connectors** (**Add**, lalu **Custom › Web**). Setelah itu setiap anggota cukup klik **Connect** di **Customize › Connectors**.

## Yang bisa dibaca agen

- **Metrik**: angka pesanan, settlement, dan supplier, seperti di layar **Analitik**.
- **Cari produk**: berdasarkan nama atau kode.
- **Cari pesanan**: berdasarkan nomor pesanan dari marketplace.
- **Posisi saldo**: utang dan piutang tim ke tim lain.
- **Daftar tim**: tim yang dibaca koneksi ini.

Agen membaca **satu tim**, yang dipilih saat masuk. Agen milik Root membaca semua tim.

## Data pembeli

Pesanan sampai ke agen **utuh**: nama, nomor telepon, dan alamat pembeli ikut terbaca, lalu terkirim ke penyedia agen (OpenAI atau Anthropic).

## Mengelola koneksi

- Setiap koneksi berlaku **90 hari**, setelah itu masuk lagi.
- Cabut koneksi Anda sendiri di **Agen saya** di halaman ini.
- Pemilik tim melihat dan bisa mencabut semua koneksi yang membaca timnya di **Pengaturan › Agen AI**.$guide$, chr(13), ''),
        0);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DELETE FROM apps WHERE kind = 'connector';

DROP INDEX apps_root_list;
DROP INDEX apps_selling_list;
DROP INDEX apps_warehouse_list;

CREATE INDEX apps_root_list ON apps (latest_version_at DESC, id DESC) WHERE show_root AND latest_version_id IS NOT NULL;
CREATE INDEX apps_selling_list ON apps (latest_version_at DESC, id DESC) WHERE show_selling AND latest_version_id IS NOT NULL;
CREATE INDEX apps_warehouse_list ON apps (latest_version_at DESC, id DESC) WHERE show_warehouse AND latest_version_id IS NOT NULL;

DROP INDEX apps_key_key;
ALTER TABLE apps
    DROP CONSTRAINT apps_connector_bare,
    DROP CONSTRAINT apps_key_kind,
    DROP CONSTRAINT apps_key_valid,
    DROP CONSTRAINT apps_kind_valid;
ALTER TABLE apps DROP COLUMN key, DROP COLUMN kind;
-- +goose StatementEnd
