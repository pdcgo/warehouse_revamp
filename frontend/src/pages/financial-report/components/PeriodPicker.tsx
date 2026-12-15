import { useTranslation } from "react-i18next";
import { Button, DatePicker as ChakraDatePicker, HStack, Icon, Portal, Span, parseDate } from "@chakra-ui/react";
import { CalendarDays } from "lucide-react";

import { PeriodGrainPicker } from "../../../components/datetime/PeriodGrainPicker";
import { APP_TIME_ZONE } from "../../../lib/datetime";
import { monthRange } from "../../../lib/period";
import { REPORT_GRAINS, type ReportGrain, type ReportPeriod, periodLabel } from "../period";

// THE PERIOD (accepted as drawn in #449): the account report's grain switch narrowed to Bulanan · Tahunan
// (PeriodGrainPicker — the same control, its labels and icons), then the month or year itself.
//
// The month (or year) is picked on the app's own calendar — Chakra's DatePicker, the one DatePicker.tsx wraps — opened
// straight at its MONTH grid (or its YEAR grid) and stopping there: a period is a whole month, so there is no day to
// pick. Nothing after this month can be picked; the page opens on this month (the decision's *this month first*).
export function PeriodPicker({
  period,
  thisMonth,
  onChange,
}: {
  period: ReportPeriod;
  /** `yyyy-mm` — the latest month there is. */
  thisMonth: string;
  onChange: (next: ReportPeriod) => void;
}) {
  const { t, i18n } = useTranslation();
  const grain = period.grain;
  const first = grain === "year" ? `${period.key}-01-01` : `${period.key}-01`;

  const switchGrain = (next: ReportGrain) => {
    if (next === grain) return;
    // A year opens on the year of the month shown; a month on that year's December — or this month, in this year.
    if (next === "year") onChange({ grain: "year", key: period.key.slice(0, 4) });
    else onChange({ grain: "month", key: period.key === thisMonth.slice(0, 4) ? thisMonth : `${period.key}-12` });
  };

  return (
    <HStack gap="2" wrap="wrap">
      <PeriodGrainPicker
        value={grain}
        grains={REPORT_GRAINS}
        onChange={(next) => switchGrain(next as ReportGrain)}
        testId="financial-report-grain"
      />
      <ChakraDatePicker.Root
        // A fresh calendar per grain — its first view and its floor are set when it mounts.
        key={grain}
        // Beside the switch, not a form row's full width.
        w="auto"
        locale={i18n.language === "id" ? "id-ID" : "en-US"}
        timeZone={APP_TIME_ZONE}
        defaultView={grain}
        minView={grain}
        maxView="year"
        positioning={{ placement: "bottom-start" }}
        value={[parseDate(first)]}
        max={parseDate(monthRange(thisMonth).to)}
        onValueChange={(e) => {
          const picked = e.value[0]?.toString();
          if (!picked) return;
          onChange(grain === "year" ? { grain, key: picked.slice(0, 4) } : { grain, key: picked.slice(0, 7) });
        }}
      >
        <ChakraDatePicker.Control>
          <ChakraDatePicker.Trigger asChild>
            <Button
              type="button"
              variant="outline"
              // The trigger recipe is sized like an icon (24px wide): this one holds the period's name, as DatePicker's does.
              w="auto"
              minW="40"
              aria-label={t(grain === "year" ? "financialReport.period.pickYear" : "financialReport.period.pickMonth")}
              data-testid="financial-report-period"
            >
              <Icon as={CalendarDays} boxSize="4" color="fg.muted" flexShrink="0" />
              <Span>{periodLabel(period)}</Span>
            </Button>
          </ChakraDatePicker.Trigger>
        </ChakraDatePicker.Control>
        <Portal>
          <ChakraDatePicker.Positioner>
            <ChakraDatePicker.Content data-testid="financial-report-period-content">
              {grain === "month" && (
                <ChakraDatePicker.View view="month">
                  <ChakraDatePicker.Header />
                  <ChakraDatePicker.MonthTable />
                </ChakraDatePicker.View>
              )}
              <ChakraDatePicker.View view="year">
                <ChakraDatePicker.Header />
                <ChakraDatePicker.YearTable />
              </ChakraDatePicker.View>
            </ChakraDatePicker.Content>
          </ChakraDatePicker.Positioner>
        </Portal>
      </ChakraDatePicker.Root>
    </HStack>
  );
}
