import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Box, Button, Field, Flex, Heading, Input, Stack, Text } from "@chakra-ui/react";
import { Truck, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { rpcError } from "../../api/clients";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useUpdateTeam, useSaveTeamInfo, useTeamDetail } from "../../features/teams/queries";
import { TeamPicture } from "./components/TeamPicture";
import { ReturnWarehouseCard } from "./components/ReturnWarehouseCard";
import { WarehouseFeeCard } from "./components/WarehouseFeeCard";
import { WarehouseHoursCard } from "./components/WarehouseHoursCard";
import { TeamAgentsCard } from "./components/TeamAgentsCard";
// The team code (#150) — a selling team's code, its edit and the confirm of what follows.
import { TeamCodeCard } from "./components/TeamCodeCard";
// Every card is a section that folds from its title (settings-is-full-width-sections-that-fold).
import { FoldSection, READABLE_FIELD_MAX_W, SAVE_AT_THE_RIGHT } from "../../components/chrome/FoldSection";
import { settingsFold } from "./components/settingsFolds";
import { toaster } from "../../components/feedback/Toaster";
import { canOverseeTeamAgents, editsWarehouseProfile, isTeamManager } from "../../lib/roles";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";

// SettingsPage (#44) lets a team manager change the CURRENT team's picture and name.
//
// Everything here is SCOPED to the current team — team_id rides in each request body (the backend
// (use_scope) reads it there, never a header). The manager gate below is UX only; the access
// interceptor is the real boundary.
export function SettingsPage() {
  const { t } = useTranslation();
  const { current, refresh } = useTeam();
  const updateTeam = useUpdateTeam();
  const saveTeamInfo = useSaveTeamInfo();

  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  // The warehouse this SELLING team ships from by default (#145). 0 = not configured.
  const [defaultWarehouse, setDefaultWarehouse] = useState<bigint>(0n);

  // canWrite first: a monitor's role is the screen role, which alone would offer the Owner's edits.
  const canEdit = canWrite(current) && isTeamManager(current?.role);

  // Keep the name field in sync with whichever team is current.
  useEffect(() => {
    setName(current?.teamName ?? "");
  }, [current?.teamId, current?.teamName]);

  // The default warehouse lives on the team INFO, which the switcher does not carry — so it is read
  // here, per team.
  const teamId = current?.teamId;

  // Read through the same hook the team detail page and the contact dialog use, so a save from any
  // of them moves all three.
  const detail = useTeamDetail({ teamId: teamId ?? 0n, enabled: teamId !== undefined });
  const savedWarehouse = detail.data?.info?.defaultWarehouseId;

  // Seed the picker from the server, and RE-seed when the team changes. Keyed on the saved value
  // rather than the whole record: a refetch that returns an identical setting must not yank the
  // picker back while somebody is choosing a different one.
  useEffect(() => {
    setDefaultWarehouse(savedWarehouse ?? 0n);
  }, [savedWarehouse, teamId]);

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("account.settings")}</Heading>
        <Text color="fg.muted" data-testid="settings-no-team">
          {t("account.selectTeamToManage")}
        </Text>
      </Stack>
    );
  }

  async function saveDefaultWarehouse(event: FormEvent) {
    event.preventDefault();

    if (!current) return;

    setBusy(true);

    try {
      await saveTeamInfo.mutateAsync({
        teamId: current.teamId,
        // Sent explicitly, including 0: the field is `optional` on the wire, and a present zero is
        // how the contract says "clear it" (#145). Omitting it would mean "leave alone", so somebody
        // who cleared the picker would find their old default still there.
        //
        // The bank and contact fields are OMITTED for the mirror-image reason — absent leaves them
        // alone, and sending them empty here would wipe details this screen never showed.
        defaultWarehouseId: defaultWarehouse,
      });

      toaster.create({ type: "success", title: t("account.defaultWarehouseSaved") });
    } catch (err) {
      toaster.create({ type: "error", title: rpcError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function saveName(event: FormEvent) {
    event.preventDefault();

    if (!current) {
      return;
    }

    setBusy(true);

    try {
      // Only the name. `description` is omitted rather than sent empty — absent means leave alone,
      // and this screen has no description field to have gathered one from.
      await updateTeam.mutateAsync({ teamId: current.teamId, name });

      // Reflect the rename in the team switcher and everywhere else `current` is read.
      await refresh();

      toaster.create({ type: "success", title: t("account.teamNameUpdated") });
    } catch (err) {
      toaster.create({ type: "error", title: t("account.updateFailed"), description: rpcError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    // FULL WIDTH (settings-is-full-width-sections-that-fold): no cap on the page — the sections span the canvas, and each
    // keeps its own fields readable (READABLE_FIELD_MAX_W) rather than the page holding everything to one 512px column.
    <Stack gap="section">
      <Heading size="md">{t("account.settings")}</Heading>

      {/* PROFIL TIM — the picture and the name, once two cards (Foto Tim, Nama Tim), now one: the picture beside the name,
          stacked where both do not fit (a phone). The picture keeps its own upload; Simpan saves the name. */}
      <FoldSection {...settingsFold("profile")} icon={Users} title={t("account.teamProfile")} testId="settings-profile">
        <form onSubmit={saveName}>
          <Stack gap="card">
            <Flex gap="section" wrap="wrap" align="center">
              <Box flexShrink={0} maxW="full">
                <TeamPicture />
              </Box>

              <Field.Root flex="1" minW="min(100%, 15rem)" maxW={READABLE_FIELD_MAX_W}>
                <Field.Label>{t("account.name")}</Field.Label>
                <Input
                  value={name}
                  disabled={!canEdit || busy}
                  data-testid="settings-team-name"
                  onChange={(e) => setName(e.target.value)}
                />
              </Field.Root>
            </Flex>

            {!canEdit && (
              <Text color="fg.muted" fontSize="xs" data-testid="settings-name-hint">
                {t("account.onlyOwnerCanRename")}
              </Text>
            )}

            <Button
              type="submit"
              colorPalette="brand"
              {...SAVE_AT_THE_RIGHT}
              loading={busy}
              disabled={!canEdit}
              data-testid="save-team-name"
            >
              {t("account.save")}
            </Button>
          </Stack>
        </form>
      </FoldSection>

      {/* THE TEAM CODE (#150) — a selling team's code, its edit and the confirm of what follows
          (a-team-code-change-recomposes-its-product-codes, the-team-code-and-product-tags-prototype-is-accepted). */}
      <TeamCodeCard />

      {/* The default shipping warehouse (#145) — a SELLING team's setting only. A warehouse does not
          ship from a warehouse, so the card is absent rather than disabled for one. */}
      {current.teamType === TeamType.SELLING && (
        <FoldSection
          {...settingsFold("defaultWarehouse")}
          icon={Truck}
          title={t("account.defaultWarehouse")}
          testId="settings-default-warehouse"
        >
          <form onSubmit={saveDefaultWarehouse}>
            <Stack gap="card">
              <Text color="fg.muted" fontSize="xs">
                {t("account.defaultWarehouseHint")}
              </Text>

              <Field.Root maxW={READABLE_FIELD_MAX_W}>
                <Field.Label>{t("account.warehouse")}</Field.Label>
                <TeamSelect
                  value={defaultWarehouse === 0n ? undefined : defaultWarehouse}
                  teamType={TeamType.WAREHOUSE}
                  disabled={!canEdit || busy}
                  onChange={setDefaultWarehouse}
                />
              </Field.Root>

              <Button
                type="submit"
                colorPalette="brand"
                {...SAVE_AT_THE_RIGHT}
                loading={busy}
                disabled={!canEdit}
                data-testid="save-default-warehouse"
              >
                {t("account.save")}
              </Button>
            </Stack>
          </form>
        </FoldSection>
      )}

      {/* Where this team's returns are received — a SELLING team's setting, for the reason the card above is. */}
      {current.teamType === TeamType.SELLING && <ReturnWarehouseCard teamId={current.teamId} canEdit={canEdit} />}

      {/* What this warehouse charges per order (warehouse-prices-balance-records) — a WAREHOUSE's setting only. */}
      {current.teamType === TeamType.WAREHOUSE && <WarehouseFeeCard teamId={current.teamId} canEdit={canEdit} />}

      {/* The warehouse's hours, location and closures — the Edit warehouse page's editors, for the warehouse's Owner and
          Admin (the-warehouse-sets-its-own-hours-in-settings), with the set-your-hours prompt while none are set
          (a-warehouse-with-no-hours-is-not-closed). Absent, not disabled, for Staff and a monitor: the RPCs refuse them. */}
      {current.teamType === TeamType.WAREHOUSE && canWrite(current) && editsWarehouseProfile(current.role) && (
        <WarehouseHoursCard teamId={current.teamId} />
      )}

      {/* The AI agents reading this team, and whether CS and staff may connect one — the OWNER's, with Root and the
          Administrator (the-owner-decides-who-connects-an-agent). Absent, not disabled, for everyone else: the three RPCs
          behind it refuse them. */}
      {canOverseeTeamAgents(current.role) && canWrite(current) && <TeamAgentsCard teamId={current.teamId} />}
    </Stack>
  );
}
