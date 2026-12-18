import { useMemo } from "react";
import { Code, ConnectError } from "@connectrpc/connect";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { restockClient } from "../../api/clients";
import { key, referenceQuery } from "../../api/queryClient";
import { rpcError } from "../../api/rpcError";
import { toaster } from "../../components/feedback/Toaster";
import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import type { RestockTag as WireTag } from "../../gen/warehouse/inventory/v1/restock_tag_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../team/TeamContext";
import type { CurrentTeam } from "../team/TeamContext";
import type { RestockTag, RestockTagType } from "./restockTags";
import { cleanTagName, sortTags, tagFromWire } from "./restockTags";

// THE RESTOCK TAGS' READS AND WRITES (backlog #87, live since the-restock-tags-prototype-is-accepted) — what the two lists'
// Tag filter and the two details' Tags box share. The RPCs are restockTags.ts's head; the rules are the server's, and
// the screens only offer what it would take.

/**
 * How much of the app-wide list a picker reads: one large first page (a list that grows with the data pages — HARD RULE
 * 9 — and a picker asks a large first page, as ShipmentChannelSelect does), filtered in the field.
 */
export const TAG_LIST_SIZE = 200;

// A picker feed (HARD RULE 10, `referenceQuery`): it LABELS the filter and the add box. Keyed under `restock`, so every
// restock write — a tag made, renamed or deleted included — makes it stale with the rest.
export function useRestockTagCatalogue(teamId: bigint | undefined) {
  return useQuery({
    queryKey: key.restock(teamId, { tagCatalogue: true }),
    ...referenceQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await restockClient.restockTagList({ teamId: teamId!, q: "", page: { page: 1, limit: TAG_LIST_SIZE } });

      return sortTags(res.tags.map(tagFromWire));
    },
  });
}

/** The admins' Kelola tag list — the same tags, each with how many restocks carry it, every team's. Read while open. */
export function useRestockTagUsage(enabled: boolean) {
  return useQuery({
    queryKey: key.restock(undefined, { tagUsage: true }),
    enabled,
    queryFn: async () => {
      const res = await restockClient.restockTagManageList({ q: "", page: { page: 1, limit: TAG_LIST_SIZE } });

      return new Map(res.tags.map((tag) => [tag.id.toString(), Number(tag.restockCount)]));
    },
  });
}

/** What a screen gets to draw and change a restock's tags with. */
export interface RestockTagsApi {
  /** The app-wide list, every team's, the system's first then by name — what the filter and the add box offer. */
  catalogue: RestockTag[];
  /** Root or the Administrator (custom-tags-are-shared-system-tags-are-the-admins-and-the-apps): may put a system tag on
   *  or take it off, and rename or delete any tag. */
  admin: boolean;
  /** May MAKE a system tag — an admin, and never from a selling or a warehouse team (owner, 2026-12-15: *"tag sistem
   *  tidak boleh dibuat oleh selling dan warehouse"*, a-system-tag-is-not-made-from-a-selling-or-warehouse-team): Root
   *  acting inside one is that team here. */
  createSystem: boolean;
  /** May tag a restock — anyone the screen lets write (every role but a monitor), on either side (`mayTagRestock`). */
  writable: boolean;
  /** Makes a tag — or answers the one that already carries the name (never a twin). Null when refused. */
  create: (name: string, type: RestockTagType) => Promise<RestockTag | null>;
  add: (requestId: bigint, tag: RestockTag) => Promise<void>;
  remove: (requestId: bigint, tag: RestockTag) => Promise<void>;
  /** Admins only: "taken" when another tag already carries the name (any case); "failed" is said in a toast. */
  rename: (tagId: bigint, name: string) => Promise<"renamed" | "taken" | "failed">;
  /** Admins only: the tag leaves the list and comes off every restock that carries it. */
  drop: (tagId: bigint) => Promise<void>;
}

/**
 * May the reader tag a restock? — anyone the screen lets write on it: every role on either side (the selling team and
 * the warehouse it goes to) but a monitor, in EVERY status (the owner's 🔄 under the-restock-tags-prototype-is-accepted,
 * as the-note-is-edited-in-any-status). THE ONE GATE of the restock pages' Tag box (`useRestockTags`, both detail pages)
 * and both restock lists' *Ubah Tag* (#234, ubah-tag-is-in-every-tagged-lists-row-menu) — a plain function, for a list
 * asking it for its rows. A list's rows are its own team's side of each restock (the list's scope), so the restock itself
 * adds nothing to ask.
 */
export function mayTagRestock(current: CurrentTeam | null | undefined): boolean {
  return canWrite(current);
}

/** `mayTagRestock` for the current reader. */
export function useMayTagRestock(): boolean {
  const { current } = useTeam();

  return mayTagRestock(current);
}

// WHERE A RESTOCK'S TAGS ARE CACHED — every read under `restock` carrying the restock's own `RestockRequest.tags`:

const restockParams = (query: { queryKey: readonly unknown[] }) =>
  query.queryKey[0] === "restock" ? (query.queryKey[2] as Record<string, unknown> | undefined) : undefined;

/** A list page — `useRestockRequests`' `["restock", team, { status, …the filters, page, pageSize }]`: the selling team's
 *  list and the warehouse's (Restok Masuk), every tab and filter. */
const isRestockListPage = (query: { queryKey: readonly unknown[] }) => {
  const params = restockParams(query);

  return params !== undefined && "page" in params && "pageSize" in params;
};

/** The restock's own read — `useRestockRequest`'s `["restock", team, { requestId }]`: both detail pages, the edit form,
 *  the accept page, the notes dialog. */
const isRestockPageOf = (id: string) => (query: { queryKey: readonly unknown[] }) => {
  const params = restockParams(query);

  return params !== undefined && params.requestId === id && Object.keys(params).length === 1;
};

/** A cached list page (`useRestockRequests`). */
type RestockListPage = { requests: RestockRequest[]; totalItems: number };

/** The page with the restock's row carrying `tags` — the same page when the restock is not on it. */
function withRestockTags(page: RestockListPage | undefined, requestId: bigint, tags: WireTag[]): RestockListPage | undefined {
  if (!page?.requests?.some((request) => request.id === requestId)) return page;

  return { ...page, requests: page.requests.map((request) => (request.id === requestId ? { ...request, tags } : request)) };
}

/**
 * The live tags API for a restock's page or a list's row. `teamId` is the caller's team — one side of the restock. A
 * system tag goes on and comes off through the admins' RPCs, a custom one through the team's (root passes either); every
 * write re-reads the restock domain (the detail, the lists, the catalogue).
 *
 * A PUT-ON / TAKE-OFF answers the restock's tags after it (#234 — tagged from a list's row, ubah-tag-is-in-every-tagged-
 * lists-row-menu): they are SET into every cached list page holding the restock (the selling team's list and the
 * warehouse's, any tab or filter) and the restock's own read (its detail pages), so the row and the pages show them at
 * once; the domain's re-read after it then drops a row a Tag filter no longer keeps, as any filter does.
 */
export function useRestockTags(): RestockTagsApi {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { current, platformRole } = useTeam();
  const writable = useMayTagRestock();
  const teamId = current?.teamId;
  const catalogue = useRestockTagCatalogue(teamId);

  const refresh = () => client.invalidateQueries({ queryKey: ["restock"] });
  const failed = (err: unknown) => toaster.create({ type: "error", title: t("restock.tags.saveFailed"), description: rpcError(err) });

  const write = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSettled: () => refresh(),
  });

  return useMemo<RestockTagsApi>(() => {
    const team = teamId ?? 0n;

    const attempt = async (run: () => Promise<unknown>): Promise<boolean> => {
      try {
        await write.mutateAsync(run);
        return true;
      } catch (err) {
        failed(err);
        return false;
      }
    };

    // The restock's tags as the write answered them — into every cached read of the restock, never a fresh entry (#234).
    const settle = (requestId: bigint, tags: WireTag[]) => {
      client.setQueriesData<RestockListPage>({ predicate: isRestockListPage }, (old) => withRestockTags(old, requestId, tags));
      client.setQueriesData<RestockRequest | null>({ predicate: isRestockPageOf(requestId.toString()) }, (old) =>
        old ? { ...old, tags } : old,
      );
    };

    const admin = writable && platformRole !== undefined;

    return {
      catalogue: catalogue.data ?? [],
      admin,
      createSystem: admin && current?.teamType !== TeamType.SELLING && current?.teamType !== TeamType.WAREHOUSE,
      writable,
      create: async (name, type) => {
        let made: RestockTag | null = null;
        await attempt(async () => {
          const res =
            type === "SYSTEM"
              ? await restockClient.restockTagSystemCreate({ name: cleanTagName(name) })
              : await restockClient.restockTagCreate({ teamId: team, name: cleanTagName(name) });
          made = res.tag ? tagFromWire(res.tag) : null;
        });
        return made;
      },
      add: async (requestId, tag) => {
        await attempt(async () => {
          const res =
            tag.type === "SYSTEM"
              ? await restockClient.restockRequestSystemTagAdd({ teamId: team, requestId, tagId: tag.id })
              : await restockClient.restockRequestTagAdd({ teamId: team, requestId, tagId: tag.id });
          settle(requestId, res.tags);
        });
      },
      remove: async (requestId, tag) => {
        await attempt(async () => {
          const res =
            tag.type === "SYSTEM"
              ? await restockClient.restockRequestSystemTagRemove({ teamId: team, requestId, tagId: tag.id })
              : await restockClient.restockRequestTagRemove({ teamId: team, requestId, tagId: tag.id });
          settle(requestId, res.tags);
        });
      },
      rename: async (tagId, name) => {
        try {
          await write.mutateAsync(() => restockClient.restockTagRename({ tagId, name: cleanTagName(name) }));
          return "renamed";
        } catch (err) {
          // A name another tag carries is said in place (RestockTagManageDialog); anything else is a toast.
          if (ConnectError.from(err).code === Code.AlreadyExists) return "taken";
          failed(err);
          return "failed";
        }
      },
      drop: async (tagId) => {
        await attempt(() => restockClient.restockTagDelete({ tagId }));
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, catalogue.data, writable, platformRole, current?.teamType]);
}
