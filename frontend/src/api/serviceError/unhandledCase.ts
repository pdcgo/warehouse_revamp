/**
 * The end of every reader's `switch`: TypeScript passes a case here only when the reader left one out, so a new proto
 * case fails the typecheck until it is said. At run time an app older than the server meets a case it does not know —
 * undefined, and rpcError shows the server's own text.
 */
export function unhandledCase(_case: never): undefined {
  return undefined;
}
