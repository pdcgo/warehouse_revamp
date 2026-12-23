import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  Box,
  Button,
  Card,
  Field,
  Flex,
  Grid,
  Heading,
  Icon,
  IconButton,
  Separator,
  Spacer,
  Stack,
  Text,
  Textarea,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowLeft, ArrowRight, Package, PackagePlus, Plus, Trash2, Warehouse } from "lucide-react";

import { rpcError } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { GoodsSummary } from "../../features/inventory/GoodsSummary";
import { useStockAvailability } from "../../features/inventory/queries";
import { useCreateWarehouseTransfer } from "../../features/warehouseTransfer/queries";
import { TRANSFER_PATH } from "../../features/warehouseTransfer/summary";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { OwnStockedProductPicker } from "../../components/products/OwnStockedProductPicker";
import { ProductListItem } from "../../components/products/ProductListItem";
import type { PickedProduct } from "../../components/products/ProductSelect";
import { QuantityInput } from "../../components/inputs/QuantityInput";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
import { PhoneFoot } from "../../components/chrome/PhoneFoot";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ReadyLine } from "../../components/feedback/ReadyLine";
import { toaster } from "../../components/feedback/Toaster";
import { useIsMobile } from "../../layouts/shell";

interface LineDraft {
  productId: bigint;
  productCode: string;
  name: string;
  count: string;
  /** The cover, as the picker showed it — how the product looks, never saved. */
  imageUrl?: string;
  thumbnailUrl?: string;
}

const countOf = (raw: string) => (/^\d+$/.test(raw) ? BigInt(raw) : 0n);

// The note's limit — the contract's `max_len` — shown as a count under it (a-limited-field-shows-its-count).
const MAX_NOTE = 1000;

function CardTitle({ title, hint, aside }: { title: string; hint?: string; aside?: ReactNode }) {
  return (
    <Flex align="center" gap="card" wrap="wrap">
      <Stack gap="0.5" minW="0" flex="1">
        <Heading size="sm">{title}</Heading>
        {hint && (
          <Text fontSize="xs" color="fg.muted">
            {hint}
          </Text>
        )}
      </Stack>
      {aside}
    </Flex>
  );
}

// WarehouseTransferFormPage — the selling team opens a transfer to rebalance its stock
// (the-team-opens-the-sender-ships-the-receiver-accepts).
//
// The form asks only what the TEAM decides: from where, to where, which of its products and how many — and, if it knows
// it yet, the shipping it pays. Everything else is somebody else's or the system's:
//   - the pick list and the value — the system, from A's racks and batches, at create
//     (a-transfer-takes-from-the-sender-at-create, the-system-fills-a-transfers-prices), so there is no price here;
//   - the courier and the tracking number — Warehouse A, when it ships (the-sender-enters-the-courier-at-ship);
//   - the shipping cost — the team's, but usually known only after A has packed, so it is OPTIONAL here and editable
//     until accepted (the-shipping-expense-reaches-the-account-by-event).
//
// The lines are never edited after create (a-transfers-lines-are-never-edited) — a wrong transfer is cancelled and
// made again — so this is a create-only form.
//
// IN THE RESTOCK FORM'S SHAPE (the-restock-form-follows-the-screen-rules, as Kirim Ulang's):
//
//   2xl   [ Rute · Produk 2fr ] [ Ongkir 1fr ] [ Ringkasan · Catatan · Siap · Buat 22rem, sticky ]
//   lg    [ Rute · Produk · Ongkir          ] [ Ringkasan · Catatan · Siap · Buat 22rem, sticky ]
//   below Rute · Produk · Ongkir · Ringkasan · Catatan · Siap · Buat — one column
//   phone Rute · Produk · Ongkir · Ringkasan · Catatan, and Buat Transfer at the screen's foot
//
// THE ROUTE LEADS THE PRODUCTS, as the restock's supplier does: the products are what A holds, so A is chosen first —
// and on a phone it is its own card over them. A JS breakpoint, so no card exists twice.
export function WarehouseTransferFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { current } = useTeam();
  const create = useCreateWarehouseTransfer();
  const phone = useIsMobile();
  // How many columns the width holds — read on the first render (`ssr: false`), so a wide screen never paints one column
  // first and then jumps.
  const columns = useBreakpointValue({ base: "one", lg: "two", "2xl": "three" }, { ssr: false }) ?? "one";

  const [fromId, setFromId] = useState(0n);
  const [toId, setToId] = useState(0n);
  const [lines, setLines] = useState<LineDraft[]>([]);
  const [note, setNote] = useState("");
  const [cost, setCost] = useState("");
  const [accountId, setAccountId] = useState(0n);

  const teamId = current?.teamId;
  const costValue = cost === "" ? 0 : Number(cost);

  // What A holds of each picked product — a count above it would fail the create (a-shelf-never-goes-below-zero).
  const availability = useStockAvailability({
    teamId,
    warehouseId: fromId,
    productIds: lines.map((l) => l.productId),
  });
  const availableOf = (id: bigint) => availability.data?.get(id.toString());

  const back = () => navigate(TRANSFER_PATH);

  // Stock is held per building: a different A makes every line a different question, so the lines start over.
  function changeFrom(id: bigint) {
    setFromId(id);
    setLines([]);
    if (id === toId) setToId(0n);
  }

  // The picker owns WHICH products; this keeps the counts already typed for the ones still picked.
  function pick(products: PickedProduct[]) {
    setLines((before) =>
      products.map((p) => {
        const kept = before.find((l) => l.productId === p.id);

        return (
          kept ?? {
            productId: p.id,
            productCode: p.productCode,
            name: p.name,
            count: "1",
            imageUrl: p.defaultImageUrl,
            thumbnailUrl: p.defaultImageThumbnailUrl,
          }
        );
      }),
    );
  }

  const setCount = (productId: bigint, count: string) =>
    setLines((before) => before.map((l) => (l.productId === productId ? { ...l, count } : l)));

  const remove = (productId: bigint) => setLines((before) => before.filter((l) => l.productId !== productId));

  const overStock = lines.some((l) => {
    const available = availableOf(l.productId);

    return available !== undefined && countOf(l.count) > available;
  });

  // What still stands between the form and a transfer — the first of it over the button, the rest on a click
  // (a-save-button-says-what-it-waits-for).
  const missing: { id: string; label: string }[] = [];
  const need = (id: string) => missing.push({ id, label: t(`warehouseTransfer.form.missing.${id}`) });
  if (fromId === 0n) need("from");
  if (toId === 0n) need("to");
  if (lines.length === 0) need("lines");
  if (lines.some((l) => countOf(l.count) === 0n)) need("count");
  if (overStock) need("stock");
  if (costValue > 0 && accountId === 0n) need("account");

  async function submit() {
    if (teamId === undefined) return;

    try {
      const res = await create.mutateAsync({
        teamId,
        fromWarehouseId: fromId,
        toWarehouseId: toId,
        lines: lines.map((l) => ({ productId: l.productId, count: countOf(l.count) })),
        note: note.trim(),
        shipmentCost: costValue,
        financeAccountId: costValue > 0 ? accountId : 0n,
      });
      toaster.create({ type: "success", title: t("warehouseTransfer.toast.created") });
      navigate(`${TRANSFER_PATH}/${res.transfer?.id ?? ""}`);
    } catch (err) {
      toaster.create({ type: "error", title: t("warehouseTransfer.toast.createFailed"), description: rpcError(err) });
    }
  }

  if (teamId === undefined) {
    return <Text color="fg.muted">{t("warehouseTransfer.selectTeam")}</Text>;
  }

  // ── THE ROUTE — A, then B. B never equals A (a-transfer-never-goes-to-its-own-warehouse), so A is left out of B's
  // list. Side by side with an arrow between them where there is room; one under the other on a phone. ──────────────
  const routeSection = (
    <Stack gap="card" data-testid="transfer-form-route">
      <CardTitle title={t("warehouseTransfer.form.route")} hint={t("warehouseTransfer.form.routeHint")} />
      <Flex gap="card" align={phone ? "stretch" : "start"} direction={phone ? "column" : "row"}>
        <Field.Root required flex="1">
          <Field.Label>
            {t("warehouseTransfer.form.from")}
            <Field.RequiredIndicator />
          </Field.Label>
          <Box w="full" data-testid="transfer-form-from">
            {/* Warehouses only, so the pick is the name alone (a-one-type-picker-shows-the-name-alone). */}
            <TeamSelect
              value={fromId > 0n ? fromId : undefined}
              teamType={TeamType.WAREHOUSE}
              showType={false}
              icon={Warehouse}
              placeholder={t("warehouseTransfer.form.fromPlaceholder")}
              onChange={changeFrom}
              // On a phone a drawer from the bottom, as every form picker (a-phones-pickers-are-drawers).
              sheetTitle={t("warehouseTransfer.form.from")}
            />
          </Box>
          <Field.HelperText>{t("warehouseTransfer.form.fromHint")}</Field.HelperText>
        </Field.Root>
        {!phone && <Icon as={ArrowRight} boxSize="5" color="fg.muted" mt="8" flexShrink={0} />}
        <Field.Root required flex="1">
          <Field.Label>
            {t("warehouseTransfer.form.to")}
            <Field.RequiredIndicator />
          </Field.Label>
          <Box w="full" data-testid="transfer-form-to">
            <TeamSelect
              value={toId > 0n ? toId : undefined}
              teamType={TeamType.WAREHOUSE}
              showType={false}
              icon={Warehouse}
              excludeTeamIds={fromId > 0n ? [fromId] : []}
              placeholder={t("warehouseTransfer.form.toPlaceholder")}
              onChange={setToId}
              sheetTitle={t("warehouseTransfer.form.to")}
            />
          </Box>
          <Field.HelperText>{t("warehouseTransfer.form.toHint")}</Field.HelperText>
        </Field.Root>
      </Flex>
    </Stack>
  );

  // The picker, with its trigger — the Produk title's action, and the empty hint's. Closed until A is chosen.
  const picker = (testId: string, full = false) => (
    <OwnStockedProductPicker
      teamId={teamId}
      warehouseId={fromId}
      value={lines.map((l) => l.productId)}
      onChange={pick}
      disabled={fromId === 0n}
      trigger={
        <Button type="button" variant="outline" w={full ? "full" : undefined} disabled={fromId === 0n} data-testid={testId}>
          <Icon as={PackagePlus} boxSize="4" />
          {t("warehouseTransfer.form.pickProducts")}
        </Button>
      }
    />
  );

  // THE LINES ON GREY, EDGE TO EDGE, as the restock form's — the rule runs the card's full width, the lines sit on a grey
  // ground down to the card's foot, and the line under the pointer is a shade darker.
  const bleed = "calc(var(--card-padding) * -1)";
  const productsCard = (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          {!phone && routeSection}
          {!phone && <Separator mx={bleed} />}

          {/* ON A PHONE THE TITLE AND ITS HINT TAKE THE WIDTH, PILIH PRODUK UNDER THEM — as Kirim Ulang's. */}
          <Flex gap="card" direction={phone ? "column" : "row"} align={phone ? "stretch" : "center"}>
            <Stack gap="0.5" minW="0" flex="1">
              <Heading size="sm">{t("warehouseTransfer.form.products")}</Heading>
              <Text fontSize="xs" color="fg.muted">
                {t("warehouseTransfer.form.productsHint")}
              </Text>
            </Stack>
            {!phone && <Spacer />}
            {lines.length > 0 && picker("transfer-form-pick", phone)}
          </Flex>

          {/* No lines: the hint, and the picker as its action (an-empty-list-shows-a-hint) — closed, and saying why,
              until A is chosen. */}
          {lines.length === 0 && (
            <EmptyHint
              icon={Package}
              title={t("warehouseTransfer.form.noLines")}
              description={fromId === 0n ? t("warehouseTransfer.form.pickFromFirst") : t("warehouseTransfer.form.noLinesHint")}
              action={picker("transfer-form-pick")}
              testId={fromId === 0n ? "transfer-form-pick-from-first" : "transfer-form-no-lines"}
            />
          )}

          {/* THE LINES ARE ROWS OF THIS CARD, a rule between them — never a card inside a card. */}
          {lines.length > 0 && (
            <Stack
              gap="0"
              mx={bleed}
              mb={bleed}
              bg="bg.subtle"
              borderTopWidth="1px"
              borderBottomRadius="l3"
              separator={<Separator />}
              css={{ "& :is(input, textarea)": { bg: "bg" } }}
              data-testid="transfer-form-lines"
            >
              {lines.map((line) => {
                const available = availableOf(line.productId);
                const over = available !== undefined && countOf(line.count) > available;
                const removeButton = (
                  <IconButton
                    type="button"
                    size="xs"
                    variant="ghost"
                    colorPalette="error"
                    aria-label={t("warehouseTransfer.form.removeLine")}
                    data-testid={`transfer-form-remove-${line.productId}`}
                    onClick={() => remove(line.productId)}
                  >
                    <Icon as={Trash2} boxSize="4" />
                  </IconButton>
                );
                // THE COUNT AS THE RESTOCK FORM DRAWS IT (a-count-at-the-door-is-a-box-across-the-form) — one box, − and +
                // at its two ends, and under it what A holds, in danger past it.
                const countField = (
                  <Field.Root w={phone ? "full" : "40"} required invalid={over}>
                    <Field.Label>
                      {t("warehouseTransfer.form.count")}
                      <Field.RequiredIndicator />
                    </Field.Label>
                    <QuantityInput
                      fill
                      size="sm"
                      min={1}
                      max={available !== undefined ? Number(available) : undefined}
                      value={line.count}
                      onChange={(v) => setCount(line.productId, v)}
                      aria-label={t("warehouseTransfer.form.count")}
                      testId={`transfer-form-count-${line.productId}`}
                    />
                    <Field.HelperText
                      color={over ? "error.fg" : undefined}
                      data-testid={`transfer-form-available-${line.productId}`}
                    >
                      {available === undefined
                        ? t("warehouseTransfer.form.availableUnknown")
                        : t("warehouseTransfer.form.available", { count: available.toString() })}
                    </Field.HelperText>
                  </Field.Root>
                );

                return (
                  <Box
                    key={line.productId.toString()}
                    px="var(--card-padding)"
                    py="card"
                    transitionProperty="background-color"
                    transitionDuration="hover"
                    _hover={{ bg: "bg.muted" }}
                    _last={{ borderBottomRadius: "l3" }}
                    data-testid={`transfer-form-line-${line.productId}`}
                  >
                    {/* The product with its count and bin at its end; ON A PHONE the bin at its end and the count under
                        it, across the row (a-phone-reads-each-line-as-a-block). */}
                    <Stack gap="card">
                      <ProductListItem
                        product={{
                          id: line.productId,
                          productCode: line.productCode,
                          name: line.name,
                          defaultImageUrl: line.imageUrl,
                          defaultImageThumbnailUrl: line.thumbnailUrl,
                        }}
                        productCodeCopyable
                        action={
                          phone ? (
                            removeButton
                          ) : (
                            <Flex gap="card" align="start" justify="end">
                              {countField}
                              <Box pt="6">{removeButton}</Box>
                            </Flex>
                          )
                        }
                      />
                      {phone && countField}
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // ON A PHONE THE ROUTE IS ITS OWN CARD, as the restock form's supplier — over the products, which keep theirs.
  const routeCard = (
    <Card.Root data-testid="transfer-form-route-card">
      <Card.Body>{routeSection}</Card.Body>
    </Card.Root>
  );

  // THE SHIPPING THE TEAM PAYS — optional now (the courier prices by the packed weight), editable until accepted. One field
  // per row, as the restock form's payment card.
  const costCard = (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          <CardTitle title={t("warehouseTransfer.form.shipping")} hint={t("warehouseTransfer.form.shippingHint")} />
          <Field.Root>
            <Field.Label>{t("warehouseTransfer.form.cost")}</Field.Label>
            {/* A money field shows 0 (every-form-field-shows-an-example). */}
            <CurrencyInput value={cost} onChange={setCost} data-testid="transfer-form-cost" />
            <Field.HelperText>{t("warehouseTransfer.cost.shippingCostHint")}</Field.HelperText>
          </Field.Root>
          <Field.Root required={costValue > 0} disabled={costValue === 0}>
            <Field.Label>
              {t("warehouseTransfer.cost.account")}
              <Field.RequiredIndicator />
            </Field.Label>
            <Box w="full">
              <FinancialAccountSelect
                teamId={teamId}
                value={accountId > 0n ? accountId : undefined}
                onChange={setAccountId}
                disabled={costValue === 0}
                sheetTitle={t("warehouseTransfer.cost.account")}
                testId="transfer-form-account"
              />
            </Box>
            <Field.HelperText>{t("warehouseTransfer.form.accountHint")}</Field.HelperText>
          </Field.Root>
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // THE NOTE OVER BUAT TRANSFER, as the restock form's (the-note-sits-over-buat-restok) — room to write, growing with
  // what is written to a cap, its count under it.
  const noteCard = (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          <CardTitle title={t("warehouseTransfer.form.noteTitle")} />
          <Field.Root>
            <Textarea
              rows={6}
              autoresize
              maxH="24rem"
              maxLength={MAX_NOTE}
              value={note}
              // An example (every-form-field-shows-an-example); what the note is for says the hint under it.
              placeholder={t("warehouseTransfer.form.notePlaceholder")}
              aria-label={t("warehouseTransfer.form.noteTitle")}
              data-testid="transfer-form-note"
              onChange={(e) => setNote(e.target.value)}
            />
            <Flex w="full" gap="card" justify="space-between" align="start">
              <Field.HelperText>{t("warehouseTransfer.form.noteHint")}</Field.HelperText>
              <Field.HelperText flexShrink={0} data-testid="transfer-form-note-count">
                {note.length}/{MAX_NOTE}
              </Field.HelperText>
            </Flex>
          </Field.Root>
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // READY, OR THE ONE THING IT WAITS FOR, one line over the button — in the summary column, or at a phone's foot.
  const saveBlock = (
    <Stack gap="2">
      <ReadyLine missing={missing} readyLabel={t("readyLine.readyCreate")} testId="transfer-form" />
      <Button
        colorPalette="brand"
        // The big button at a phone's foot (a-phone-pages-main-act-is-the-big-button-at-the-foot).
        size={phone ? "md" : undefined}
        disabled={missing.length > 0}
        loading={create.isPending}
        data-testid="transfer-form-submit"
        onClick={() => void submit()}
      >
        {/* Buat with a plus (an-action-button-carries-its-icon). */}
        <Icon as={Plus} boxSize="4" />
        {t("warehouseTransfer.form.submit")}
      </Button>
    </Stack>
  );

  // THE SUMMARY, THE NOTE AND BUAT, STICKY beside the cards — capped at the window: the summary's line list gives way, the
  // note and the button never do. One column on a phone: nothing sticks.
  const saveColumn = (
    <Stack
      gap="section"
      minW="0"
      position={columns === "one" ? undefined : "sticky"}
      top="page"
      maxH={columns === "one" ? undefined : "calc(100dvh - var(--chakra-spacing-page) * 2)"}
      css={{ "& > *:not([data-testid='transfer-form-summary'])": { flexShrink: 0 } }}
      data-testid="transfer-form-save-column"
    >
      <GoodsSummary
        lines={lines.map((l) => ({ key: l.productId.toString(), name: l.name || l.productCode, count: countOf(l.count) }))}
        hint={t("warehouseTransfer.form.valueHint")}
        testId="transfer-form-summary"
        piecesTestId="transfer-form-pieces"
      />
      {noteCard}
      {!phone && saveBlock}
    </Stack>
  );

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared). It fills the canvas, as the restock
    // form does.
    <Stack gap="section" animationStyle="enter" data-testid="transfer-form">
      {/* THE TOP ARROW AND THE TITLE ON ONE ROW, what the page does under them — one short line on a phone
          (a-phone-subtitle-is-one-short-line). */}
      <Stack gap="1.5">
        <Flex align="center" gap="card">
          <IconButton
            size="xs"
            variant="ghost"
            aria-label={t("warehouseTransfer.form.back")}
            data-testid="transfer-form-back"
            onClick={back}
          >
            <Icon as={ArrowLeft} boxSize="4" />
          </IconButton>
          <Heading size="md">{t("warehouseTransfer.form.title")}</Heading>
        </Flex>
        <Text fontSize="sm" color="fg.muted" truncate={phone} minW="0" data-testid="transfer-form-subtitle">
          {t(phone ? "warehouseTransfer.form.subtitleShort" : "warehouseTransfer.form.subtitle")}
        </Text>
      </Stack>

      {columns === "three" ? (
        <Grid templateColumns="minmax(0, 2fr) minmax(0, 1fr) 22rem" gap="section" alignItems="start" data-testid="transfer-form-columns" data-columns="3">
          {productsCard}
          {costCard}
          {saveColumn}
        </Grid>
      ) : columns === "two" ? (
        <Grid templateColumns="minmax(0, 1fr) 22rem" gap="section" alignItems="start" data-testid="transfer-form-columns" data-columns="2">
          <Stack gap="section" minW="0">
            {productsCard}
            {costCard}
          </Stack>
          {saveColumn}
        </Grid>
      ) : (
        <Stack gap="section" data-testid="transfer-form-columns" data-columns="1">
          {phone && routeCard}
          {productsCard}
          {costCard}
          {saveColumn}
          {/* BUAT TRANSFER AND WHAT IT WAITS FOR, AT THE SCREEN'S FOOT on a phone — wherever the page is scrolled to, the
              tab bar giving way (PhoneFoot). */}
          {phone && <PhoneFoot testId="transfer-form-foot">{saveBlock}</PhoneFoot>}
        </Stack>
      )}
    </Stack>
  );
}
