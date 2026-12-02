import { useMemo } from "react";
import { Code, ConnectError } from "@connectrpc/connect";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { customShipmentClient } from "../../../api/clients";
import { key, referenceQuery } from "../../../api/queryClient";
import { rpcError } from "../../../api/rpcError";
import { toaster } from "../../../components/feedback/Toaster";
import { useCanWrite, useTeam } from "../../team/TeamContext";
import type { CustomShipment, CustomShipmentPick } from "../customShipments";
import type { ScanCodes } from "../../picking/scanCodes";
import type { InboundParcel } from "../../restockResolution/resolutions";
import type { CustomShipmentTag as WireTag } from "../../../gen/warehouse/inventory/v1/custom_shipment_tag_pb";
import type { CustomShipmentTag, CustomShipmentTagType } from "./customShipmentTags";
import { cleanTagName, sortTags, tagFromWire, tagsFromWire } from "./customShipmentTags";

// THE CUSTOM SHIPMENT TAGS' READS AND WRITES (backlog #193, on #192's backend) — what the two custom-shipment lists' Tag
// filter and the parcel pages' Tags box share. The RPCs are customShipmentTags.ts's head; the rules are the server's, and
// the screens only offer what it would take. The order tags' tagQueries.ts, for the parcels' own list.

/**
 * How much of the list a picker reads: one large first page (a list that grows with the data pages — HARD RULE 9 — and a
 * picker asks a large first page), filtered in the field.
 */
export const CUSTOM_SHIPMENT_TAG_LIST_SIZE = 200;

/** No tags yet — one array, so a list's options are the same value every render while the catalogue loads. */
export const NO_CUSTOM_SHIPMENT_TAGS: CustomShipmentTag[] = [];

// A picker feed (HARD RULE 10, `referenceQuery`): it LABELS the filter and the add box. Keyed under `customShipments`, so
// a refused write's re-read and a rename / delete (the whole domain) make it stale with the rest.
export function useCustomShipmentTagCatalogue(teamId: bigint | undefined) {
  return useQuery({
    queryKey: key.customShipments(teamId, { tagCatalogue: true }),
    ...referenceQuery,
    enabled: teamId !== undefined,
    queryFn: async () => {
      const res = await customShipmentClient.customShipmentTagList({
        teamId: teamId!,
        q: "",
        page: { page: 1, limit: CUSTOM_SHIPMENT_TAG_LIST_SIZE },
      });

      return sortTags(res.tags.map(tagFromWire));
    },
  });
}

/** The admins' Kelola tag kirim paket list — the same tags, each with how many parcels carry it, every team's. Read while open. */
export function useCustomShipmentTagUsage(enabled: boolean) {
  return useQuery({
    queryKey: key.customShipments(undefined, { tagUsage: true }),
    enabled,
    queryFn: async () => {
      const res = await customShipmentClient.customShipmentTagManageList({
        q: "",
        page: { page: 1, limit: CUSTOM_SHIPMENT_TAG_LIST_SIZE },
      });

      return new Map(res.tags.map((tag) => [tag.id.toString(), Number(tag.customShipmentCount)]));
    },
  });
}

/** What a screen gets to draw and change a parcel's tags with. */
export interface CustomShipmentTagsApi {
  /** The parcels' one list, every team's, the system's first then by name — what the filter and the add box offer. */
  catalogue: CustomShipmentTag[];
  /** Root or the Administrator: may make a system tag, put one on or take it off, and rename or delete any parcel tag. */
  admin: boolean;
  /** May tag THIS parcel — anyone the screen lets write (every role but a monitor), on either side, in every status. */
  writable: boolean;
  /** Makes a tag — or answers the one the list already has under the name (never a twin). Null when refused. */
  create: (name: string, type: CustomShipmentTagType) => Promise<CustomShipmentTag | null>;
  add: (parcelId: bigint, tag: CustomShipmentTag) => Promise<void>;
  remove: (parcelId: bigint, tag: CustomShipmentTag) => Promise<void>;
  /** Admins only: "taken" when another parcel tag already carries the name (any case); "failed" is said in a toast. */
  rename: (tagId: bigint, name: string) => Promise<"renamed" | "taken" | "failed">;
  /** Admins only: the tag leaves the list and comes off every parcel that carries it. */
  drop: (tagId: bigint) => Promise<void>;
}

/** The two teams a parcel has — its owning selling team and its warehouse (the one it ships from). */
export interface TaggedParcel {
  teamId: bigint;
  warehouseId: bigint;
}

/** The warehouse's pick page's cache entry (queries.ts `useCustomShipmentPick`). */
type PickEntry = { shipment: CustomShipment | null; picks: CustomShipmentPick[]; codes: ScanCodes };

/** A custom-shipment list's cached page (queries.ts `useCustomShipments`) — the outbound rows and the inbound ones. */
type ListPage = { shipments: CustomShipment[]; inbound: InboundParcel[]; totalItems: number };

/** A list page's key — `["customShipments", team, { list: true, …the filters }]`, the selling list's and the warehouse's queue's alike. */
const isListPage = (query: { queryKey: readonly unknown[] }) => {
  const params = query.queryKey[2] as { list?: unknown } | undefined;

  return query.queryKey[0] === "customShipments" && params?.list === true;
};

/** The page with the parcel's row carrying `tags` — the same page when the parcel is not on it. */
function withParcelTags(page: ListPage | undefined, parcelId: bigint, tags: CustomShipmentTag[]): ListPage | undefined {
  if (!page) return page;
  const holds = page.shipments.some((s) => s.id === parcelId) || page.inbound.some((p) => p.id === parcelId);
  if (!holds) return page;

  return {
    ...page,
    shipments: page.shipments.map((s) => (s.id === parcelId ? { ...s, tags } : s)),
    inbound: page.inbound.map((p) => (p.id === parcelId ? { ...p, tags } : p)),
  };
}

/**
 * May the current team tag this parcel? — anyone the screen lets write (every role but a monitor) on ONE OF ITS TWO SIDES:
 * the owning selling team or the parcel's warehouse (custom-shipments-have-their-own-tag-list, *who sees and tags*), in
 * every status. The one gate of the parcel pages' Tag box and the lists' row trigger (#202).
 */
export function useMayTagParcel(parcel?: TaggedParcel): boolean {
  const { current } = useTeam();
  const canWrite = useCanWrite();
  const teamId = current?.teamId;
  const onSide = parcel !== undefined && teamId !== undefined && (parcel.teamId === teamId || parcel.warehouseId === teamId);

  return canWrite && onSide;
}

/**
 * The live tags API for a parcel's page. The caller's team tags the parcel when it is ONE OF ITS TWO SIDES — the owning
 * selling team or the parcel's warehouse (custom-shipments-have-their-own-tag-list, *who sees and tags*); any other
 * reader sees the tags and changes none, as the server answers it NotFound. Root and the Administrator act from the team
 * they picked, so they name that side. A system tag goes on and comes off through the admins' RPCs, a custom one through
 * the team's.
 *
 * WHAT A WRITE REFRESHES: a put-on / take-off answers the parcel's tags after it — they are SET into the page's own
 * cache (the selling detail's, the pick page's and an inbound parcel's entry) and into every cached list page holding
 * its row (#202, tagged from a row), then the team's lists are re-read; a make re-reads the
 * catalogue; a rename or a delete changes the tags on every parcel, so the whole domain re-reads; a refused write too,
 * so the page shows the parcel as it is now.
 */
export function useCustomShipmentTags(parcel?: TaggedParcel): CustomShipmentTagsApi {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { current, platformRole } = useTeam();
  const canWrite = useCanWrite();
  const teamId = current?.teamId;
  const catalogue = useCustomShipmentTagCatalogue(teamId);
  const writable = useMayTagParcel(parcel);

  return useMemo<CustomShipmentTagsApi>(() => {
    const team = teamId ?? 0n;

    const everything = () => client.invalidateQueries({ queryKey: ["customShipments"] });
    const failed = (err: unknown) => {
      toaster.create({ type: "error", title: t("customShipment.tags.saveFailed"), description: rpcError(err) });
      void everything();
    };

    // The parcel's tags as the write answered them — into the page's own entry, never a fresh one.
    const settle = (parcelId: bigint, wire: readonly WireTag[]) => {
      const tags = tagsFromWire(wire);
      const id = parcelId.toString();
      client.setQueryData<CustomShipment | null>(key.customShipments(team, { id }), (old) => (old ? { ...old, tags } : old));
      client.setQueryData<PickEntry>(key.customShipments(team, { pick: id }), (old) =>
        old?.shipment ? { ...old, shipment: { ...old.shipment, tags } } : old,
      );
      client.setQueryData<InboundParcel | null>(key.customShipments(team, { inbound: id }), (old) => (old ? { ...old, tags } : old));
      // #202 — tagged from a list's row: every cached list page holding the parcel (the selling list's and the
      // warehouse's queue's, outbound or inbound row) shows the answer at once; the re-read after it then drops a row a
      // Tag filter no longer keeps, as any filter does.
      client.setQueriesData<ListPage>({ predicate: isListPage }, (old) => withParcelTags(old, parcelId, tags));
      void client.invalidateQueries({ queryKey: key.customShipments(team, { list: true }) });
    };

    const put = async (parcelId: bigint, tag: CustomShipmentTag, on: boolean) => {
      const req = { teamId: team, customShipmentId: parcelId, tagId: tag.id };
      try {
        const res =
          tag.type === "SYSTEM"
            ? on
              ? await customShipmentClient.customShipmentSystemTagAdd(req)
              : await customShipmentClient.customShipmentSystemTagRemove(req)
            : on
              ? await customShipmentClient.customShipmentTagAdd(req)
              : await customShipmentClient.customShipmentTagRemove(req);
        settle(parcelId, res.tags);
      } catch (err) {
        failed(err);
      }
    };

    return {
      catalogue: catalogue.data ?? NO_CUSTOM_SHIPMENT_TAGS,
      admin: canWrite && platformRole !== undefined,
      writable,
      create: async (name, type) => {
        try {
          const { tag } =
            type === "SYSTEM"
              ? await customShipmentClient.customShipmentTagSystemCreate({ name: cleanTagName(name) })
              : await customShipmentClient.customShipmentTagCreate({ teamId: team, name: cleanTagName(name) });
          void client.invalidateQueries({ queryKey: key.customShipments(team, { tagCatalogue: true }) });
          void client.invalidateQueries({ queryKey: key.customShipments(undefined, { tagUsage: true }) });

          return tag ? tagFromWire(tag) : null;
        } catch (err) {
          failed(err);
          return null;
        }
      },
      add: (parcelId, tag) => put(parcelId, tag, true),
      remove: (parcelId, tag) => put(parcelId, tag, false),
      rename: async (tagId, name) => {
        try {
          await customShipmentClient.customShipmentTagRename({ tagId, name: cleanTagName(name) });
          void everything();
          return "renamed";
        } catch (err) {
          // A name another parcel tag carries is said in place (CustomShipmentTagManageDialog); anything else is a toast.
          if (ConnectError.from(err).code === Code.AlreadyExists) return "taken";
          failed(err);
          return "failed";
        }
      },
      drop: async (tagId) => {
        try {
          await customShipmentClient.customShipmentTagDelete({ tagId });
          void everything();
        } catch (err) {
          failed(err);
        }
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, catalogue.data, canWrite, writable, platformRole]);
}
