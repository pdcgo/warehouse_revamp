import { useState } from "react";
import type { FormEvent } from "react";
import { Alert, Box, Button, Grid, Spinner, Stack, Text } from "@chakra-ui/react";
import { CalendarX, Clock } from "lucide-react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import { ClosuresEditor } from "../../../features/warehouse/ClosuresEditor";
import { hoursAreSet } from "../../../features/warehouse/hours";
import { useSaveWarehouseProfile, useWarehouseInfo } from "../../../features/warehouse/queries";
import { WarehouseLocationField } from "../../../features/warehouse/WarehouseLocationField";
import { WeeklyHoursEditor, dayHoursFromWeek, weekFromDayHours } from "../../../features/warehouse/WeeklyHoursEditor";
import type { WeekHours } from "../../../features/warehouse/WeeklyHoursEditor";
import { useSeedOnce } from "../../../lib/useSeedOnce";
import { FoldSection, READABLE_FIELD_MAX_W, SAVE_AT_THE_RIGHT } from "../../../components/chrome/FoldSection";
import { settingsFold } from "./settingsFolds";

// THE WEEKLY GRIDS SIT SIDE BY SIDE WHERE BOTH FIT WHOLE, one under the other where they do not
// (settings-is-full-width-sections-that-fold): a column is never narrower than one grid's widest row — a day, its switch
// and both times, measured at 445px in English and 468px in Indonesian (*Buka*, *sampai*) — so a grid is never squeezed
// beside the other. Two need 2 × 472 + 16px = 960px inside the card: side by side on a 1440 screen beside the sidebar (a
// 1142px canvas, 1092px inside the card), one under the other on a 1280 screen (982px, 932px inside). A phone's grid
// wraps its own rows (WeeklyHoursEditor), so there the column is simply the card's width.
const WEEK_GRID_MIN_W = "29.5rem";

// THE WAREHOUSE SETS ITS OWN HOURS (the-warehouse-sets-its-own-hours-in-settings) — its receiving hours, its operating
// hours, its location and its closures, on its own Settings, for its Owner and Admin (the page mounts this only for a
// role WarehouseInfoUpdate takes — lib/roles.ts `editsWarehouseProfile`). The editors are the ones root's Teams → Edit
// warehouse uses (features/warehouse/), and both pages save the same profile.
//
// While the receiving hours are NOT SET — no profile, or a week that opens on no day — the card says so first: the
// order form shows no closed warning for a warehouse with no hours (a-warehouse-with-no-hours-is-not-closed), so the
// prompt is how its owner learns there is something to set. It reads the SAVED profile, never the fields being typed:
// a save re-reads the profile (useSaveWarehouseProfile), and the prompt goes once the hours are stored.
//
// ONE read of the profile (WarehouseInfoDetail, the shared `useWarehouseInfo` entry) feeds the form, the prompt and the
// closures list. The form is seeded ONCE (useSeedOnce): a closure added below, or this card's own save, re-reads the
// profile, and that answer never overwrites what somebody is typing.
export function WarehouseHoursCard({ teamId }: { teamId: bigint }) {
  const { t } = useTranslation();
  const info = useWarehouseInfo({ warehouseId: teamId });
  const save = useSaveWarehouseProfile();

  const [location, setLocation] = useState("");
  const [operating, setOperating] = useState<WeekHours>(weekFromDayHours(undefined));
  const [receiving, setReceiving] = useState<WeekHours>(weekFromDayHours(undefined));
  const [error, setError] = useState("");

  const seeded = useSeedOnce(teamId.toString(), info.isFetchedAfterMount, () => {
    if (info.isError) {
      setError(rpcError(info.error));
      return;
    }

    setLocation(info.data?.location ?? "");
    setOperating(weekFromDayHours(info.data?.operatingHours));
    setReceiving(weekFromDayHours(info.data?.receivingHours));
  });

  const notSet = info.isSuccess && !hoursAreSet(info.data?.receivingHours);

  async function submit(event: FormEvent) {
    event.preventDefault();

    setError("");

    try {
      await save.mutateAsync({
        teamId,
        operatingHours: dayHoursFromWeek(operating),
        receivingHours: dayHoursFromWeek(receiving),
        location,
      });

      toaster.create({ type: "success", title: t("account.warehouseHours.saved") });
    } catch (err) {
      setError(rpcError(err));
    }
  }

  return (
    <>
      <FoldSection
        {...settingsFold("hours")}
        icon={Clock}
        title={t("account.warehouseHours.title")}
        testId="settings-warehouse-hours"
      >
        <form onSubmit={submit}>
          <Stack gap="card">
            <Text color="fg.muted" fontSize="xs">
              {t("account.warehouseHours.hint")}
            </Text>

            {notSet && (
              <Alert.Root status="info" data-testid="settings-warehouse-hours-prompt">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{t("account.warehouseHours.promptTitle")}</Alert.Title>
                  <Alert.Description>{t("account.warehouseHours.promptBody")}</Alert.Description>
                </Alert.Content>
              </Alert.Root>
            )}

            {error && (
              <Text color="error.fg" fontSize="sm" data-testid="settings-warehouse-hours-error">
                {error}
              </Text>
            )}

            {!seeded ? (
              <Spinner colorPalette="brand" data-testid="settings-warehouse-hours-loading" />
            ) : (
              <>
                <Box maxW={READABLE_FIELD_MAX_W}>
                  <WarehouseLocationField
                    value={location}
                    onChange={setLocation}
                    disabled={save.isPending}
                    testId="settings-warehouse-location"
                  />
                </Box>

                <Grid
                  templateColumns={{
                    base: "minmax(0, 1fr)",
                    md: `repeat(auto-fit, minmax(min(100%, ${WEEK_GRID_MIN_W}), 1fr))`,
                  }}
                  columnGap="section"
                  rowGap="section"
                  alignItems="start"
                  data-testid="settings-warehouse-hours-grids"
                >
                  <WeeklyHoursEditor
                    label={t("teams.operatingHours")}
                    value={operating}
                    onChange={setOperating}
                    testId="operating-hours"
                  />

                  <WeeklyHoursEditor
                    label={t("teams.receivingHours")}
                    value={receiving}
                    onChange={setReceiving}
                    testId="receiving-hours"
                  />
                </Grid>

                <Button
                  type="submit"
                  colorPalette="brand"
                  {...SAVE_AT_THE_RIGHT}
                  loading={save.isPending}
                  data-testid="settings-warehouse-hours-save"
                >
                  {t("account.save")}
                </Button>
              </>
            )}
          </Stack>
        </form>
      </FoldSection>

      {/* One-off closures, each saved on its own — the very list Edit warehouse shows (a-warehouse-records-its-holidays),
          drawn from the same read of the profile. A section of its own, *Hari Tutup*, that folds on its own; the editor
          is drawn `bare` inside it (no second card, no second title). */}
      <FoldSection
        {...settingsFold("closures")}
        icon={CalendarX}
        title={t("warehouseHours.closuresTitle")}
        testId="warehouse-closures"
      >
        {/* Kept to 48rem, as the fee's fields are: the reason field and a closure's delete stay near what they belong to,
            never stretched across a full-width card. */}
        <Box maxW="3xl">
          <ClosuresEditor bare warehouseId={teamId} closures={info.data?.closures ?? []} />
        </Box>
      </FoldSection>
    </>
  );
}
