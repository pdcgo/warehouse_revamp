import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Box,
  Button,
  Dialog,
  Field,
  Flex,
  Icon,
  Portal,
  RadioCard,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  createListCollection,
} from "@chakra-ui/react";
import { ArrowDownLeft, ArrowUpRight, Info, TriangleAlert } from "lucide-react";

import { rpcError } from "../../api/clients";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { DatePicker } from "../../components/datetime/DatePicker";
import { ShopSelect } from "../../components/pickers/ShopSelect";
import { SettlementType as WireSettlementType } from "../../gen/warehouse/settlement/v1/settlement_pb";
import { formatRupiah } from "../../lib/money";
import { manualTypesFor, type OrderSettlement, type PostingRole, type SettlementType } from "../../pages/order-settlement/model";

// ADDING AN ENTRY BY HAND — `context.md` §What Frontend Expected 1.
//
// ONE FORM, TWO LEDGERS. The order page posts to an ORDER's account (the order is the page's, so the form names none);
// Entri Toko posts a SHOP entry (a-shop-entry-is-added-by-hand) — the same form with a shop picker in place of the order
// and the caller's kinds (the 11 shop kinds) in place of the order's types. Passing `shop` is what switches it; without
// it the form is exactly the order page's. The shop form also WAITS for its post: the dialog stays open until the server
// answers, closes on success, and shows a refusal in the server's own words above the buttons.
//
// (The order page's half below is the original prototype's note, unchanged.)
//
// ⚠ A PROTOTYPE. It hands a draft to its caller and writes nothing.
//
// ── This form is where two open questions become visible ────────────────────────────────────────
//
// It is a DIALOG rather than a page because it is a focused action, not a record to read (CLAUDE.md).
// Everything else about it is an argument about what a person should be allowed to do to a ledger
// that nothing can check afterwards:
//
//   1. **WHICH TYPES.** DECIDED, and it depends on the role AND on the account:
//      `initial-total-is-postable-by-cs-and-owners` lets root, admin, team_owner and CS author the
//      sale figure — but only when the account does not already hold one, because a second
//      `initial_total` ADDS rather than replaces and would double the sale. `manualTypesFor` is
//      where both halves are answered; this dialog only renders the answer.
//
//   2. **WHO.** DECIDED — `the-write-set-is-cs-and-up`. The dialog still does not gate itself: the
//      caller passes `canPost` for "may write at all" and `role` for "may write WHAT".
//
// ── The sign is a CHOICE, not a number ──────────────────────────────────────────────────────────
//
// `change` is signed, and a signed text field is how somebody eventually posts −45.000 meaning
// +45.000. So the amount is always positive and the DIRECTION is two radio cards: money that reached
// us, or money taken from us. The preview line underneath shows the signed figure that will actually
// be written, in words, before anybody presses the button.
//
// ── Chakra's own controls (owner, `the-add-entry-form-picks-with-chakra-controls`) ──────────────
//
// The type is Chakra's composable `Select` — a static, small list, so a plain list rather than a search
// — and the direction a `RadioCard` pair, its chosen card in the main tone like the submit
// (`a-chosen-option-is-in-the-main-tone`, set in theme.ts, not here).
export interface EntryDraft {
  settlementType: SettlementType;
  /** Signed rupiah, a double on the wire (settlement 00010) — direction already applied. Posting rounds it to whole. */
  change: number;
  occurredOn: string;
  note: string;
}

/** What the SHOP form hands its caller to post — the shop, the wire kind, and the draft's own figures. */
export interface ShopEntryDraft {
  shopId: bigint;
  settlementType: WireSettlementType;
  /** Signed rupiah, direction applied — as `EntryDraft.change`. */
  change: number;
  occurredOn: string;
  note: string;
}

/** The SHOP form's target (a-shop-entry-is-added-by-hand): a shop picker in place of the order, the caller's kinds. */
export interface ShopEntryTarget {
  /** Whose shops the picker offers — the team's OPEN shops. */
  teamId: bigint;
  /** Picked when the dialog opens — the page's shop filter when it names an open shop; 0n = none. */
  shopId: bigint;
  /** The kinds on offer, in order (SHOP_ENTRY_KINDS — never the sale or its cancel). */
  kinds: readonly WireSettlementType[];
  /** A kind in business words — the page's own labels. */
  kindLabel: (kind: WireSettlementType) => string;
  /** Posts it. The dialog waits: resolved → it closes; rejected → the server's words in the dialog, and it stays open. */
  onPost: (draft: ShopEntryDraft) => Promise<unknown>;
}

interface AddEntryDialogBase {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Today, as `yyyy-mm-dd`. Passed in so the story is deterministic. */
  today: string;
}

/** The order page's form — the account's own order, its role-and-account type list, a draft handed back at once. */
interface OrderEntryProps extends AddEntryDialogBase {
  onSubmit: (draft: EntryDraft) => void;
  /**
   * The account being posted to. Needed because the TYPE LIST depends on what it already holds —
   * `initial_total` disappears once a live one exists, whatever the role.
   */
  settlement: OrderSettlement;
  /** Who is posting. Decides whether the sale figure is offered at all. */
  role: PostingRole;
  shop?: undefined;
}

/** Entri Toko's form — a shop picker in place of the order, the caller's kinds, and a post the dialog waits for. */
interface ShopEntryProps extends AddEntryDialogBase {
  shop: ShopEntryTarget;
  onSubmit?: undefined;
  settlement?: undefined;
  role?: undefined;
}

export type AddEntryDialogProps = OrderEntryProps | ShopEntryProps;

/** A kind's word — the wire enum's name, lower-cased: the order form's own type strings ("withdrawal", "fund"). */
const kindWord = (kind: WireSettlementType): string => WireSettlementType[kind].toLowerCase();

/** A shop form's kinds as the type list's options — each by its word, in the caller's words. */
const kindItems = (target: ShopEntryTarget) =>
  target.kinds.map((kind) => ({ value: kindWord(kind), label: target.kindLabel(kind) }));

/** The type the form opens on, in both forms. */
const FIRST_TYPE = "marketplace_adjustment";

export function AddEntryDialog(props: AddEntryDialogProps) {
  const { open, onOpenChange, today } = props;
  const shop = props.shop;
  const { t } = useTranslation();

  // THE TYPES ON OFFER, as one list of words: the order's from its role and account (`manualTypesFor`), a shop's the
  // caller's kinds by their wire names — the same words, so a test id reads `entry-type-option-withdrawal` on both.
  const types: Array<{ value: string; label: string }> =
    props.shop === undefined
      ? manualTypesFor(props.role, props.settlement).map((type) => ({
          value: type,
          label: t(`orderSettlement.type.${type}`),
        }))
      : kindItems(props.shop);
  // Keyed on the list's CONTENT: `manualTypesFor` hands back a new array every render.
  const typeKey = types.map((type) => `${type.value}=${type.label}`).join(",");
  const typeCollection = useMemo(
    () => createListCollection({ items: types }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [typeKey],
  );
  const [settlementType, setSettlementType] = useState<string>(FIRST_TYPE);
  const [direction, setDirection] = useState<"in" | "out">("out");
  const [amount, setAmount] = useState("");
  const [occurredOn, setOccurredOn] = useState(today);
  const [note, setNote] = useState("");
  // THE SHOP FORM'S OWN STATE. The shop is the person's pick once they make one; until then the target's (the page's
  // filter as it is when the dialog opens), so a filter changed while the dialog was closed is the one it opens on.
  const [pickedShop, setPickedShop] = useState<bigint | null>(null);
  const [posting, setPosting] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const shopId = shop ? (pickedShop ?? shop.shopId) : 0n;

  const typed = amount === "" ? 0 : Number(amount);
  const magnitude = Number.isFinite(typed) ? typed : 0;
  const change = direction === "in" ? magnitude : -magnitude;
  const valid = magnitude > 0 && occurredOn !== "" && (!shop || shopId > 0n);

  function reset() {
    setSettlementType(FIRST_TYPE);
    setDirection("out");
    setAmount("");
    setOccurredOn(today);
    setNote("");
    setPickedShop(null);
    setPosting(false);
    setRefusal(null);
  }

  async function submit() {
    if (!shop) {
      // The order page's form hands its draft back and closes at once — the page posts it.
      props.onSubmit?.({ settlementType: settlementType as SettlementType, change, occurredOn, note });
      onOpenChange(false);
      reset();
      return;
    }

    const kind = shop.kinds.find((k) => kindWord(k) === settlementType);
    if (kind === undefined) return;
    setPosting(true);
    setRefusal(null);
    try {
      await shop.onPost({ shopId, settlementType: kind, change, occurredOn, note });
    } catch (err) {
      // A REFUSAL STAYS IN THE DIALOG, in the server's words, with what the person typed still there.
      setRefusal(rpcError(err));
      setPosting(false);
      return;
    }
    onOpenChange(false);
    reset();
  }

  return (
    <Dialog.Root
      open={open}
      // A post on its way holds the dialog: a refusal must land where the person can read it.
      closeOnEscape={!posting}
      closeOnInteractOutside={!posting}
      onOpenChange={(e) => {
        onOpenChange(e.open);
        if (!e.open) reset();
      }}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="add-entry-dialog">
            <Dialog.Header>
              {/* Title Case — CLAUDE.md. */}
              <Dialog.Title>{t("orderSettlement.addDialogTitle")}</Dialog.Title>
            </Dialog.Header>

            <Dialog.Body>
              <Stack gap="field">
                {/* THE SHOP, in place of the order (a-shop-entry-is-added-by-hand): the team's open shops — a shop closed
                    takes no new entry from here — the page's filter picked when it names one. */}
                {shop && (
                  <Field.Root>
                    <Field.Label>{t("settlementShopEntries.shopLabel")}</Field.Label>
                    <Box w="full" data-testid="entry-shop">
                      <ShopSelect
                        teamId={shop.teamId}
                        value={shopId > 0n ? shopId : undefined}
                        onChange={(next) => setPickedShop(next)}
                      />
                    </Box>
                  </Field.Root>
                )}

                <Field.Root>
                  <Field.Label>{t("orderSettlement.field.type")}</Field.Label>
                  <Select.Root
                    collection={typeCollection}
                    value={[settlementType]}
                    onValueChange={(e) => {
                      const picked = e.value[0];
                      if (picked) setSettlementType(picked);
                    }}
                  >
                    <Select.HiddenSelect />
                    <Select.Control>
                      <Select.Trigger data-testid="entry-type">
                        <Select.ValueText />
                      </Select.Trigger>
                      <Select.IndicatorGroup>
                        <Select.Indicator />
                      </Select.IndicatorGroup>
                    </Select.Control>
                    {/* No Portal: a portalled listbox renders OUTSIDE this modal, where the dialog makes
                        it inert — the same reason as MarketplaceSelect. */}
                    <Select.Positioner>
                      <Select.Content>
                        {/* ⚠ `initial_total` appears here ONLY for a role that may author the sale
                            AND on an account that has none — see `manualTypesFor`. */}
                        {typeCollection.items.map((item) => (
                          <Select.Item item={item} key={item.value} data-testid={`entry-type-option-${item.value}`}>
                            <Select.ItemText>{item.label}</Select.ItemText>
                            <Select.ItemIndicator />
                          </Select.Item>
                        ))}
                      </Select.Content>
                    </Select.Positioner>
                  </Select.Root>
                </Field.Root>

                <Field.Root>
                  <Field.Label>{t("orderSettlement.field.direction")}</Field.Label>
                  {/* Two cards side by side, each the whole width of its half — a target a thumb finds
                      on a phone, with the arrow saying which way before the words do. */}
                  <RadioCard.Root
                    size="sm"
                    w="full"
                    value={direction}
                    onValueChange={(e) => e.value && setDirection(e.value as "in" | "out")}
                    aria-label={t("orderSettlement.field.direction")}
                  >
                    <SimpleGrid columns={2} gap="2">
                      {(["in", "out"] as const).map((d) => (
                        <RadioCard.Item key={d} value={d} data-testid={`direction-${d}`}>
                          <RadioCard.ItemHiddenInput />
                          <RadioCard.ItemControl alignItems="center">
                            <Icon as={d === "in" ? ArrowDownLeft : ArrowUpRight} boxSize="4" color="fg.muted" />
                            <RadioCard.ItemContent>
                              <RadioCard.ItemText>
                                {t(d === "in" ? "orderSettlement.directionIn" : "orderSettlement.directionOut")}
                              </RadioCard.ItemText>
                            </RadioCard.ItemContent>
                            <RadioCard.ItemIndicator />
                          </RadioCard.ItemControl>
                        </RadioCard.Item>
                      ))}
                    </SimpleGrid>
                  </RadioCard.Root>
                </Field.Root>

                <Field.Root>
                  <Field.Label>{t("orderSettlement.field.amount")}</Field.Label>
                  <CurrencyInput
                    value={amount}
                    onChange={setAmount}
                    data-testid="entry-amount"
                    aria-label={t("orderSettlement.field.amount")}
                  />
                </Field.Root>

                <Field.Root>
                  <Field.Label>{t("orderSettlement.field.occurredOn")}</Field.Label>
                  <DatePicker value={occurredOn} onChange={setOccurredOn} testId="entry-date" />
                  {/* `two-dates-occurred-and-posted` — the person supplies the day it BELONGS to;
                      `posted_on` is stamped by the server. Saying so is the only way the two stay
                      distinguishable when a person is backdating a fee they just found out about. */}
                  <Field.HelperText>{t("orderSettlement.occurredHelp")}</Field.HelperText>
                </Field.Root>

                <Field.Root>
                  <Field.Label>{t("orderSettlement.field.note")}</Field.Label>
                  {/* A TEXTAREA (owner): a note says why a fee was charged, which is a sentence, not a
                      word — three rows, and it grows by hand if the reason runs longer. */}
                  <Textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={200}
                    rows={3}
                    resize="vertical"
                    data-testid="entry-note"
                  />
                </Field.Root>

                {/* The signed figure, in words, before it is written. */}
                <Box
                  borderWidth="1px"
                  borderRadius="md"
                  p="card"
                  data-testid="entry-preview"
                  aria-live="polite"
                >
                  <Text fontSize="sm">
                    {t(
                      shop
                        ? direction === "in"
                          ? "settlementShopEntries.add.previewIn"
                          : "settlementShopEntries.add.previewOut"
                        : direction === "in"
                          ? "orderSettlement.previewIn"
                          : "orderSettlement.previewOut",
                      { amount: formatRupiah(magnitude) },
                    )}
                  </Text>

                  {/* THE SALE FIGURE GETS ITS OWN WARNING, and it is the loudest thing on the form.
                      Every other type is one line in a long account; this one is the DENOMINATOR —
                      it moves the loss, the margin and the take rate on every screen at once, and
                      `a-correction-is-a-new-row` means it can only ever be offset, never removed. */}
                  {settlementType === "initial_total" && (
                    <Flex align="center" gap="2" mt="2" data-testid="initial-total-warning">
                      <Icon as={TriangleAlert} boxSize="3" color="fg.error" />
                      <Text fontSize="xs" color="fg.error">
                        {t("orderSettlement.initialTotalWarning")}
                      </Text>
                    </Flex>
                  )}
                  <Flex align="center" gap="2" mt="1">
                    <Icon as={Info} boxSize="3" color="fg.muted" />
                    {/* Append-only, said at the moment it matters — not only in a notice below the
                        table that nobody reads before typing. */}
                    <Text fontSize="xs" color="fg.muted">
                      {t("orderSettlement.addDialogWarning")}
                    </Text>
                  </Flex>
                </Box>

                {/* A REFUSAL, in the server's own words (a shop no longer the team's, a role outside the write set) — the
                    dialog stays open with what the person typed, so they can change it or cancel. Only the shop form
                    waits for its post. */}
                {refusal !== null && (
                  <Alert.Root status="error" data-testid="entry-refusal">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>{t("settlementShopEntries.add.refused")}</Alert.Title>
                      <Alert.Description data-testid="entry-refusal-reason">{refusal}</Alert.Description>
                    </Alert.Content>
                  </Alert.Root>
                )}
              </Stack>
            </Dialog.Body>

            <Dialog.Footer>
              <Button
                variant="outline"
                disabled={posting}
                onClick={() => {
                  onOpenChange(false);
                  // The shop form starts over on the next open — the filter's shop as it is then, no old refusal. The
                  // order page's form keeps what was typed, as it always has.
                  if (shop) reset();
                }}
              >
                {t("common.cancel")}
              </Button>
              {/* The dialog's one action in the main tone, like every other form's submit (owner). */}
              <Button
                colorPalette="brand"
                disabled={!valid}
                loading={posting}
                onClick={() => void submit()}
                data-testid="entry-submit"
              >
                {t("orderSettlement.addDialogConfirm")}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
