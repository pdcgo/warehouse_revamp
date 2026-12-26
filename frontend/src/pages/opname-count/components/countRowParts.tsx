import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Badge, Box, Button, Field, Flex, HStack, Icon, Input, Span, Spacer, Stack, Text } from "@chakra-ui/react";
import { Check, CircleCheck, type ClipboardCheck, Lock } from "lucide-react";

import { differenceOf } from "../../../features/opname/adapt";
import { OpnameDraftBadge, OpnameDrafts, OpnameRowStateBadge } from "../../../features/opname/OpnameBadges";
import { OpnameDraftType, type OpnameRow } from "../../../gen/warehouse/inventory/v1/opname_pb";
import type { CountRow } from "./useCountRow";

// WHAT A COUNTED PRODUCT IS BUILT FROM on both widths — the desktop's three columns (CountRowWide) and the phone's card
// (CountRowCard).

/** A section across the whole card: out through the card's own padding, and the same amount back as its own. */
const OUT = "calc(var(--card-padding) * -1)";

// ONE PART OF THE CARD: an icon and a title, something on the right, and the body. Side by side each has its frame, which
// is what tells the columns apart; stacked they are sections of the card — the count under a hairline, the difference on
// its grey ground, edge to edge and down to the card's foot.
export function Part({
  area,
  stacked = false,
  last,
  icon,
  title,
  aside,
  muted,
  children,
}: {
  area: "count" | "place";
  stacked?: boolean;
  /** The card's last part — a grey one runs to the card's foot. */
  last?: boolean;
  icon: typeof ClipboardCheck;
  title: string;
  aside?: ReactNode;
  muted?: boolean;
  children: ReactNode;
}) {
  return (
    <Box
      gridArea={area}
      minW="0"
      borderColor="border"
      bg={muted ? "bg.muted" : undefined}
      {...(stacked
        ? {
            mx: OUT,
            px: "var(--card-padding)",
            pt: "card",
            borderTopWidth: "1px",
            ...(last && muted ? { mb: OUT, pb: "var(--card-padding)", borderBottomRadius: "l3" } : {}),
          }
        : { borderWidth: "1px", borderRadius: "md", p: "card", h: "full" })}
    >
      <Stack gap="card">
        <Flex align="center" gap="2" minH="6">
          <Icon as={icon} boxSize="4" color="brand.fg" />
          <Text fontSize="sm" fontWeight="bold">
            {title}
          </Text>
          <Spacer />
          {aside}
        </Flex>
        {children}
      </Stack>
    </Box>
  );
}

/** Where the row is, and whether the counter found it here rather than the system. */
export function RowState({ row }: { row: OpnameRow }) {
  const { t } = useTranslation();

  return (
    <HStack gap="2" wrap="wrap">
      <OpnameRowStateBadge row={row} />
      {row.foundHere && (
        <Badge variant="outline" colorPalette="gray" data-testid={`opname-count-found-here-${row.id}`}>
          {t("opnameSession.count.foundHere")}
        </Badge>
      )}
    </HStack>
  );
}

/** What the server refused. */
export function RowError({ row, error }: { row: OpnameRow; error: string }) {
  if (!error) return null;

  return (
    <Alert.Root status="error" size="sm" data-testid={`opname-count-error-${row.id}`}>
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Description>{error}</Alert.Description>
      </Alert.Content>
    </Alert.Root>
  );
}

/**
 * THE REASONS, AND MARK COUNTED — a box per draft: the broken, the lost, the surplus; or that the count matches. `children`
 * stands over them: the phone asks how many are broken here.
 */
export function Reasons({ row, c, children }: { row: OpnameRow; c: CountRow; children?: ReactNode }) {
  const { t } = useTranslation();

  return (
    <Stack gap="card" data-testid={`opname-count-drafts-${row.id}`}>
      {differenceOf(row) === 0n && <Matches testId={`opname-count-matches-${row.id}`} />}
      {children}
      {c.brokenN > 0n && (
        <Reason
          type={OpnameDraftType.BROKEN}
          units={c.brokenN}
          value={c.brokenNote}
          onChange={c.setBrokenNote}
          placeholder={t("opnameSession.count.brokenExample")}
          testId={`opname-count-broken-note-${row.id}`}
        />
      )}
      {c.lost > 0n && (
        <Reason
          type={OpnameDraftType.LOST}
          units={c.lost}
          value={c.lostNote}
          onChange={c.setLostNote}
          placeholder={t("opnameSession.count.lostExample")}
          testId={`opname-count-lost-note-${row.id}`}
        />
      )}
      {c.surplus > 0n && (
        <Reason
          type={OpnameDraftType.SURPLUS}
          units={c.surplus}
          value={c.surplusNote}
          onChange={c.setSurplusNote}
          placeholder={t("opnameSession.count.surplusExample")}
          testId={`opname-count-surplus-note-${row.id}`}
        />
      )}
      <Stack gap="1.5">
        <Button
          colorPalette="brand"
          w="full"
          disabled={c.missingReason}
          loading={c.marking}
          onClick={c.markCounted}
          data-testid={`opname-count-mark-${row.id}`}
        >
          <Icon as={Check} boxSize="4" />
          {t("opnameSession.count.markCounted")}
        </Button>
        {c.missingReason && (
          <Text fontSize="xs" color="fg.muted" data-testid={`opname-count-needs-reason-${row.id}`}>
            {t("opnameSession.count.needsReason")}
          </Text>
        )}
      </Stack>
    </Stack>
  );
}

/** COUNTED — its reasons, read-only until the admin sends it back. */
export function Locked({ row }: { row: OpnameRow }) {
  const { t } = useTranslation();

  return (
    <Stack gap="2">
      {row.drafts.length === 0 ? <Matches /> : <OpnameDrafts drafts={row.drafts} testId={`opname-count-final-drafts-${row.id}`} />}
      <HStack gap="1" color="fg.muted" fontSize="xs">
        <Icon as={Lock} boxSize="3" />
        <Span>{t("opnameSession.count.readOnly")}</Span>
      </HStack>
    </Stack>
  );
}

function Matches({ testId }: { testId?: string }) {
  const { t } = useTranslation();

  return (
    <HStack gap="1.5" fontSize="sm" color="success.fg" data-testid={testId}>
      <Icon as={CircleCheck} boxSize="4" />
      <Span>{t("opnameSession.count.matches")}</Span>
    </HStack>
  );
}

// WHY — a draft's kind and its units over the box its reason is typed in.
function Reason({
  type,
  units,
  value,
  onChange,
  placeholder,
  testId,
}: {
  type: OpnameDraftType;
  units: bigint;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  testId: string;
}) {
  const { t } = useTranslation();

  return (
    <Field.Root required>
      <Field.Label>
        <OpnameDraftBadge type={type} />
        <Span fontVariantNumeric="tabular-nums">{t("restock.accept.pcs", { n: units.toString() })}</Span>
        <Field.RequiredIndicator />
      </Field.Label>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={t("opnameSession.count.why")}
        maxLength={500}
        data-testid={testId}
      />
    </Field.Root>
  );
}
