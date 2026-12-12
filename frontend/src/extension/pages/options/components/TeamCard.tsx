import { Box, Card, Separator, Spinner, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { TeamItem } from "../../../../components/entity/TeamItem";
import { useTeam } from "../../../../features/team/TeamContext";

// TEAM — the extension's current team, as the toolbar popup showed it (the-icon-opens-the-panel-and-settings-is-the-
// extensions-page): the team the panel's pickers send to, kept in the extension's localStorage (team.tsx) and picked in
// the panel's Kirim card. Shown, not picked, here. Signed in only — inside the extension's team provider.
export function TeamCard() {
  const { t } = useTranslation();
  const { current, ready } = useTeam();

  return (
    <Card.Root variant="outline" w="full" data-testid="swx-settings-team">
      <Card.Header>
        <Card.Title>{t("swx:settings.team.title")}</Card.Title>
        <Separator mt="card" />
      </Card.Header>

      <Card.Body>
        {!ready ? (
          <Spinner size="sm" data-testid="swx-settings-team-loading" />
        ) : current ? (
          <Box data-testid="swx-settings-team-current">
            <TeamItem team={current} />
          </Box>
        ) : (
          <Text fontSize="sm" color="fg.muted" data-testid="swx-settings-no-team">
            {t("swx:settings.team.none")}
          </Text>
        )}
      </Card.Body>
    </Card.Root>
  );
}
