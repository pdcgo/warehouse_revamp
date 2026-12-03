# Brand logos — where each came from

The marketplace and courier logos drawn by
[BrandLogo](../../components/badges/BrandLogo.tsx), before the name in a badge or a filter chip
([a-marketplace-and-a-courier-carry-their-logo](../../../../docs/technical/frontend/context_decision.md#a-marketplace-and-a-courier-carry-their-logo)).

Every logo is a trademark of its owner. It is used only to show which marketplace or courier a row
belongs to. It always sits beside the name and never replaces it.

PNGs were trimmed and scaled down: 64 px square, or 48 px tall for a wordmark. Every courier code the shipment
service seeds (its migrations `00001` and `00002`) has a file. The SVGs are copied
unchanged and checked for scripts and links.

## Marketplace

| File | Source | Licence |
| --- | --- | --- |
| `shopee.png` | shopee.co.id site icon | trademark of its owner |
| `tokopedia.png` | tokopedia.com site icon | trademark of its owner |
| `lazada.png` | lazada.co.id site icon | trademark of its owner |
| `tiktok.svg` | Wikimedia Commons, `File:Tiktok icon.svg` | CC0 |
| `blibli.png` | blibli.com site icon | trademark of its owner |
| `bukalapak.png` | bukalapak.com site icon (32 px, the largest offered) | trademark of its owner |

## Courier

| File | Shape | Source | Licence |
| --- | --- | --- | --- |
| `jne.png` | wordmark | Google Play, JNE's own app icon | trademark of its owner |
| `jnt.svg` | wordmark (owner's pick over the app icon) | Wikimedia Commons, `File:J&T Express logo.svg` | public domain |
| `sicepat.png` | square | App Store, SiCepat Ekspres app icon | trademark of its owner |
| `anteraja.png` | square | App Store, Anteraja app icon | trademark of its owner |
| `pos.svg` | square | Wikimedia Commons, `File:POSIND 2023.svg` | public domain |
| `tiki.png` | wordmark | Google Play, TIKI's own app icon | trademark of its owner |
| `ncs.png` | wordmark (owner's pick: the blue NCS, cropped to its letters) | ncskurir.com site logo | trademark of its owner |
| `ninja.png` | square | ninjaxpress.co site icon | trademark of its owner |
| `lion.png` | square | lionparcel.com site icon | trademark of its owner |
| `idexpress.png` | square | idexpress.com site icon | trademark of its owner |
| `sap.svg` | square | sapx.id site icon | trademark of its owner |
| `wahana.png` | square | wahana.com site icon (48 px, the largest offered) | trademark of its owner |
| `spx.png` | square | spx.co.id site icon | trademark of its owner |
| `grabexpress.png` | wordmark | App Store, Grab's own app icon (the green Grab letters) | trademark of its owner |
| `jntcargo.png` | wordmark (on its green, cropped to the letters) | Google Play, J&T CARGO Indonesia's own app icon | trademark of its owner |
| `lex.png` | wordmark | App Store, LEX's own app icon (Lazada Group) | trademark of its owner |
| `gosend.png` | square (Gojek's symbol) | App Store, Gojek's own app icon | trademark of its owner |

## Adding one

1. Put the file in the folder above: a square PNG of at least 32 px, or an SVG with no script.
2. Add a line to `MARKETPLACE_LOGOS` or `COURIER_LOGOS` in `BrandLogo.tsx`. A courier is keyed by
   its **code**, the key a shipment stores.
3. Add a row here, and add the brand to `BrandLogo.stories.tsx`.
