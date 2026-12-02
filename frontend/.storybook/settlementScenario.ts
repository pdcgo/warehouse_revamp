// THE ORDER PAGE'S SETTLEMENT READ as Storybook's stub hears it (backlog #186, root-manages-every-teams-orders-from-the-root-team).
//
// stubTransport.ts's `orderSettlementDetail` records here every read it is asked — which team, which order — so a story
// can prove WHO the page asked as: from the root team, the order's own selling team, never the root team (1). It answers
// the way settlement does (`settlement_detail.go`): NotFound for an order with no account, permission_denied for an
// account of another team than the one named — the root team's own id included. `refuseRead` refuses every read the
// same way, for the story that pins how a refusal reads (an error, never *Not settled yet*).
//
// Reset per story from preview.tsx's beforeEach.

/** One OrderSettlementDetail the stub was asked. */
export interface SettlementRead {
  teamId: bigint;
  orderId: bigint;
}

export const settlementScenario = {
  /** Every OrderSettlementDetail asked since the story began, oldest first. */
  reads: [] as SettlementRead[],
  /** Refuse every read with permission_denied — another team's account, as the real service says it. */
  refuseRead: false,
};

export function resetSettlementScenario() {
  settlementScenario.reads = [];
  settlementScenario.refuseRead = false;
}
