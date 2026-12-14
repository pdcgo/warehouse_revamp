import { useState } from "react";
import { Box, Button, Flex, Heading, Icon, Stack, StackSeparator, Text } from "@chakra-ui/react";
import { BellOff, CheckCheck, CircleAlert, List } from "lucide-react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../api/clients";
import { FilterChips } from "../../components/chrome/FilterChips";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { HeaderActions } from "../../components/chrome/HeaderActions";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { useNotificationFeed } from "../../features/notifications/NotificationFeed";
import { NotificationRow, openItem, useNow } from "../../features/notifications/NotificationRow";
import { PushPrompt } from "../../features/notifications/PushPrompt";
import { useNotificationPage } from "../../features/notifications/queries";
import type { NotificationShow } from "../../features/notifications/queries";
import { useTeam } from "../../features/team/TeamContext";
import { useIsMobile } from "../../layouts/shell";
import { enterStep } from "../../lib/motion";
import { oneOfCodec, useUrlState } from "../../lib/urlState";

const SHOW_CODEC = oneOfCodec<NotificationShow>(["all", "unread"]);

// NOTIFIKASI — the team's notifications as a page of their own (owner, *"make it have menu and remove the icon"*,
// notifications-open-from-a-menu-item-and-their-page): the sidebar's *Notifikasi* item opens it, and on a phone the
// More sheet's first line. It replaces the bell's 400 px panel of the latest 20.
//
//   Notifikasi                                          [✓✓ Tandai Semua Dibaca]
//   Kabar dari tim lain yang menyangkut tim ini, terbaru di atas.
//   ┌ (🔔) Aktifkan notifikasi …                               [Aktifkan] ┐   ← while push is off in this browser
//   (Semua) (Belum dibaca)
//   ┌──────────────────────────────────────────────────────────────────────┐
//   │ (📋) Gudang Pusat menerima restok Anda          Restok #102 · 4 mnt  • │   ← unread: tinted, the dot
//   │ (⇄)  Gudang Cabang menerima transfer stok Anda  Transfer #57 · kemarin │
//   └──────────────────────────────────────────────────────────────────────┘
//                                                             ‹ 1 2 3 ›
//
//   | part               | where it comes from                                                                  |
//   | ------------------ | ------------------------------------------------------------------------------------ |
//   | the rows           | `useNotificationPage` — NotificationList, a page at a time, the chip as `unread_only` |
//   | Tandai Semua       | the shell's feed (`markAllRead`) — every item the team has now, for this person       |
//   | a tap              | the shell's feed: an unread one marked read, its record opened (`openItem`)           |
//   | the push row       | the shell's feed (`push`) — Aktifkan, the blocked how-to, the iPhone's hint           |
//
// The chip lives in the URL (a-lists-filters-live-in-the-url); the page and its size do not.
export function NotificationsPage() {
  const { t } = useTranslation();
  const { current } = useTeam();
  const feed = useNotificationFeed();
  const mobile = useIsMobile();
  const now = useNow(60_000);

  const [show, setShow] = useUrlState<NotificationShow>("show", "all", SHOW_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const teamId = current?.teamId;
  const list = useNotificationPage(teamId, show, page, pageSize);
  const items = list.data?.items ?? [];
  const error = list.isError ? rpcError(list.error) : "";

  const pick = (next: NotificationShow) => {
    setShow(next);
    setPage(1);
  };

  return (
    <Stack gap="section" data-testid="notifications-page">
      <Flex align="flex-start" justify="space-between" gap="3" {...enterStep(0)}>
        <Stack gap="1" minW="0">
          <Heading size="md" data-testid="notifications-heading">
            {t("notification.title")}
          </Heading>
          {!mobile && (
            <Text fontSize="sm" color="fg.muted">
              {t("notification.page.subtitle")}
            </Text>
          )}
        </Stack>
        {feed && (
          <HeaderActions
            menuLabel={t("notification.page.actions")}
            actions={[
              {
                id: "mark-all-read",
                label: t("notification.markAllRead"),
                icon: CheckCheck,
                // Nothing unread: nothing to mark.
                disabled: feed.unread === 0,
                testId: "notifications-mark-all-read",
                onClick: feed.markAllRead,
              },
            ]}
          />
        )}
      </Flex>

      {/* While push is off in this browser: Aktifkan notifikasi, the how-to, or the iPhone's hint — the page's top. */}
      {feed && (
        <Box {...enterStep(1)} _empty={{ display: "none" }}>
          <PushPrompt feed={feed} framed />
        </Box>
      )}

      <Box {...enterStep(2)}>
        <FilterChips
          value={show}
          onChange={pick}
          all="all"
          allLabel={t("notification.page.all")}
          options={[{ value: "unread", label: t("notification.unread") }]}
          ariaLabel={t("notification.page.show")}
          testId="notifications-show"
        />
      </Box>

      <Stack gap="section" {...enterStep(3)}>
        {/* A re-read that failed while rows are on screen: they stay, and the line says why. With none, the empty
            state below says it — never "nothing here". */}
        {error && items.length > 0 && (
          <Text color="error.fg" fontSize="sm" data-testid="notifications-error">
            {error}
          </Text>
        )}

        {list.isPending ? (
          // The first load shows the list's shape (motion-is-small-quick-and-shared).
          <ListSkeleton rows={5} testId="notifications-loading" />
        ) : items.length === 0 ? (
          error ? (
            <EmptyHint icon={CircleAlert} title={t("notification.loadFailed")} description={error} testId="notifications-error" />
          ) : show === "unread" ? (
            <EmptyHint
              icon={CheckCheck}
              title={t("notification.page.unreadEmptyTitle")}
              description={t("notification.page.unreadEmptyHint")}
              action={
                <Button variant="outline" onClick={() => pick("all")} data-testid="notifications-show-all-button">
                  <Icon as={List} boxSize="4" />
                  {t("notification.page.showAll")}
                </Button>
              }
              testId="notifications-empty"
            />
          ) : (
            <EmptyHint icon={BellOff} title={t("notification.emptyTitle")} description={t("notification.emptyHint")} testId="notifications-empty" />
          )
        ) : (
          // A re-read (a page turn, a chip, after a mark) keeps the rows on screen — and says it is reading.
          <RefreshOverlay busy={list.isFetching && !list.isPending}>
            <Stack
              gap="0"
              separator={<StackSeparator />}
              borderWidth="1px"
              borderColor="border"
              rounded="l3"
              overflow="hidden"
              bg="bg.panel"
              data-testid="notifications-list"
            >
              {items.map((item) => (
                <NotificationRow
                  key={item.id}
                  item={item}
                  now={now}
                  roomy={mobile}
                  wide={!mobile}
                  onOpen={(e) => {
                    if (feed) {
                      openItem(feed, item, e);
                    }
                  }}
                />
              ))}
            </Stack>
          </RefreshOverlay>
        )}

        <GrowingPager
          page={page}
          onPageChange={setPage}
          hasNext={list.data?.hasNext}
          resetKey={`${show}:${pageSize}`}
          pageSize={pageSize}
          pageSizeOptions={[10, 20, 50]}
          onPageSizeChange={(n) => {
            setPageSize(n);
            setPage(1);
          }}
          testId="notifications-pager"
        />
      </Stack>
    </Stack>
  );
}
