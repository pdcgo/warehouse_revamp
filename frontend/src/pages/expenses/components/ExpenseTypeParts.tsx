import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Badge,
  Flex,
  HStack,
  Icon,
  Portal,
  Select,
  Separator,
  Stack,
  Text,
  createListCollection,
} from "@chakra-ui/react";
import { ArrowDownLeft, ArrowUpRight, Landmark } from "lucide-react";

import {
  ExpenseKind,
  ExpenseOrigin,
  ExpenseType,
  type ExpenseRecord,
  type ExpenseTotals,
} from "../../../gen/warehouse/expense/v1/expense_pb";
import { FinancialAccountChangeType } from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { expenseKindLabel } from "../../../components/pickers/ExpenseKindSelect";
import { CHANGE_TYPE_PALETTE } from "../../../features/financialAccount/vocab";
import { formatRupiah } from "../../../lib/money";
import {
  EXPENSE_TYPES,
  type ExpenseTypeDef,
  TYPE_GROUPS,
  fullTypeLabel,
  typeDef,
  typeLabel,
} from "../../../features/expense/expenseTypes";

// THE EXPENSE TYPES ON BIAYA — backlog #99 P1, the accepted design live (the-expense-types-prototype-is-accepted,
// expense-types-sit-under-groups): the record dialog's grouped picker and its direction line, the card strip's figures
// and each group's Rincian (its types — the month card's lines, the-expenses-list-takes-the-list-shape), the filter by
// group or one type, and the rows' *Grup › Jenis* with the Modal / Masuk marks. The figures are the SERVER's (ExpenseList.totals) — never summed here.

/** The capital colour — the account page's own *Modal* badge (vocab.ts CHANGE_TYPE_PALETTE), so both doors read alike. */
const CAPITAL_PALETTE = CHANGE_TYPE_PALETTE[FinancialAccountChangeType.CAPITAL] ?? "teal";

// ── Marks ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A type's marks — *Masuk* on money in, *Modal* on the owner's capital. Nothing on an ordinary cost. */
export function TypeMarks({ def, size = "sm", testIdPrefix }: { def: ExpenseTypeDef; size?: "xs" | "sm"; testIdPrefix?: string }) {
  const { t } = useTranslation();
  if (!def.capital && def.direction !== "in") return null;

  return (
    <HStack gap="1" flexShrink={0}>
      {def.capital && (
        <Badge colorPalette={CAPITAL_PALETTE} size={size} data-testid={testIdPrefix ? `${testIdPrefix}-capital` : undefined}>
          {t("expenses.types.capital")}
        </Badge>
      )}
      {def.direction === "in" && (
        <Badge colorPalette="success" size={size} data-testid={testIdPrefix ? `${testIdPrefix}-in` : undefined}>
          <Icon as={ArrowDownLeft} boxSize="3" />
          {t("expenses.types.in")}
        </Badge>
      )}
    </HStack>
  );
}

// ── The record dialog's picker ───────────────────────────────────────────────────────────────────────────────────────

/**
 * THE TYPE PICKER — the types under their group's heading (expense-types-sit-under-groups). A plain Chakra Select, not a
 * search: the set is static and small, changed by a proto edit (a-picker-over-data-that-grows-is-a-search-select's
 * exception, as ExpenseKindSelect). The trigger reads *Group › Type*; money in and capital carry their marks.
 *
 * `types` narrows what it offers — a warehouse's (recordableTypes, a-warehouse-records-its-expenses): a group none of
 * whose types is offered is not drawn at all, heading included.
 */
export function ExpenseTypeSelect({
  value,
  onChange,
  disabled,
  types = EXPENSE_TYPES,
  testId = "expense-type-select",
}: {
  value: ExpenseType;
  onChange: (typeId: ExpenseType) => void;
  disabled?: boolean;
  /** The types offered — every type unless narrowed. */
  types?: readonly ExpenseTypeDef[];
  testId?: string;
}) {
  const { t } = useTranslation();
  const collection = useMemo(
    () => createListCollection({ items: types.map((d) => ({ label: typeLabel(t, d), value: String(d.id) })) }),
    [t, types],
  );
  const groups = TYPE_GROUPS.filter((group) => types.some((d) => d.group === group));
  const picked = typeDef(value);

  return (
    <Select.Root
      collection={collection}
      disabled={disabled}
      value={picked ? [String(picked.id)] : []}
      onValueChange={(e) => {
        const v = e.value[0];
        if (v !== undefined) onChange(Number(v) as ExpenseType);
      }}
    >
      <Select.HiddenSelect />
      <Select.Control>
        <Select.Trigger data-testid={testId}>
          <Select.ValueText placeholder={t("expenses.types.choose")}>
            {picked ? fullTypeLabel(t, picked.group, picked) : undefined}
          </Select.ValueText>
        </Select.Trigger>
        <Select.IndicatorGroup>
          <Select.Indicator />
        </Select.IndicatorGroup>
      </Select.Control>

      <Portal>
        <Select.Positioner>
          <Select.Content>
            {groups.map((group) => (
              <Select.ItemGroup key={group} data-testid={`${testId}-group-${group}`}>
                <GroupHeading group={group} />
                {types.filter((d) => d.group === group).map((d) => (
                  <Select.Item item={collection.items.find((i) => i.value === String(d.id))!} key={d.id} data-testid={`${testId}-${d.key}`}>
                    <Select.ItemText flex="1">{typeLabel(t, d)}</Select.ItemText>
                    <TypeMarks def={d} size="xs" />
                    <Select.ItemIndicator />
                  </Select.Item>
                ))}
              </Select.ItemGroup>
            ))}
          </Select.Content>
        </Select.Positioner>
      </Portal>
    </Select.Root>
  );
}

function GroupHeading({ group }: { group: ExpenseKind }) {
  const { t } = useTranslation();

  return (
    <Select.ItemGroupLabel fontSize="xs" fontWeight="bold" color="fg.muted" textTransform="uppercase" letterSpacing="wide">
      {expenseKindLabel(t, group)}
    </Select.ItemGroupLabel>
  );
}

/**
 * UNDER THE PICKER, THE DIRECTION — the amount stays positive and the type says which way the money goes: a badge for
 * both ways, a sentence for money in, and for Prive / Setoran modal the line that it is the account's capital row, the
 * same record as Setor / Tarik Modal (prive-and-deposit-on-pengeluaran-are-the-accounts-capital).
 */
export function ExpenseTypeLine({ typeId }: { typeId: ExpenseType }) {
  const { t } = useTranslation();
  const def = typeDef(typeId);
  if (!def) return null;

  const inward = def.direction === "in";

  return (
    <Stack gap="2" mt="1.5" w="full">
      <HStack gap="2" align="center" data-testid="expense-direction" data-direction={def.direction}>
        <Badge colorPalette={inward ? "success" : "gray"} size="sm" flexShrink={0}>
          <Icon as={inward ? ArrowDownLeft : ArrowUpRight} boxSize="3" />
          {t(inward ? "expenses.types.moneyIn" : "expenses.types.moneyOut")}
        </Badge>
        <Text fontSize="xs" color="fg.muted">
          {t(inward ? "expenses.types.inLine" : "expenses.types.outLine")}
        </Text>
      </HStack>

      {def.capital && (
        <Alert.Root status="info" size="sm" data-testid="expense-capital-line">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{t(inward ? "expenses.types.depositLine" : "expenses.types.priveLine")}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
    </Stack>
  );
}

// ── Pengeluaran's list ───────────────────────────────────────────────────────────────────────────────────────────────

/** A row's kind cell — *Group › Type*; a row from before the types reads its group alone (its *Tanpa jenis*). */
export function ExpenseKindText({ cost }: { cost: ExpenseRecord }) {
  const { t } = useTranslation();

  return (
    <Text as="span" data-testid={`expense-type-${cost.id}`}>
      {fullTypeLabel(t, cost.kind, typeDef(cost.type))}
    </Text>
  );
}

/** A row's marks — *Modal* on a prive or setoran, *Masuk* on money in; nothing on an ordinary cost. */
export function ExpenseTypeMarks({ cost }: { cost: ExpenseRecord }) {
  const def = typeDef(cost.type);
  if (!def) return null;

  return <TypeMarks def={def} testIdPrefix={`expense-mark-${cost.id}`} />;
}

/**
 * CAPITAL'S SECOND DOOR (prive-and-deposit-on-pengeluaran-are-the-accounts-capital — one act, one record, two doors): a
 * selling team's Setor / Tarik Modal made on the account page is this row too, and says so — *Dicatat di halaman akun*
 * (ExpenseRecord.origin = ACCOUNT_PAGE). Its corrections are made here, on Biaya, so they carry no line.
 */
export function ExpenseOriginLine({ cost }: { cost: ExpenseRecord }) {
  const { t } = useTranslation();
  if (cost.origin !== ExpenseOrigin.ACCOUNT_PAGE || cost.adjustsExpenseId !== 0n) return null;

  return (
    <HStack gap="1" fontSize="xs" color="fg.muted" data-testid={`expense-origin-${cost.id}`}>
      <Icon as={Landmark} boxSize="3" />
      <Text>{t("expenses.types.fromAccountPage")}</Text>
    </HStack>
  );
}

/** The amount's colour — money in reads in the success tone; undefined (today's) for everything else. */
export function amountTone(cost: ExpenseRecord): string | undefined {
  return typeDef(cost.type)?.direction === "in" ? "success.fg" : undefined;
}

// ── Pengeluaran's filter ─────────────────────────────────────────────────────────────────────────────────────────────

const ANY = "any";

/**
 * THE FILTER — a group, or one type of it (expense-types-sit-under-groups). Each group opens with *All <group>*; the
 * automatic Stok hilang/rusak stays at the foot, as the kind filter had it. Both are the page's, kept in the URL
 * (`?kind=` the group, `?type=` the one type — a-lists-filters-live-in-the-url): picking a type also sets its group, so
 * an old `?kind=` link still opens the group. The trigger keeps today's test id and the groups keep today's option
 * ids, so a spec that picks a kind still finds it.
 *
 * `types` is what THIS team may use (recordableTypes — the record dialog's own source): a group none of them sits under
 * is not offered, and neither is a type outside them — a warehouse's filter has no Iklan and no Prive / Setoran modal
 * (a-warehouse-records-its-expenses), a selling team's every group and type.
 */
export function ExpenseTypeFilter({
  kind,
  type,
  onChange,
  types = EXPENSE_TYPES,
  clearable = false,
  testId = "expenses-kind-filter",
}: {
  kind: ExpenseKind;
  type: ExpenseType;
  onChange: (kind: ExpenseKind, type: ExpenseType) => void;
  /** The types this team may use — every type unless narrowed. */
  types?: readonly ExpenseTypeDef[];
  /**
   * An × on a picked group or type that sets it back to every kind (every-filter-clears-from-its-own-x) — the filter
   * bar's Jenis (#460). Off, *Any kind* is a picked option as before.
   */
  clearable?: boolean;
  testId?: string;
}) {
  const { t } = useTranslation();
  const groups = useMemo(() => groupsOf(types), [types]);

  const collection = useMemo(() => {
    const items = [{ label: t("expenses.kind.any"), value: ANY }];
    for (const group of groups) {
      items.push({ label: t("expenses.types.allOf", { group: expenseKindLabel(t, group) }), value: `g${group}` });
      for (const d of types.filter((x) => x.group === group)) items.push({ label: typeLabel(t, d), value: `t${d.id}` });
    }
    items.push({ label: expenseKindLabel(t, ExpenseKind.STOCK_LOSS), value: `g${ExpenseKind.STOCK_LOSS}` });

    return createListCollection({ items });
  }, [t, types, groups]);

  const filterDef = typeDef(type);
  const selected = filterDef ? `t${filterDef.id}` : kind === ExpenseKind.UNSPECIFIED ? ANY : `g${kind}`;
  const shown = filterDef
    ? fullTypeLabel(t, filterDef.group, filterDef)
    : kind === ExpenseKind.UNSPECIFIED
      ? t("expenses.kind.any")
      : t("expenses.types.allOf", { group: expenseKindLabel(t, kind) });
  const item = (value: string) => collection.items.find((i) => i.value === value)!;
  const optionId = (value: string) =>
    value === ANY ? `${testId}-any` : value.startsWith("g") ? `${testId}-${value.slice(1)}` : `${testId}-type-${typeDef(Number(value.slice(1)))!.key}`;

  return (
    <Select.Root
      collection={collection}
      // Clearable, *Any kind* is the empty value — its words the placeholder — so the × shows only on a real pick.
      value={clearable && selected === ANY ? [] : [selected]}
      onValueChange={(e) => {
        const v = e.value[0];
        if (v === undefined) {
          if (clearable) onChange(ExpenseKind.UNSPECIFIED, ExpenseType.UNSPECIFIED);
          return;
        }
        if (v === ANY) {
          onChange(ExpenseKind.UNSPECIFIED, ExpenseType.UNSPECIFIED);
        } else if (v.startsWith("g")) {
          onChange(Number(v.slice(1)) as ExpenseKind, ExpenseType.UNSPECIFIED);
        } else {
          const d = typeDef(Number(v.slice(1)))!;
          onChange(d.group, d.id);
        }
      }}
    >
      <Select.HiddenSelect />
      <Select.Control>
        <Select.Trigger data-testid={testId}>
          <Select.ValueText placeholder={t("expenses.kind.any")}>{shown}</Select.ValueText>
        </Select.Trigger>
        <Select.IndicatorGroup>
          {clearable && <Select.ClearTrigger data-testid={`${testId}-clear`} />}
          <Select.Indicator />
        </Select.IndicatorGroup>
      </Select.Control>

      <Portal>
        <Select.Positioner>
          <Select.Content>
            <Select.Item item={item(ANY)} data-testid={optionId(ANY)}>
              <Select.ItemText>{item(ANY).label}</Select.ItemText>
              <Select.ItemIndicator />
            </Select.Item>
            {groups.map((group) => (
              <Select.ItemGroup key={group} data-testid={`${testId}-group-${group}`}>
                <GroupHeading group={group} />
                {[`g${group}`, ...types.filter((d) => d.group === group).map((d) => `t${d.id}`)].map((value) => {
                  const def = value.startsWith("t") ? typeDef(Number(value.slice(1))) : undefined;

                  return (
                    <Select.Item item={item(value)} key={value} data-testid={optionId(value)}>
                      <Select.ItemText flex="1" fontWeight={def ? undefined : "bold"}>
                        {item(value).label}
                      </Select.ItemText>
                      {def && <TypeMarks def={def} size="xs" />}
                      <Select.ItemIndicator />
                    </Select.Item>
                  );
                })}
              </Select.ItemGroup>
            ))}
            <Separator my="1" />
            <Select.Item item={item(`g${ExpenseKind.STOCK_LOSS}`)} data-testid={optionId(`g${ExpenseKind.STOCK_LOSS}`)}>
              <Select.ItemText>{item(`g${ExpenseKind.STOCK_LOSS}`).label}</Select.ItemText>
              <Select.ItemIndicator />
            </Select.Item>
          </Select.Content>
        </Select.Positioner>
      </Portal>
    </Select.Root>
  );
}


// ── The month's figures, as the server sent them ─────────────────────────────────────────────────────────────────────

interface TypeLine {
  /** UNSPECIFIED = the group's rows from before the types. */
  typeId: ExpenseType;
  /** Signed: money in is negative. */
  total: number;
}

interface GroupTotal {
  kind: ExpenseKind;
  /** The group's net (by_kind). */
  total: number;
  lines: TypeLine[];
}

/** The groups `types` reaches, in the picker's order — a warehouse's are Gaji, Operasional and Lainnya. */
function groupsOf(types: readonly ExpenseTypeDef[]): ExpenseKind[] {
  return TYPE_GROUPS.filter((group) => types.some((d) => d.group === group));
}

/** The card's shape: every group the team's types reach always (an empty one reads Rp 0, as the kinds did) — and one
 * they do not reach only with a figure, so no money is ever hidden — stock loss only with rows; each group's lines its
 * rows from before the types first, then its types in the picker's order — only those with a figure. */
function monthOf(w: ExpenseTotals, types: readonly ExpenseTypeDef[]) {
  const reached = groupsOf(types);
  const shown = TYPE_GROUPS.filter((kind) => reached.includes(kind) || (w.byKind[kind] ?? 0) !== 0);
  const kinds = [...shown, ...(w.byKind[ExpenseKind.STOCK_LOSS] !== undefined ? [ExpenseKind.STOCK_LOSS] : [])];
  const groups: GroupTotal[] = kinds.map((kind) => {
    const lines: TypeLine[] = [];
    const untyped = w.byKindUntyped[kind] ?? 0;
    if (untyped !== 0 && kind !== ExpenseKind.STOCK_LOSS) lines.push({ typeId: ExpenseType.UNSPECIFIED, total: untyped });
    for (const d of EXPENSE_TYPES.filter((x) => x.group === kind)) {
      const v = w.byType[d.id] ?? 0;
      if (v !== 0) lines.push({ typeId: d.id, total: v });
    }

    return { kind, total: w.byKind[kind] ?? 0, lines };
  });

  return { groups, spending: w.spending, moneyIn: w.moneyIn, capital: w.capital, total: w.total };
}

/**
 * THE CARD STRIP'S FIGURES (#460, the-expenses-list-takes-the-list-shape) — the month card's own shape, read one card
 * each: the same groups (the team's always, another only with a figure, stock loss only with rows), Modal only for a
 * team that may use it or when it carries a figure. Every figure the server's.
 */
export function expenseStripOf(w: ExpenseTotals, types: readonly ExpenseTypeDef[]) {
  const totals = monthOf(w, types);

  return { ...totals, showsCapital: types.some((d) => d.capital) || totals.capital !== 0 };
}

export type ExpenseStripGroup = GroupTotal;

// ── A group's Rincian ────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * HOW A GROUP ADDS UP — the lines the month card drew under each group (expense-types-sit-under-groups, checklist given
 * 28), now behind the group card's *Rincian ›* (a-breakdown-opens-from-rincian): its rows from before the types first as
 * *Tanpa jenis*, then each type with a figure, in the picker's order (monthOf's rule — a type at Rp 0 is not listed),
 * money in signed and in the success tone; then the group's figure. Every figure the server's (ExpenseList.totals).
 * Each line keeps the month card's test id (`expenses-total-type-<key>`, `expenses-total-type-none-<group>`).
 */
export function ExpenseGroupLines({ group }: { group: ExpenseStripGroup }) {
  const { t } = useTranslation();

  return (
    <Stack gap="2" data-testid={`expenses-breakdown-${group.kind}`}>
      {group.lines.map((line) => (
        <TypeLineRow key={line.typeId} group={group.kind} line={line} />
      ))}
      <Separator />
      <Flex gap="2" align="baseline" fontWeight="bold">
        <Text flex="1">{expenseKindLabel(t, group.kind)}</Text>
        <Text whiteSpace="nowrap" data-testid="expenses-breakdown-total">
          {formatRupiah(group.total)}
        </Text>
      </Flex>
    </Stack>
  );
}

/** One type's line under its group — its words (and marks), its figure; a money-in figure in the success tone. */
function TypeLineRow({ group, line }: { group: ExpenseKind; line: TypeLine }) {
  const { t } = useTranslation();
  const def = typeDef(line.typeId);

  return (
    <Flex gap="2" align="start" fontSize="sm" data-testid={`expenses-total-type-${def ? def.key : `none-${group}`}`}>
      <HStack gap="1" flex="1" minW="0" wrap="wrap" color="fg.muted">
        <Text>{def ? typeLabel(t, def) : t("expenses.types.noType")}</Text>
        {def && <TypeMarks def={def} size="xs" />}
      </HStack>
      <Text whiteSpace="nowrap" color={line.total < 0 ? "success.fg" : undefined}>
        {formatRupiah(line.total)}
      </Text>
    </Flex>
  );
}
