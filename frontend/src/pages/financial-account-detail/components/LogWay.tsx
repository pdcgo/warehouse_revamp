import { useTranslation } from "react-i18next";
import { Box, Text } from "@chakra-ui/react";

import {
  FinancialAccountChangeType,
  type FinancialAccountLog,
} from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { SOURCE_KEY, cameByHand } from "../../../features/financialAccount/vocab";
import { ActorName } from "../../../components/entity/ActorName";

/**
 * HOW A STATEMENT ROW CAME, WHERE FROM AND WHO (owner, a-statement-row-says-how-it-came-where-from-and-who) — the row's
 * line under its description, in the table and in the row's detail dialog alike:
 *
 *   **Manual** · Ani Rahayu                        typed by a person — and a withdrawal typed on Entri Toko
 *   **Otomatis** · Ekstensi Chrome · Ani Rahayu    a withdrawal from the extension's sync, or **Otomatis** · Impor file · …
 *   **Otomatis** — dari tempat kejadiannya         a row with no source: another listener's, or a withdrawal from before
 *   **Manual** · dari Biaya #523 · Ani Rahayu      a capital row typed on Biaya — unchanged but for the bold word
 *
 * How it came is the bold word; where from is the settlement source's name (`SOURCE_KEY` — a later app is one line
 * there); who is the person settlement names for the row, with the "by Root team" badge when it was an override
 * (an-override-shows-a-platform-badge). An automatic row with no person names its source alone.
 */
export function LogWay({
  log,
  actorName,
  size = "xs",
  testIdPrefix = "account-log",
  viaExpensesTestId,
}: {
  log: FinancialAccountLog;
  actorName: (id: bigint) => string;
  /** The override badge's size — `xs` in the table's muted line, `sm` in the detail dialog. */
  size?: "xs" | "sm";
  /** `account-log` in the table (each id gains `-<row id>`), `account-log-detail` in the dialog (no row id). */
  testIdPrefix?: string;
  /** The Biaya row's own id — `account-log-via-expenses-<row id>` in the table. */
  viaExpensesTestId?: string;
}) {
  const { t } = useTranslation();
  const inTable = testIdPrefix === "account-log";
  const id = (part: string) => (inTable ? `${testIdPrefix}-${part}-${log.id}` : `${testIdPrefix}-${part}`);

  const byHand = cameByHand(log);
  const how = (
    <Text as="span" fontWeight="bold" data-testid={id("how")} data-how={byHand ? "manual" : "automatic"}>
      {byHand ? t("financialAccounts.log.manual") : t("financialAccounts.log.automatic")}
    </Text>
  );
  const who = log.actorId !== 0n ? actorName(log.actorId) : undefined;

  // A capital row typed on Biaya (the-expense-types-prototype-is-accepted): *dari Biaya #N · who typed it*, the bold word
  // before it.
  if (log.changeType === FinancialAccountChangeType.CAPITAL && log.expenseId !== 0n) {
    return (
      <Box as="span" data-testid={viaExpensesTestId ?? `account-log-via-expenses-${log.id}`}>
        <ActorName
          name={
            <>
              {how}
              {" · "}
              {t("expenses.types.viaExpenses", { id: log.expenseId.toString(), name: actorName(log.actorId) })}
            </>
          }
          isOverride={log.isOverride}
          size={size}
        />
      </Box>
    );
  }

  if (byHand) {
    return (
      <ActorName
        name={
          <>
            {how}
            {who !== undefined && ` · ${who}`}
          </>
        }
        isOverride={who !== undefined && log.isOverride}
        size={size}
      />
    );
  }

  const sourceKey = SOURCE_KEY[log.settlementSource];

  // No source this screen can name — another listener's row, or a withdrawal posted before the source was kept.
  if (sourceKey === undefined) {
    return (
      <>
        {how}
        {` — ${t("financialAccounts.log.fromWhereItHappened")}`}
      </>
    );
  }

  return (
    <ActorName
      name={
        <>
          {how}
          {" · "}
          <Text as="span" data-testid={id("source")}>
            {t(sourceKey)}
          </Text>
          {who !== undefined && ` · ${who}`}
        </>
      }
      isOverride={who !== undefined && log.isOverride}
      size={size}
    />
  );
}
