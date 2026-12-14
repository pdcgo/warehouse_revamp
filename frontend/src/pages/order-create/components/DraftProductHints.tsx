import { Card, HStack, Icon, Table, Text } from "@chakra-ui/react";
import { ClipboardList } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { OrderDraftItem } from "../../../gen/warehouse/selling/v1/order_draft_pb";
import { formatRupiah } from "../../../lib/money";

// WHAT THE DRAFT SAYS MUST BE SENT — above the products, as a TABLE of three columns (owner: *"make it to table"*, then
// *"A, just product, count, and price"* — `the-draft-hint-is-a-table`, which reverses the text list of
// `the-draft-opens-in-the-order-form`):
//
//   ┌ 📋 Produk yang Harus Dikirim ───────────────── a faded sand card ┐
//   │ Dari shopee-ext — pilih produknya di bawah                        │
//   │ Produk                                     Jml          Harga    │
//   │ Beras Premium 5 kg                           2      Rp 75.000    │
//   │ Gula Pasir 1 kg                              1      Rp 18.000    │
//   └───────────────────────────────────────────────────────────────────┘
//   Produk ↓ — the products are picked here, reading the table above
//
// THREE COLUMNS, NOTHING ELSE — no subtotal, no total row, no SKU (owner). **Produk** is the marketplace's title
// verbatim, wrapping onto more lines, never cut; **Jml** the quantity; **Harga** the unit price as the marketplace shows
// it, in rupiah. The app's own table (`size="sm"`, bold headings, plain rows — a row's ground is transparent in
// theme.ts, so the sand shows through); on a phone it scrolls sideways in `Table.ScrollArea`, like the app's other tables.
//
// IN A CARD OF ITS OWN COLOUR (owner: *"kasih card dan warna yang beda sendiri … agak pudar saja"*, then *"jangan ungu"*)
// — a faded sand, `draftHint.*` in theme.ts: a slip of paper no role's colour, so it reads as the outside's words, not a
// warning and not ours.
//
// A HINT, NOT A ROW TO MAP. The marketplace's own words, verbatim — the evidence of what the buyer bought — read while
// our products are picked below. Nothing in it is copied into the order: a title names no product of ours, and a guess
// would be indistinguishable from a person's pick once it was in the form. No input, no picker, no badge in the table.
//
// What the app could not read is said so IN ITS CELL — a missing title, an unread quantity or price is a fact about the
// line, so the row stays and only that cell says it.
//
// `source` is the pushing app's name; "manual" is our own label for a draft saved from this form, and is said in words.
export function DraftProductHints({ items, source }: { items: OrderDraftItem[]; source: string }) {
  const { t } = useTranslation();

  return (
    <Card.Root variant="outline" bg="draftHint.bg" borderColor="draftHint.border" data-testid="draft-product-hints">
      <Card.Header pb="0">
        <HStack gap="2" color="draftHint.fg">
          <Icon as={ClipboardList} boxSize="4" />
          <Card.Title color="draftHint.fg">{t("orderForm.draftHints.title")}</Card.Title>
        </HStack>
        {source && (
          <Card.Description data-testid="draft-product-hints-source">
            {source === "manual" ? t("orderForm.draftHints.fromManual") : t("orderForm.draftHints.from", { source })}
          </Card.Description>
        )}
      </Card.Header>
      <Card.Body pt="3">
        <Table.ScrollArea>
          <Table.Root size="sm" data-testid="draft-product-hints-table">
            <Table.Header>
              <Table.Row>
                {/* A floor under the title's column: on a narrow phone the table scrolls rather than crushing it. */}
                <Table.ColumnHeader minW="40">{t("orderForm.draftHints.product")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("orderForm.draftHints.qty")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("orderForm.draftHints.price")}</Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {items.map((item, i) => (
                <Table.Row key={item.id > 0n ? item.id.toString() : `line-${i}`} data-testid={`draft-product-hint-${i}`}>
                  <Table.Cell whiteSpace="normal" overflowWrap="anywhere" data-testid={`draft-hint-name-${i}`}>
                    {item.externalName || (
                      <Text as="span" color="fg.muted">
                        {t("productListExternal.noName")}
                      </Text>
                    )}
                  </Table.Cell>
                  <Table.Cell textAlign="end" whiteSpace="nowrap" data-testid={`draft-hint-qty-${i}`}>
                    {item.quantity > 0 ? (
                      item.quantity
                    ) : (
                      <Text as="span" color="fg.warning">
                        {t("orderForm.draftHints.unread")}
                      </Text>
                    )}
                  </Table.Cell>
                  <Table.Cell textAlign="end" whiteSpace="nowrap" data-testid={`draft-hint-price-${i}`}>
                    {item.unitPrice > 0 ? (
                      formatRupiah(item.unitPrice)
                    ) : (
                      <Text as="span" color="fg.muted">
                        {t("orderForm.draftHints.unread")}
                      </Text>
                    )}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        </Table.ScrollArea>
      </Card.Body>
    </Card.Root>
  );
}
