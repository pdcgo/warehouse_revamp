// Which team each uploaded document was SHARED with in this story (document_service's ShareDocument) — kept apart from
// stubTransport so a domain stub can read it without importing the transport that imports it.
export const documentShares: { documentId: string; withTeamId: bigint }[] = [];

export const isSharedWith = (documentId: string, teamId: bigint) =>
  documentShares.some((s) => s.documentId === documentId && s.withTeamId === teamId);
