import { useMemo } from "react";
import { Portal, Select, Text, createListCollection } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { TeamSelect } from "../../../../components/teams/TeamSelect";
import { useTeam } from "../../../../features/team/TeamContext";
import { Role } from "../../../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../../../gen/warehouse/team/v1/team_pb";
import { useChooseExtensionTeam } from "../../../team";

/** Who may push a draft — OrderDraftPushRequest's request_policy (order_draft.proto). */
export const PUSH_ROLES: readonly Role[] = [
  Role.ROOT,
  Role.ADMINISTRATOR,
  Role.SELLING_OWNER,
  Role.SELLING_ADMIN,
  Role.SELLING_CS,
];

/** The team a draft goes to: the extension's current team when it is a selling team the person may push in, else 0n. */
export function usePushTeam(): bigint {
  const { current } = useTeam();

  return current && current.teamType === TeamType.SELLING && PUSH_ROLES.includes(current.role) ? current.teamId : 0n;
}

// THE TEAM PICKER of the Send To card — it picks the EXTENSION'S current team (remembered for the settings page too).
//
// A member picks among their own selling teams where they may push (a plain list: a person's memberships). Root and
// the Administrator reach every selling team (the-switcher-offers-every-team), so for them it is the app's one team
// picker, TeamSelect narrowed to selling teams — as the order form's root-team picker is.
export function TeamField({ disabled }: { disabled?: boolean }) {
  const { t } = useTranslation();
  const { teams, platformRole } = useTeam();
  const choose = useChooseExtensionTeam();
  const value = usePushTeam();

  const options = useMemo(
    () =>
      createListCollection({
        items: teams.filter((team) => team.teamType === TeamType.SELLING && PUSH_ROLES.includes(team.role)),
        itemToString: (team) => team.teamName,
        itemToValue: (team) => team.teamId.toString(),
      }),
    [teams],
  );

  if (platformRole !== undefined) {
    return (
      <TeamSelect
        teamType={TeamType.SELLING}
        value={value}
        placeholder={t("swx:panel.send.pickTeam")}
        showType={false}
        disabled={disabled}
        onChange={(teamId) => {
          if (teamId > 0n) choose(teamId);
        }}
      />
    );
  }

  if (options.items.length === 0) {
    return (
      <Text fontSize="sm" color="fg.muted" data-testid="swx-send-no-team">
        {t("swx:panel.send.noTeam")}
      </Text>
    );
  }

  return (
    <Select.Root
      collection={options}
      value={value > 0n ? [value.toString()] : []}
      disabled={disabled}
      onValueChange={(e) => {
        const picked = e.value[0];
        if (picked) choose(BigInt(picked));
      }}
      data-testid="swx-send-team"
    >
      <Select.HiddenSelect />
      <Select.Control>
        <Select.Trigger data-testid="swx-send-team-trigger">
          <Select.ValueText placeholder={t("swx:panel.send.pickTeam")} />
        </Select.Trigger>
        <Select.IndicatorGroup>
          <Select.Indicator />
        </Select.IndicatorGroup>
      </Select.Control>
      <Portal>
        <Select.Positioner>
          <Select.Content>
            {options.items.map((team) => (
              <Select.Item item={team} key={team.teamId.toString()} data-testid={`swx-send-team-option-${team.teamId}`}>
                {team.teamName}
                <Select.ItemIndicator />
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Positioner>
      </Portal>
    </Select.Root>
  );
}
