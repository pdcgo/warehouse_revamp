import { useTranslation } from "react-i18next";
import { Badge, Button, DatePicker as ChakraDatePicker, HStack, Icon, Portal, Span, Text, parseDate } from "@chakra-ui/react";
import { CalendarDays } from "lucide-react";

import { PeriodGrainPicker } from "../../../components/datetime/PeriodGrainPicker";
import { APP_TIME_ZONE } from "../../../lib/datetime";
import { monthRange } from "../../../lib/period";
import { REPORT_GRAINS, type ReportGrain, type ReportPeriod, periodLabel, switchedPeriod } from "../period";

// THE PERIOD (accepted as drawn in #449; Harian added by harian-is-a-period-beside-bulanan-and-tahunan, drawn in #454):
// the account report's grain switch, Harian · Bulanan · Tahunan (PeriodGrainPicker — the same control, its labels and
// icons), then the day, month or year itself.
//
// It is picked on the app's own calendar — Chakra's DatePicker, the one DatePicker.tsx wraps — opened straight at its
// DAY grid on Harian, its MONTH grid on Bulanan, its YEAR grid on Tahunan, and stopping there. Nothing after today (a
// day) or this month (a month, a year) can be picked; today is underlined as every calendar of the app marks it and
// named *berjalan* under the grid and on the button. The page opens on this month (the decision's *this month first*).
export function PeriodPicker({
  period,
  thisMonth,
  today,
  onChange,
}: {
  period: ReportPeriod;
  /** `yyyy-mm` — the latest month there is. */
  thisMonth: string;
  /** Today in Jakarta, `yyyy-mm-dd` — the latest day there is, still running. */
  today: string;
  onChange: (next: ReportPeriod) => void;
}) {
  const { t, i18n } = useTranslation();
  const grain = period.grain;
  const first = grain === "day" ? period.key : grain === "year" ? `${period.key}-01-01` : `${period.key}-01`;
  const running = grain === "day" && period.key === today;

  const switchGrain = (next: ReportGrain) => {
    if (next === grain) return;
    // A year opens on the year of the month shown; a month on that year's December — or this month, in this year. A day
    // on today in this month (this year), else on the month's (the year's) last day (period.ts switchedPeriod).
    onChange(switchedPeriod(period, next, thisMonth, today));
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
        // A day: nothing after today. A month or a year: nothing after this month.
        max={parseDate(grain === "day" ? today : monthRange(thisMonth).to)}
        onValueChange={(e) => {
          const picked = e.value[0]?.toString();
          if (!picked) return;
          onChange(
            grain === "year"
              ? { grain, key: picked.slice(0, 4) }
              : grain === "day"
                ? { grain, key: picked.slice(0, 10) }
                : { grain, key: picked.slice(0, 7) },
          );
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
              aria-label={t(
                grain === "year"
                  ? "financialReport.period.pickYear"
                  : grain === "day"
                    ? "financialReport.period.pickDay"
                    : "financialReport.period.pickMonth",
              )}
              data-testid="financial-report-period"
            >
              <Icon as={CalendarDays} boxSize="4" color="fg.muted" flexShrink="0" />
              <Span>{periodLabel(period)}</Span>
              {running && (
                <Badge colorPalette="info" variant="subtle" size="sm" data-testid="financial-report-period-running">
                  {t("financialReport.period.running")}
                </Badge>
              )}
            </Button>
          </ChakraDatePicker.Trigger>
        </ChakraDatePicker.Control>
        <Portal>
          <ChakraDatePicker.Positioner>
            <ChakraDatePicker.Content data-testid="financial-report-period-content">
              {grain === "day" && (
                <ChakraDatePicker.View view="day" data-testid="financial-report-period-days">
                  <ChakraDatePicker.Header />
                  <ChakraDatePicker.DayTable />
                  <Text fontSize="xs" color="fg.muted" pt="1" data-testid="financial-report-period-today">
                    {t("financialReport.period.todayRunning", { day: periodLabel({ grain: "day", key: today }) })}
                  </Text>
                </ChakraDatePicker.View>
              )}
              {grain !== "year" && (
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
