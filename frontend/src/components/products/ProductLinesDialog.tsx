import { useState } from "react";
import type { MouseEvent, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, CloseButton, Dialog, Flex, Icon, Portal, Span, Stack, Table, Text, useBreakpointValue } from "@chakra-ui/react";
import { Boxes, Package } from "lucide-react";
import { useProductsByIds } from "../../features/products/queries";
import { formatRupiahNumber } from "../../lib/money";
import { SearchMark } from "../chrome/SearchMark";
import { ImagePreview, type PreviewTarget } from "../feedback/ImagePreview";
import { ProductListItem } from "./ProductListItem";

// One priced line of goods — the shape every document in this system has a list of: a restock's
// items, an order's lines, a return's contents, a batch receipt's rows.
//
// Deliberately NOT a proto message. Each of those is a different generated type with a different
// field set, and typing this dialog to one of them would mean the next caller either converts to a
// foreign message or forks the component. A caller maps its own rows to this once, at the call site.
export interface ProductLine {
  /** Stable key for the row — an id, a SKU, anything unique within the list. */
  id: string;
  /** The product itself — needed only for its picture (`picturesFor`). */
  productId?: bigint;
  productCode: string;
  name: string;
  quantity: bigint;
  /**
   * Rupiah as stored (a `double`), THE LINE TOTAL (not the per-piece price — see #140: people buy in totals). The
   * unit price shown beside it is DERIVED from this and the quantity, and is openly a rounding.
   * Omit on every line, or pass `showPrices={false}`, for an unpriced list.
   */
  totalPrice?: number;
}

// ProductLinesDialog shows a document's full list of goods WITHOUT LEAVING THE LIST (owner).
//
// The problem it solves is specific: a table row can name one product out of eight, and "+7 more" is
// dead text — the reader still has to open a page to answer "is the blue one on this delivery?".
// This answers it in place.
//
// It lists EVERY line, including the one the row already names. A list that started at the second
// product would read as if the first had been left out.
//
// A DIALOG, NOT A POPOVER (owner, on the restock list, the-product-lines-open-in-a-dialog). It was a popover hanging
// off the "+N more" text — a table to read down, perched on a row, cut to whatever room the screen had beside it. A
// dialog gives the list the middle of the screen; on a phone each line is a block (a-phone-reads-each-line-as-a-block),
// never five columns in a scroll box.
export const description =
  "A “+N more” trigger that opens a Dialog listing a document's full product lines — SKU, name, qty, and optionally unit price / line total with a goods total; on a phone each line is a block. Given `picturesFor` (the team reading them) each line is the product as it is drawn everywhere — its picture, opening big, its name and a SKU to copy. Used by the restock and transfer lists to show a whole delivery without leaving the table; map any row type to ProductLine[] at the call site. Given `identity` — the record's identity card — it heads the dialog, so the list says whose it is. Its clicks never reach the row it sits on.";

// A row is usually clickable, and a portalled dialog's clicks still bubble through React to it — so every click here
// stops: opening the summary, reading it, closing it, must not also navigate away from the list it summarises.
const stop = (e: MouseEvent) => e.stopPropagation();

export function ProductLinesDialog({
  lines: given,
  placeholder,
  open,
  onOpenChange,
  trigger,
  label = "",
  found,
  title,
  showPrices = true,
  picturesFor,
  identity,
  testId = "product-lines",
}: {
  /** Undefined while the caller still reads them — a list whose rows carry no lines reads them as the dialog opens. */
  lines: ProductLine[] | undefined;
  /** What stands in the dialog while `lines` is undefined: a skeleton, or why they could not be read. */
  placeholder?: ReactNode;
  /** Opened and closed by the caller, to know when to read the lines. Omitted, the dialog keeps it itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The button that opens it, where it is the row's own figure — *3 pcs*. Omitted, `label` is the quiet "+N more". */
  trigger?: ReactElement;
  /** The trigger's text — usually "SKU +N more". Already localised; this does not translate it. */
  label?: string;
  /**
   * The product a list's search found this row by, as `label` names it — drawn with the matched piece marked, and cut when
   * long; the count after it never is.
   */
  found?: { text: string; term: string };
  /**
   * The dialog's title, naming whose products these are — *Produk Restok #501* (owner, 2026-12-21: the product dialog
   * says which record). Already localised. Omitted, it is *Produk* alone.
   */
  title?: string;
  /**
   * Whether the list prices the lines. Turn it OFF for an audience with no business seeing what
   * the goods cost — a warehouse's inbound queue is a counting job, not an invoice.
   */
  showPrices?: boolean;
  /**
   * The team reading the products — given, each line is drawn as a product is everywhere (ProductListItem): its picture,
   * opening big, its name and its SKU under it, copyable. Omitted, the SKU and the name are plain columns.
   */
  picturesFor?: bigint;
  /** Whose lines these are — the record's identity card, drawn over the list. */
  identity?: ReactNode;
  testId?: string;
}) {
  const { t } = useTranslation();
  const phone = useBreakpointValue({ base: true, md: false }) ?? false;
  const lines = given ?? [];

  const priced = showPrices && lines.some((l) => l.totalPrice !== undefined);
  const goodsTotal = lines.reduce((sum, l) => sum + (l.totalPrice ?? 0), 0);

  // What one piece cost, derived and openly a rounding: 10.000 over 3 pieces shows 3.333 while the
  // line still totals 10.000. The two columns can look a rupiah apart, and that is the honest
  // picture — the invoice said 10.000, and no per-piece figure divides it exactly.
  function unitPrice(line: ProductLine): number {
    if (line.totalPrice === undefined || line.quantity <= 0n) return 0;

    return line.totalPrice / Number(line.quantity);
  }

  // The GOODS total, and only the goods: freight is charged on the document, not on a line, so adding it to a column
  // of line totals would produce a sum that matches nothing on the invoice. The full bill belongs on the detail page.
  const total = priced && (
    // No rule of its own: the last line's already sits right above it, and a second made a double line (owner).
    <Flex justify="space-between" gap="3" fontWeight="bold" pt="1">
      <Text>{t("productLines.total")}</Text>
      <Text whiteSpace="nowrap" data-testid={`${testId}-total`}>
        {formatRupiahNumber(goodsTotal)}
      </Text>
    </Flex>
  );

  // AT THE TEXT'S LEFT EDGE (owner) — in a column a button stretches to the cell's width and centres its label, which then
  // floated under the line above it.
  const more = (
    <Button
      variant="plain"
      size="xs"
      h="auto"
      px="0"
      alignSelf="flex-start"
      justifyContent="flex-start"
      fontWeight="normal"
      color="fg.muted"
      textDecoration="underline"
      textDecorationStyle="dotted"
      data-testid={`${testId}-more`}
      onClick={stop}
    >
      {found ? (
        <>
          <Span truncate maxW="14rem">
            <SearchMark text={found.text} term={found.term} />
          </Span>
          {label.replace(found.text, "").trim()}
        </>
      ) : (
        label
      )}
    </Button>
  );

  return (
    <Dialog.Root
      size="lg"
      lazyMount
      unmountOnExit
      scrollBehavior="inside"
      open={open}
      onOpenChange={onOpenChange && ((next) => onOpenChange(next.open))}
    >
      <Dialog.Trigger asChild>{trigger ?? more}</Dialog.Trigger>

      <Portal>
        <Dialog.Backdrop onClick={stop} />
        <Dialog.Positioner onClick={stop}>
          <Dialog.Content data-testid={`${testId}-dialog`}>
            <Dialog.Header>
              <Dialog.Title data-testid={`${testId}-title`}>{title ?? t("productLines.title")}</Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>

            <Dialog.Body pb="6">
              {identity && <Box mb="4">{identity}</Box>}
              {given === undefined && placeholder}
              {/* HOW MUCH IT IS, AS TWO BADGES (owner, 2026-12-21) — how many products and how many pieces, each its icon and
                  its own quiet colour; never the main tone. */}
              {given && (
                <Flex gap="2" wrap="wrap" mb="4" data-testid={`${testId}-size`}>
                  <Badge colorPalette="purple" variant="subtle" size="md" data-testid={`${testId}-size-products`}>
                    <Icon as={Package} boxSize="3.5" />
                    {t("productLines.products", { count: lines.length })}
                  </Badge>
                  <Badge colorPalette="cyan" variant="subtle" size="md" data-testid={`${testId}-size-units`}>
                    <Icon as={Boxes} boxSize="3.5" />
                    {t("productLines.units", { units: lines.reduce((sum, l) => sum + l.quantity, 0n).toString() })}
                  </Badge>
                </Flex>
              )}
              {given === undefined ? null : picturesFor !== undefined ? (
                <PicturedLines lines={lines} teamId={picturesFor} priced={priced} unitPrice={unitPrice} total={total} phone={phone} testId={testId} />
              ) : phone ? (
                // A PHONE READS EACH LINE AS A BLOCK — the name at full width, then the SKU and the arithmetic.
                <Stack gap="3" data-testid={testId}>
                  {lines.map((line) => (
                    <Stack key={line.id} gap="0.5" pb="3" borderBottomWidth="1px" borderColor="border">
                      <Text fontWeight="bold">{line.name}</Text>
                      <Flex justify="space-between" gap="3" fontSize="sm">
                        <Text color="fg.muted" minW="0" truncate>
                          {line.productCode} · {line.quantity.toString()}
                          {priced && ` × ${formatRupiahNumber(unitPrice(line))}`}
                        </Text>
                        {priced && <Text whiteSpace="nowrap">{formatRupiahNumber(line.totalPrice ?? 0)}</Text>}
                      </Flex>
                    </Stack>
                  ))}
                  {total}
                </Stack>
              ) : (
                <Stack gap="card" minW="0">
                  <Box overflowX="auto" maxW="full">
                    <Table.Root size="sm" data-testid={testId}>
                      <Table.Header>
                        <Table.Row>
                          <Table.ColumnHeader whiteSpace="nowrap">{t("productLines.sku")}</Table.ColumnHeader>
                          <Table.ColumnHeader>{t("productLines.name")}</Table.ColumnHeader>
                          <Table.ColumnHeader textAlign="end" whiteSpace="nowrap">
                            {t("productLines.qty")}
                          </Table.ColumnHeader>
                          {priced && (
                            <Table.ColumnHeader textAlign="end" whiteSpace="nowrap">
                              {t("productLines.unitPrice")}
                            </Table.ColumnHeader>
                          )}
                          {priced && (
                            <Table.ColumnHeader textAlign="end" whiteSpace="nowrap">
                              {t("productLines.lineTotal")}
                            </Table.ColumnHeader>
                          )}
                        </Table.Row>
                      </Table.Header>

                      <Table.Body>
                        {lines.map((line) => (
                          <Table.Row key={line.id}>
                            <Table.Cell whiteSpace="nowrap">{line.productCode}</Table.Cell>
                            {/* The one column allowed to be long, so it is the one that wraps. */}
                            <Table.Cell minW="40">{line.name}</Table.Cell>
                            <Table.Cell textAlign="end">{line.quantity.toString()}</Table.Cell>
                            {priced && (
                              <Table.Cell textAlign="end" whiteSpace="nowrap">
                                {formatRupiahNumber(unitPrice(line))}
                              </Table.Cell>
                            )}
                            {priced && (
                              <Table.Cell textAlign="end" whiteSpace="nowrap">
                                {formatRupiahNumber(line.totalPrice ?? 0)}
                              </Table.Cell>
                            )}
                          </Table.Row>
                        ))}
                      </Table.Body>
                    </Table.Root>
                  </Box>
                  {total}
                </Stack>
              )}
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

// THE LINES WITH THEIR PICTURES, as a restock's own page lists them — mounted with the dialog, so the covers are read only
// once it opens.
function PicturedLines({
  lines,
  teamId,
  priced,
  unitPrice,
  total,
  phone,
  testId,
}: {
  lines: ProductLine[];
  teamId: bigint;
  priced: boolean;
  unitPrice: (line: ProductLine) => number;
  total: ReactNode;
  phone: boolean;
  testId: string;
}) {
  const { t } = useTranslation();
  const covers = useProductsByIds({ teamId, productIds: lines.map((line) => line.productId ?? 0n) });
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  const productOf = (line: ProductLine, action?: ReactNode) => {
    const cover = covers.data?.get((line.productId ?? 0n).toString());
    const src = cover?.defaultImageUrl || cover?.defaultImageThumbnailUrl || "";

    return (
      <ProductListItem
        product={{
          id: line.productId,
          productCode: line.productCode,
          name: line.name,
          defaultImageUrl: cover?.defaultImageUrl,
          defaultImageThumbnailUrl: cover?.defaultImageThumbnailUrl,
        }}
        productCodeCopyable
        onImageClick={src ? () => setPreview({ src, title: line.name, caption: line.productCode }) : undefined}
        action={action}
      />
    );
  };

  return (
    <Stack gap="card" minW="0">
      {phone ? (
        <Stack gap="3" data-testid={testId}>
          {lines.map((line) => (
            <Box key={line.id}>
              {productOf(
                line,
                <Text fontWeight="bold" whiteSpace="nowrap">
                  {line.quantity.toString()}
                  {priced && ` × ${formatRupiahNumber(unitPrice(line))}`}
                </Text>,
              )}
            </Box>
          ))}
        </Stack>
      ) : (
        <Box overflowX="auto" maxW="full">
          <Table.Root size="sm" data-testid={testId}>
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t("productLines.name")}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t("productLines.qty")}</Table.ColumnHeader>
                {priced && <Table.ColumnHeader textAlign="end">{t("productLines.unitPrice")}</Table.ColumnHeader>}
                {priced && <Table.ColumnHeader textAlign="end">{t("productLines.lineTotal")}</Table.ColumnHeader>}
              </Table.Row>
            </Table.Header>
            {/* The last row draws no line under it, as on the restock's page. */}
            <Table.Body css={{ "& > tr:last-of-type > td": { borderBottomWidth: "0" } }}>
              {lines.map((line) => (
                <Table.Row key={line.id}>
                  <Table.Cell>{productOf(line)}</Table.Cell>
                  <Table.Cell textAlign="end">{line.quantity.toString()}</Table.Cell>
                  {priced && <Table.Cell textAlign="end">{formatRupiahNumber(unitPrice(line))}</Table.Cell>}
                  {priced && <Table.Cell textAlign="end">{formatRupiahNumber(line.totalPrice ?? 0)}</Table.Cell>}
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        </Box>
      )}
      {total}
      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </Stack>
  );
}
