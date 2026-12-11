import type { ReactNode } from "react";
import { Button, Card, Field, Flex, Icon, SimpleGrid, Stack, Text, Textarea } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { TriangleAlert } from "lucide-react";
import { ReadyLine } from "../../../components/feedback/ReadyLine";
import type { ReadyLineItem } from "../../../components/feedback/ReadyLine";

// THE LAST THING YOU WRITE, AND THE BUTTON YOU PRESS AFTER IT (owner).
//
// The note and the exits were two cards; they are one, because they are one moment. The note is what
// is remembered last — the customer's parting instruction, the thing the packer has to know — and
// Create is what happens immediately after. A card boundary between them made the note look like one
// more field to fill rather than the final word before the order goes.
//
// ⚠ THE NOTE COMES FIRST. Under the buttons it would be a field placed after a submit, which is a
// field people do not fill in.
//
// It lives at the foot of the STICKY rail, so both stay reachable while a long list of products
// scrolls past — see the note where it is mounted.

interface NoteAndSubmitCardProps {
  note: string;
  onNoteChange: (value: string) => void;
  /** How many of the order's cross-team products still have no return mapping. */
  unmappedReturns: number;
  /** How many bundle slots are not filled to exactly their rule × the bundles ordered — Create waits for them (#268). */
  unfilledSlots?: number;
  compact?: boolean;
  /** Create is a SUBMIT — the form around it owns the handler (see the page). */
  canSave: boolean;
  saving: boolean;
  /** Beside the spinner while `saving` — "Placing order…" once the order is sent (the-form-locks-until-it-is-answered). */
  savingText?: string;
  // ⚠ CREATE ALONE — no Save as Draft, because a person never drafts (a-draft-becomes-an-order-through-order-create),
  // and a draft is finished on this same form (the-draft-opens-in-the-order-form), so there is no Promote either.
  /** A ⚠ beside the note's title — on a draft, the note is not stored. */
  noteMark?: ReactNode;
  /** Under the buttons — on a draft, what still stands between it and an order. */
  footer?: ReactNode;
  /**
   * What Create still waits for that has no voice of its own, in the form's order (a-save-button-says-what-it-waits-for,
   * #384) — the ready line over the button names the first, `+N more` the rest. Empty and `canSave`: ✓ Ready to create.
   * Empty while Create is still held (a short line, a closed shop, the fee's refusal, a map, a slot): no line — what
   * holds it says so where it stands, and the line must never call a held Create ready. Left out: no ready line.
   */
  missing?: ReadyLineItem[];
  /** Take the person to a part the ready line names (the-ready-line-jumps-to-what-it-names). */
  onSelectMissing?: (id: string) => void;
}

export function NoteAndSubmitCard({
  note,
  onNoteChange,
  unmappedReturns,
  unfilledSlots = 0,
  compact,
  canSave,
  saving,
  savingText,
  noteMark,
  footer,
  missing,
  onSelectMissing,
}: NoteAndSubmitCardProps) {
  const { t } = useTranslation();

  return (
    <Card.Root>
      <Card.Header pb={compact ? "0" : undefined}>
        <Flex align="center" gap="2">
          <Card.Title>{t("orders.note")}</Card.Title>
          {noteMark}
        </Flex>
        {!compact && <Card.Description>{t("orders.noteHelp")}</Card.Description>}
      </Card.Header>

      <Card.Body pt={compact ? "3" : undefined} pb={compact ? "3" : undefined}>
        <Stack gap="card">
          <Field.Root>
            <Textarea
              rows={compact ? 2 : 3}
              maxLength={2000}
              value={note}
              placeholder={t("orders.notePlaceholder")}
              aria-label={t("orders.note")}
              data-testid="order-create-note"
              onChange={(e) => onNoteChange(e.target.value)}
            />
          </Field.Root>

          <Stack gap="2">
            {/* READY, OR THE ONE THING IT WAITS FOR — one line over the button, as the restock form's
                (a-save-button-says-what-it-waits-for, #384): Create held with the Shop empty must never be silent. */}
            {missing !== undefined && (missing.length > 0 || canSave) && (
              <ReadyLine
                missing={missing}
                readyLabel={t("readyLine.readyCreate")}
                testId="order-create"
                onSelect={onSelectMissing}
              />
            )}

            <SimpleGrid columns={1} gap="2">
              {/* ⚠ A SUBMIT, not a click handler: the page wraps this card in its <form>, so Enter in
                  any field places the order the same way this button does. */}
              <Button
                type="submit"
                w="full"
                colorPalette="brand"
                loading={saving}
                loadingText={savingText}
                disabled={!canSave}
                data-testid="order-create-save"
              >
                {t("orders.createOrder")}
              </Button>
            </SimpleGrid>

            {/* ⚠ THE UNANSWERED RETURN MAPPINGS, NAMED HERE — the owner's "if they do not choose,
                how do we know?". The mapping card can be a screen away on a long order, so the rule
                that would refuse this order is stated where the refusal happens. */}
            {unmappedReturns > 0 && (
              <Flex align="center" gap="2">
                <Icon as={TriangleAlert} boxSize="4" color="warning.fg" />
                <Text fontSize="xs" color="warning.fg" data-testid="order-create-blocked-mapping">
                  {t("orderForm.totals.blockedByMapping", { count: unmappedReturns })}
                </Text>
              </Flex>
            )}

            {/* ⚠ THE BUNDLE SLOTS NOT FILLED TO THEIR QUANTITY, NAMED HERE — the bundles card can be a screen away, and
                Create waits for each slot to hold exactly its rule × the bundles ordered (#268). */}
            {unfilledSlots > 0 && (
              <Flex align="center" gap="2">
                <Icon as={TriangleAlert} boxSize="4" color="warning.fg" />
                <Text fontSize="xs" color="warning.fg" data-testid="order-create-blocked-slots">
                  {t("orderForm.bundles.blockedBySlots", { count: unfilledSlots })}
                </Text>
              </Flex>
            )}

            {footer}
          </Stack>
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
