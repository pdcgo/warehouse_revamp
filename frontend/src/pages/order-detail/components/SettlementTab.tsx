import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Stack, Text } from "@chakra-ui/react";
import { Code, ConnectError } from "@connectrpc/connect";

import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { canWrite, useTeam } from "../../../features/team/TeamContext";
import { actingTeamFor } from "../../../features/orders/actingTeam";
import { rpcError } from "../../../api/clients";
import { useOrderSettlement, usePostSettlementEntry } from "../../../features/settlement/queries";
import { OrderLedgerPanel } from "../../order-settlement/components/OrderLedgerPanel";
import type { EntryDraft } from "../../../features/settlement/AddEntryDialog";
import type { PostingRole, SettlementEntry } from "../../order-settlement/model";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";

// THE SETTLEMENT LEDGER IN ITS REAL SEAT — a third tab on the order detail page.
//
// `order-detail-manages-the-ledger` put it here rather than on a screen of its own: the ledger is a
// property OF an order, and the person adding a row is looking at that order. The `/settlement` list
// answers a different question — *which orders lost the most* — and links back here.
//
// ⚠ This is where the fields settlement cannot know are filled in. The service never learns the
// marketplace reference or the order's goods_cost (HARD RULE 3), so both are handed down from the order
// this tab is mounted on — which already holds them.
//
// ⚠ FROM THE ROOT TEAM IT READS AND POSTS AS THE ORDER'S OWN SELLING TEAM (root-manages-every-teams-orders-from-the-root-team,
// backlog #186) — `actingTeamFor`, the one helper every order action goes through. Settlement checks that the ACCOUNT is
// the named team's (`settlement_detail.go`), so the root team's own id was refused, and the refusal read as *Not settled
// yet*. The server lets Root and the Administrator in by the root-team bypass and stamps the post as an override
// (`settlement_v1/settlement_root_team_test.go`). Inside a team it is the reader's own team, as before.

/** Whether the read's failure is settlement's NotFound — an order never settled, a real answer rather than a failure. */
function isNeverSettled(err: unknown): boolean {
  return err instanceof ConnectError && err.code === Code.NotFound;
}

/** The write set, mapped to the prototype's role union. */
function postingRoleOf(role: Role | undefined): PostingRole | undefined {
  switch (role) {
    case Role.ROOT:
      return "root";
    case Role.ADMINISTRATOR:
      return "admin";
    case Role.SELLING_OWNER:
      return "team_owner";
    case Role.SELLING_ADMIN:
      return "team_admin";
    case Role.SELLING_CS:
      return "customer_service";
    default:
      // Everybody else reads and never writes. Returning undefined means the panel renders without
      // a form at all, rather than with a disabled one nobody can explain.
      return undefined;
  }
}

export interface SettlementTabProps {
  orderId: bigint;
  shopId: bigint;
  /** The order's own selling team — from the root team the ledger is read and posted as it (`actingTeamFor`). */
  orderTeamId: bigint;
  /**
   * What settlement cannot know, from the order this tab sits on.
   *
   * ⚠ Only these TWO, not the four the list screen needs: the panel shows a running ledger, and the
   * shop and team names appear nowhere on it. Passing them would be props nothing reads.
   */
  orderRef: string;
  /**
   * The page's own "total sistem" — what the order cost, everything included — for the panel's two
   * margins. Undefined when the page does not know it; the margins then stay off.
   */
  totalBeli?: number;
  /**
   * What the buyer paid — the order's `platform_total` — when the order carries the marketplace's breakdown, for the
   * Harga jual card's *Dibayar pembeli* line (`OrderLedgerPanel`'s `buyerPaid`, #498). Undefined: today's card.
   */
  buyerPaid?: number;
  /** Drop the panel's own card — the host is already one. See `OrderLedgerPanel`. */
  bare?: boolean;
}

export function SettlementTab({
  orderId,
  shopId,
  orderRef,
  orderTeamId,
  totalBeli,
  buyerPaid,
  bare = false,
}: SettlementTabProps) {
  const { t } = useTranslation();
  const { current } = useTeam();
  // The team the ledger is read and posted AS: the reader's — or, from the root team, the order's selling team.
  const teamId = actingTeamFor(current, { teamId: orderTeamId });
  // Root and the Administrator in the root team post as `root` / `admin`: every type the team's owner may post.
  const role = postingRoleOf(current?.role);

  const query = useOrderSettlement({
    teamId,
    orderId,
    known: { orderRef },
  });

  const post = usePostSettlementEntry(teamId);

  const addEntry = useCallback(
    (draft: EntryDraft) => {
      post.mutate({
        orderId,
        shopId,
        settlementType: draft.settlementType,
        sourceType: "manual",
        change: draft.change,
        occurredOn: draft.occurredOn,
        // ⚠ THE KEY IS THE CALLER'S, and settlement invents nothing. A person's row is keyed by the
        // moment they submitted, so a double-submit of one form is absorbed while two genuinely
        // separate entries of the same amount stay two rows.
        uniqueId: `manual-${Date.now()}`,
        note: draft.note,
      });
    },
    [post, orderId, shopId],
  );

  const reverse = useCallback(
    (entry: SettlementEntry) => {
      post.mutate({
        orderId,
        shopId,
        settlementType: entry.settlementType,
        sourceType: "manual",
        // A CORRECTION IS A NEW ROW: the exact opposite amount, pointing back at what it undoes.
        change: -entry.change,
        occurredOn: entry.occurredOn,
        uniqueId: `reverse-${entry.id}`,
        reversesId: BigInt(entry.id),
        note: `reverses #${entry.id}`,
      });
    },
    [post, orderId, shopId],
  );

  if (query.isPending) {
    return <ListSkeleton rows={3} testId="settlement-loading" />;
  }

  // ⚠ A REFUSAL IS NOT "NOT SETTLED". Only NotFound means the order has no account; any other failure — another team's
  // account (permission_denied), the server unreachable — says so, or a settled order would read as never settled.
  if (query.isError && !isNeverSettled(query.error)) {
    return (
      <Alert.Root status="error" data-testid="settlement-read-error">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{t("orderDetail.settlement.readFailed")}</Alert.Title>
          <Alert.Description>
            <Text data-testid="settlement-read-error-reason">{rpcError(query.error)}</Text>
          </Alert.Description>
        </Alert.Content>
      </Alert.Root>
    );
  }

  // ⚠ NEVER SETTLED IS NOT SETTLED TO ZERO. The service returns NotFound rather than a zeroed row,
  // and this says so plainly — a 0/0 panel would read as a completed settlement nobody performed.
  if (!query.data) {
    return (
      <Alert.Root status="info" data-testid="settlement-absent">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Not settled yet</Alert.Title>
          <Alert.Description>
            No settlement has been recorded for this order. The account opens when the marketplace
            total is posted.
          </Alert.Description>
        </Alert.Content>
      </Alert.Root>
    );
  }

  return (
    <Stack gap="section">
      {post.isError ? (
        <Alert.Root status="error" data-testid="settlement-post-error">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>That entry was not recorded</Alert.Title>
            <Alert.Description>
              <Text>{String(post.error)}</Text>
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
      ) : null}

      <OrderLedgerPanel
        settlement={query.data}
        canPost={role !== undefined && canWrite(current)}
        role={role}
        onAddEntry={addEntry}
        onReverse={reverse}
        bare={bare}
        totalBeli={totalBeli}
        buyerPaid={buyerPaid}
      />
    </Stack>
  );
}
