package inventory_v1

import (
	"context"
	"errors"
	"strings"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// CUSTOM SHIPMENT TAGS (backlog #192) — what every custom-shipment tag RPC shares, the order tags' backend
// (selling_v1/order_tags.go) on the custom shipments' own list. The rules (docs/business/custom_shipments/
// context_decision.md, custom-shipments-have-their-own-tag-list and its ⚠ rows):
//
//   - the list: the custom shipments' OWN list (`custom_shipment_tags`), apart from the restocks' (`tags`, this
//     service's RestockTag* RPCs — never touched here), the orders' and the products' — one list for every team, a name
//     unique within it; another list's tag is never offered here, and its name is free here;
//   - kinds and admins: a tag is SYSTEM or CUSTOM; a custom tag made and used by anyone who may tag a parcel; system tags,
//     rename and delete for Root / the Administrator only;
//   - who sees and tags: both sides of the parcel — its owning selling team and the warehouse it ships from or, for a
//     supplier's reshipping, comes to (the one `warehouse_id` Detail reads) — every role but a monitor, in every status;
//     another team's parcel NotFound;
//   - app tags: none for now. `app_task` is kept as the restocks' and the products' lists keep it — a tag with one would
//     be locked for everyone — and is empty on every tag today.
//
// The admins' acts are their own request messages, policy [ROOT, ADMINISTRATOR] (custom_shipment_tag.proto says why), so
// no handler here asks who the caller is beyond the scope's side.

const (
	customShipmentTagSystem = "system"
	customShipmentTagCustom = "custom"
)

var (
	errCustomShipmentTagMissing     = errors.New("custom shipment tag not found")
	errCustomShipmentTagNameEmpty   = errors.New("a tag needs a name")
	errCustomShipmentTagNameTaken   = errors.New("another custom shipment tag already carries this name")
	errCustomShipmentTagSystemAdmin = errors.New("a system tag is put on and taken off only by an admin")
	errCustomShipmentTagNotSystem   = errors.New("a custom tag goes on and comes off as any tag does — this is for system tags")
	errCustomShipmentTagAppOwned    = errors.New("this tag is the app's own — it is never put on, taken off, renamed or deleted by hand")
)

// cleanCustomShipmentTagName is a name as it is kept: trimmed, every run of white space folded to one space, the case as
// typed — "  kirim   ulang " is "kirim ulang". The database CHECKs this shape (00067).
func cleanCustomShipmentTagName(name string) string {
	return strings.Join(strings.Fields(name), " ")
}

// customShipmentTagTypeToProto maps the stored word to the wire enum.
func customShipmentTagTypeToProto(kind string) inventoryv1.CustomShipmentTagType {
	switch kind {
	case customShipmentTagSystem:
		return inventoryv1.CustomShipmentTagType_CUSTOM_SHIPMENT_TAG_TYPE_SYSTEM
	case customShipmentTagCustom:
		return inventoryv1.CustomShipmentTagType_CUSTOM_SHIPMENT_TAG_TYPE_CUSTOM
	default:
		return inventoryv1.CustomShipmentTagType_CUSTOM_SHIPMENT_TAG_TYPE_UNSPECIFIED
	}
}

func customShipmentTagToProto(t *models.CustomShipmentTag) *inventoryv1.CustomShipmentTag {
	return &inventoryv1.CustomShipmentTag{
		Id:      t.ID,
		Name:    t.Name,
		Type:    customShipmentTagTypeToProto(t.Type),
		AppTask: t.AppTask,
	}
}

// customShipmentTagOrder is every screen's order — the system's first, then by name, any case; the id breaks a tie.
const customShipmentTagOrder = "(custom_shipment_tags.type = 'system') DESC, lower(custom_shipment_tags.name), custom_shipment_tags.id"

// customShipmentTagErr maps a custom-shipment tag RPC's refusals; a parcel that is not the caller's is NotFound
// (customShipmentErr).
func customShipmentTagErr(err error) error {
	switch {
	case errors.Is(err, errCustomShipmentTagMissing):
		return connect.NewError(connect.CodeNotFound, errCustomShipmentTagMissing)
	case errors.Is(err, errCustomShipmentTagNameEmpty), errors.Is(err, errCustomShipmentTagNotSystem):
		return connect.NewError(connect.CodeInvalidArgument, err)
	case errors.Is(err, errCustomShipmentTagNameTaken):
		return connect.NewError(connect.CodeAlreadyExists, err)
	case errors.Is(err, errCustomShipmentTagSystemAdmin):
		return connect.NewError(connect.CodePermissionDenied, err)
	case errors.Is(err, errCustomShipmentTagAppOwned):
		return connect.NewError(connect.CodeFailedPrecondition, err)
	default:
		return customShipmentErr(err)
	}
}

// customShipmentTagsOf is each parcel's tags, in every screen's order — ONE statement for a page of parcels, on the key
// of `custom_shipment_tag_links` (custom_shipment_id, tag_id). A parcel with none is absent.
func customShipmentTagsOf(db *gorm.DB, ids []uint64) (map[uint64][]*inventoryv1.CustomShipmentTag, error) {
	out := make(map[uint64][]*inventoryv1.CustomShipmentTag, len(ids))
	if len(ids) == 0 {
		return out, nil
	}

	var rows []struct {
		CustomShipmentID uint64
		TagID            uint64
		Name             string
		Type             string
		AppTask          string
	}

	err := db.
		Table("custom_shipment_tag_links").
		Select("custom_shipment_tag_links.custom_shipment_id, custom_shipment_tags.id AS tag_id, custom_shipment_tags.name, "+
			"custom_shipment_tags.type, custom_shipment_tags.app_task").
		Joins("JOIN custom_shipment_tags ON custom_shipment_tags.id = custom_shipment_tag_links.tag_id").
		Where("custom_shipment_tag_links.custom_shipment_id IN ?", ids).
		Order("custom_shipment_tag_links.custom_shipment_id, " + customShipmentTagOrder).
		Scan(&rows).
		Error
	if err != nil {
		return nil, err
	}

	for _, row := range rows {
		out[row.CustomShipmentID] = append(out[row.CustomShipmentID], &inventoryv1.CustomShipmentTag{
			Id:      row.TagID,
			Name:    row.Name,
			Type:    customShipmentTagTypeToProto(row.Type),
			AppTask: row.AppTask,
		})
	}

	return out, nil
}

// withCustomShipmentTags fills `tags` on each parcel of a read's answer, in one statement.
func withCustomShipmentTags(db *gorm.DB, parcels ...*inventoryv1.CustomShipment) error {
	ids := make([]uint64, 0, len(parcels))
	for _, p := range parcels {
		ids = append(ids, p.GetId())
	}

	tags, err := customShipmentTagsOf(db, ids)
	if err != nil {
		return err
	}

	for _, p := range parcels {
		p.Tags = tags[p.GetId()]
	}

	return nil
}

// customShipmentOnSide is the parcel `id` when the caller's team is one of its two sides — the selling team that owns it
// (`team_id`) or its warehouse (`warehouse_id`: the one it ships from or, for a supplier's reshipping, comes to — the
// columns Detail's scope reads, customShipmentForWire) — else gorm.ErrRecordNotFound (NotFound: another team's parcel
// reads as one that does not exist). The root team is neither side of any parcel: Root and the Administrator name a side,
// which the root-team bypass lets them. No lock: putting a tag on writes no column of the parcel, and the two columns
// read never change once it is created.
func customShipmentOnSide(tx *gorm.DB, id, teamID uint64) error {
	var found uint64

	err := tx.
		Model(&models.CustomShipment{}).
		Select("id").
		Where("id = ? AND (team_id = ? OR warehouse_id = ?)", id, teamID, teamID).
		Take(&found).
		Error
	if err != nil {
		return err
	}

	return nil
}

// customShipmentTagHeld is the tag `tagID` read FOR KEY SHARE — the lock the tag keeps while it is put on, so a delete
// (which locks it FOR UPDATE first) waits for the put-on to commit and then takes it off too; never a link left pointing
// at a deleted tag. errCustomShipmentTagMissing when there is none.
func customShipmentTagHeld(tx *gorm.DB, tagID uint64) (*models.CustomShipmentTag, error) {
	var tag models.CustomShipmentTag

	err := tx.
		Clauses(clause.Locking{Strength: "KEY SHARE"}).
		Where("id = ?", tagID).
		Take(&tag).
		Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, errCustomShipmentTagMissing
	}

	if err != nil {
		return nil, err
	}

	return &tag, nil
}

// customShipmentTagHand is which kind of hand moves a tag: the team RPCs move a CUSTOM tag; the admins' RPCs a SYSTEM tag.
type customShipmentTagHand int

const (
	customShipmentTagHandTeam customShipmentTagHand = iota
	customShipmentTagHandAdmin
)

// mayMoveCustomShipmentTag answers whether `hand` may put `tag` on or take it off.
func mayMoveCustomShipmentTag(tag *models.CustomShipmentTag, hand customShipmentTagHand) error {
	if hand == customShipmentTagHandTeam {
		// A team's user — and an admin through the team's RPC — moves a custom tag only; a system tag, an app's included,
		// is the admins' RPC's to refuse or take.
		if tag.Type != customShipmentTagCustom {
			return errCustomShipmentTagSystemAdmin
		}

		return nil
	}

	if tag.AppTask != "" {
		return errCustomShipmentTagAppOwned
	}

	if tag.Type != customShipmentTagSystem {
		return errCustomShipmentTagNotSystem
	}

	return nil
}

// setCustomShipmentTag puts `tagID` on the parcel (on = true) or takes it off, for the caller's side — every status,
// outbound and inbound alike (custom-shipments-have-their-own-tag-list, the ⚠ row *who sees and tags*). A tag already
// on, or not on, is no change. Answers the parcel's tags after, in every screen's order.
func (s *Service) setCustomShipmentTag(
	ctx context.Context,
	teamID, customShipmentID, tagID uint64,
	hand customShipmentTagHand,
	on bool,
) ([]*inventoryv1.CustomShipmentTag, error) {
	actor := actorFrom(ctx)
	override := overrideFrom(ctx)

	var tags []*inventoryv1.CustomShipmentTag

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		sideErr := customShipmentOnSide(tx, customShipmentID, teamID)
		if sideErr != nil {
			return sideErr
		}

		tag, heldErr := customShipmentTagHeld(tx, tagID)
		if heldErr != nil {
			return heldErr
		}

		moveErr := mayMoveCustomShipmentTag(tag, hand)
		if moveErr != nil {
			return moveErr
		}

		var writeErr error

		if on {
			writeErr = tx.
				Clauses(clause.OnConflict{DoNothing: true}).
				Create(&models.CustomShipmentTagLink{
					CustomShipmentID:  customShipmentID,
					TagID:             tagID,
					AddedByUserID:     actor,
					AddedByIsOverride: override,
					AddedAt:           time.Now(),
				}).
				Error
		} else {
			writeErr = tx.
				Where("custom_shipment_id = ? AND tag_id = ?", customShipmentID, tagID).
				Delete(&models.CustomShipmentTagLink{}).
				Error
		}

		if writeErr != nil {
			return writeErr
		}

		byParcel, readErr := customShipmentTagsOf(tx, []uint64{customShipmentID})
		if readErr != nil {
			return readErr
		}

		tags = byParcel[customShipmentID]

		return nil
	})
	if err != nil {
		return nil, err
	}

	return tags, nil
}

// customShipmentTagList is the custom shipments' list, `q` narrowing it to names containing it (any case, spaces folded,
// a typed % is text), in every screen's order, paged — CustomShipmentTagList's answer, and with `counted` the admins'
// CustomShipmentTagManageList's: each tag's parcel count beside it, every team's, one aggregate over
// `custom_shipment_tag_links` for the page.
func customShipmentTagList(
	db *gorm.DB,
	q string,
	page pager,
	counted bool,
) ([]*inventoryv1.CustomShipmentTag, int64, error) {
	query := db.Model(&models.CustomShipmentTag{})

	term := cleanCustomShipmentTagName(q)
	if term != "" {
		query = query.Where(`lower(custom_shipment_tags.name) LIKE ? ESCAPE '\'`, "%"+escapeLike(strings.ToLower(term))+"%")
	}

	var total int64

	err := query.
		Count(&total).
		Error
	if err != nil {
		return nil, 0, err
	}

	var rows []models.CustomShipmentTag

	err = query.
		Order(customShipmentTagOrder).
		Offset(pageOffset(page)).
		Limit(int(page.GetLimit())).
		Find(&rows).
		Error
	if err != nil {
		return nil, 0, err
	}

	out := make([]*inventoryv1.CustomShipmentTag, 0, len(rows))
	ids := make([]uint64, 0, len(rows))

	for i := range rows {
		out = append(out, customShipmentTagToProto(&rows[i]))
		ids = append(ids, rows[i].ID)
	}

	if !counted || len(ids) == 0 {
		return out, total, nil
	}

	var counts []struct {
		TagID uint64
		N     uint64
	}

	err = db.
		Table("custom_shipment_tag_links").
		Select("tag_id, count(*) AS n").
		Where("tag_id IN ?", ids).
		Group("tag_id").
		Scan(&counts).
		Error
	if err != nil {
		return nil, 0, err
	}

	byTag := make(map[uint64]uint64, len(counts))
	for _, c := range counts {
		byTag[c.TagID] = c.N
	}

	for _, t := range out {
		t.CustomShipmentCount = byTag[t.GetId()]
	}

	return out, total, nil
}

// createCustomShipmentTag makes a custom-shipment tag of `kind`, or answers the one that already carries the name (any
// case, spaces folded) — ONE NAME, ONE TAG within the custom shipments' list. Two makes of one new name at the same
// second meet on the unique index: one inserts, the other's ON CONFLICT waits for it and then reads it — one tag, never a
// twin, never an error. `created` is false when the answer is an existing tag.
func (s *Service) createCustomShipmentTag(ctx context.Context, name, kind string) (*inventoryv1.CustomShipmentTag, bool, error) {
	clean := cleanCustomShipmentTagName(name)
	if clean == "" {
		return nil, false, errCustomShipmentTagNameEmpty
	}

	actor := actorFrom(ctx)
	override := overrideFrom(ctx)
	db := s.db.WithContext(ctx)

	// A tag deleted between the conflict and the read leaves nothing to answer: try again, a few times.
	for range 3 {
		var made []models.CustomShipmentTag

		err := db.Raw(`
			INSERT INTO custom_shipment_tags (name, type, created_by_user_id, created_by_is_override, created_at, updated_at)
			VALUES (?, ?, ?, ?, NOW(), NOW())
			ON CONFLICT ((lower(name))) DO NOTHING
			RETURNING *`,
			clean, kind, actor, override,
		).
			Scan(&made).
			Error
		if err != nil {
			return nil, false, err
		}

		if len(made) == 1 {
			return customShipmentTagToProto(&made[0]), true, nil
		}

		var existing []models.CustomShipmentTag

		err = db.
			Where("lower(name) = lower(?)", clean).
			Limit(1).
			Find(&existing).
			Error
		if err != nil {
			return nil, false, err
		}

		if len(existing) == 1 {
			return customShipmentTagToProto(&existing[0]), false, nil
		}
	}

	return nil, false, errCustomShipmentTagMissing
}

// customShipmentTagForAdmin reads the tag `tagID` FOR UPDATE for an admin's rename or delete — refusing an app's own
// (locked for everyone, admins included; none exists yet). errCustomShipmentTagMissing when there is none.
func customShipmentTagForAdmin(tx *gorm.DB, tagID uint64) (*models.CustomShipmentTag, error) {
	var tag models.CustomShipmentTag

	err := tx.
		Clauses(clause.Locking{Strength: "UPDATE"}).
		Where("id = ?", tagID).
		Take(&tag).
		Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, errCustomShipmentTagMissing
	}

	if err != nil {
		return nil, err
	}

	if tag.AppTask != "" {
		return nil, errCustomShipmentTagAppOwned
	}

	return &tag, nil
}
