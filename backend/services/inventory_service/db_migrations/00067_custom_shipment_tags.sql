-- +goose Up
-- +goose StatementBegin

-- CUSTOM SHIPMENT TAGS (backlog #192 — docs/business/custom_shipments/context_decision.md:
-- custom-shipments-have-their-own-tag-list and the rules it links: orders-have-their-own-tag-list,
-- a-restock-tag-is-system-or-custom, custom-tags-are-shared-system-tags-are-the-admins-and-the-apps). A custom shipment
-- (Kirim Paket) carries TAGS, and the custom-shipment lists filter by them.
--
--   custom_shipment_tags       THE CUSTOM SHIPMENTS' OWN LIST — apart from the restocks' (`tags`), the orders' (selling's
--                              `order_tags`) and the products' (product's `product_tags`): one list for every team, a name
--                              unique within it, compared case-insensitively (the unique index on lower(name)); kept
--                              trimmed with its inner white space folded to one space (the CHECK), so "  kirim   ulang"
--                              and "Kirim Ulang" are one tag. `type` is 'system' (made, put on and taken off only by Root /
--                              the Administrator) or 'custom' (made freely by anyone who may tag a parcel). `app_task`
--                              names the app's own task that owns a SYSTEM tag, '' otherwise — unique where set, only on
--                              a system tag, as the restocks' and the products' lists keep it. No app tag exists yet (the
--                              ⚠ row *app tags*: an app tag comes with the feature that needs it), so nothing is seeded.
--   custom_shipment_tag_links  one tag on one parcel — the pair is the key, so a tag is on a parcel once — with who put it
--                              on (an opaque user_service id; 0 = the app) and when. Deleting a tag takes it off every
--                              parcel (ON DELETE CASCADE; the RPC locks the tag row first).
CREATE TABLE custom_shipment_tags (
    id                     BIGSERIAL   PRIMARY KEY,
    name                   TEXT        NOT NULL CHECK (
        name <> '' AND char_length(name) <= 60 AND name = btrim(regexp_replace(name, '\s+', ' ', 'g'))
    ),
    type                   TEXT        NOT NULL CHECK (type IN ('system', 'custom')),
    app_task               TEXT        NOT NULL DEFAULT '' CHECK (app_task = '' OR type = 'system'),
    created_by_user_id     BIGINT      NOT NULL DEFAULT 0 CHECK (created_by_user_id >= 0),
    created_by_is_override BOOLEAN     NOT NULL DEFAULT false,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ONE NAME, ONE TAG: the create's ON CONFLICT and the rename's refusal both stand on this index.
CREATE UNIQUE INDEX custom_shipment_tags_name_key ON custom_shipment_tags (lower(name));

-- The app's own tags (none yet) are found by their task, never by their name.
CREATE UNIQUE INDEX custom_shipment_tags_app_task_key ON custom_shipment_tags (app_task) WHERE app_task <> '';

CREATE TABLE custom_shipment_tag_links (
    custom_shipment_id   BIGINT      NOT NULL REFERENCES custom_shipments (id) ON DELETE CASCADE,
    tag_id               BIGINT      NOT NULL REFERENCES custom_shipment_tags (id) ON DELETE CASCADE,
    added_by_user_id     BIGINT      NOT NULL DEFAULT 0 CHECK (added_by_user_id >= 0),
    added_by_is_override BOOLEAN     NOT NULL DEFAULT false,
    added_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (custom_shipment_id, tag_id)
);

-- The other side of the key: the lists' tag filter from a rare tag (a semi-join driven from the tag), the admins' per-tag
-- count, and the delete's take-off.
CREATE INDEX custom_shipment_tag_links_tag_idx ON custom_shipment_tag_links (tag_id, custom_shipment_id);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

DROP TABLE custom_shipment_tag_links;
DROP TABLE custom_shipment_tags;

-- +goose StatementEnd
