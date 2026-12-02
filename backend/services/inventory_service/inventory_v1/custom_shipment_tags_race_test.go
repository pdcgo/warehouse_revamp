//go:build raceaudit

// Concurrency audit for the CUSTOM SHIPMENT TAGS (backlog #192): the custom shipments' own list with unique names
// (custom-shipments-have-their-own-tag-list). Two people making the same new tag at the same second is the normal case
// on a shared list — the add box offers to make one to the selling team and the warehouse alike — as is both sides
// putting the same tag on one parcel at once, and an admin deleting a tag while a warehouse puts it on a parcel must
// never leave a parcel carrying a deleted tag.
//
//   - create: INSERT … ON CONFLICT ((lower(name))) DO NOTHING, then read the winner — one tag, every caller answered it;
//   - the same tag on one parcel twice at once: the link's key (custom_shipment_id, tag_id) and ON CONFLICT DO NOTHING —
//     one row, both callers answered without an error;
//   - put on vs delete: the put-on holds the tag FOR KEY SHARE (customShipmentTagHeld), the delete locks it FOR UPDATE
//     first — so the delete waits for a put-on in flight and takes it off with the rest, or the put-on finds no tag;
//   - two renames to one name: the unique index lets one through, the other is AlreadyExists.
//
// Build-tagged so it never runs beside the rolling-back tests: san_race COMMITS. The harness empties the tag tables and
// the parcels before and after.
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestRace_CustomShipmentTag' -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// customShipmentTagRaceTables is the tag tables, then everything a parcel writes — children first.
var customShipmentTagRaceTables = append([]string{"custom_shipment_tag_links", "custom_shipment_tags"}, customShipmentRaceTables...)

func raceCustomShipmentTagHarness(t *testing.T) (*san_race.Harness, *inventory_v1.Service) {
	t.Helper()

	h := san_race.New(t, customShipmentTagRaceTables...)

	return h, raceService(h.DB())
}

// raceTagParcel commits one parcel of the race team, shipping from the race warehouse.
func raceTagParcel(t *testing.T, db *gorm.DB, key string) uint64 {
	t.Helper()

	row := models.CustomShipment{
		TeamID: raceOwner, WarehouseID: raceWarehouse, Kind: models.CustomShipmentSample, Status: models.CustomShipmentRequested,
		RecipientName: "Race", RecipientPhone: "1", RecipientAddress: "x", ShipmentChannelID: 9,
		Payer: models.CustomShipmentPayerWarehouse, IdempotencyKey: key,
	}

	err := db.Create(&row).Error
	if err != nil {
		t.Fatalf("race parcel: %v", err)
	}

	return row.ID
}

// EIGHT PEOPLE MAKE ONE NEW TAG AT ONCE — the seller's and the warehouse's crew, each typing it their own way: every call
// succeeds, every one answers the same tag, exactly one says it made it, and the list holds one.
func TestRace_CustomShipmentTagCreate_OneNameIsOneTag(t *testing.T) {
	h, svc := raceCustomShipmentTagHarness(t)

	const callers = 8

	for round := range 5 {
		name := fmt.Sprintf("race-Kirim Ulang %d", round)

		var answers [callers]*inventoryv1.CustomShipmentTagCreateResponse

		res := h.Race(t, callers, func(i int) error {
			typed, team := name, raceOwner
			if i%2 == 1 {
				typed, team = "  "+strings.ToUpper(strings.ReplaceAll(name, " ", "   "))+" ", raceWarehouse
			}

			out, err := svc.CustomShipmentTagCreate(ctxUser(uint64(100+i)), connect.NewRequest(&inventoryv1.CustomShipmentTagCreateRequest{
				TeamId: team, Name: typed,
			}))
			if err != nil {
				return err
			}

			answers[i] = out.Msg

			return nil
		})

		made := 0

		for i, o := range res.Outcomes {
			if o.Err != nil {
				t.Fatalf("round %d: caller %d: %v", round, i, o.Err)
			}

			if answers[i].GetTag().GetId() != answers[0].GetTag().GetId() {
				t.Fatalf("round %d: caller %d answered tag %d, caller 0 tag %d — a twin", round, i, answers[i].GetTag().GetId(),
					answers[0].GetTag().GetId())
			}

			if answers[i].GetCreated() {
				made++
			}
		}

		if made != 1 {
			t.Fatalf("round %d: %d callers say they made the tag, want 1", round, made)
		}

		var n int64

		err := h.DB().Model(&models.CustomShipmentTag{}).Where("lower(name) = lower(?)", name).Count(&n).Error
		if err != nil || n != 1 {
			t.Fatalf("round %d: %d custom shipment tags named %q (%v), want 1", round, n, name, err)
		}
	}
}

// BOTH SIDES PUT THE SAME TAG ON ONE PARCEL AT ONCE — four from the selling team, four from the warehouse: every call
// succeeds, every answer carries the tag once, and the parcel holds one link.
func TestRace_CustomShipmentTagAdd_TheSameTagTwiceIsOnce(t *testing.T) {
	h, svc := raceCustomShipmentTagHarness(t)

	const callers = 8

	for round := range 5 {
		parcel := raceTagParcel(t, h.DB(), fmt.Sprintf("race-twice-%d", round))

		tag := models.CustomShipmentTag{Name: fmt.Sprintf("race-Sama %d", round), Type: "custom"}

		err := h.DB().Create(&tag).Error
		if err != nil {
			t.Fatal(err)
		}

		var answers [callers][]*inventoryv1.CustomShipmentTag

		res := h.Race(t, callers, func(i int) error {
			team := raceOwner
			if i%2 == 1 {
				team = raceWarehouse
			}

			out, err := svc.CustomShipmentTagAdd(ctxUser(uint64(100+i)), connect.NewRequest(&inventoryv1.CustomShipmentTagAddRequest{
				TeamId: team, CustomShipmentId: parcel, TagId: tag.ID,
			}))
			if err != nil {
				return err
			}

			answers[i] = out.Msg.GetTags()

			return nil
		})

		for i, o := range res.Outcomes {
			if o.Err != nil {
				t.Fatalf("round %d: caller %d: %v", round, i, o.Err)
			}

			if len(answers[i]) != 1 || answers[i][0].GetId() != tag.ID {
				t.Fatalf("round %d: caller %d answered %v, want the one tag", round, i, answers[i])
			}
		}

		var n int64

		err = h.DB().Model(&models.CustomShipmentTagLink{}).Where("custom_shipment_id = ?", parcel).Count(&n).Error
		if err != nil || n != 1 {
			t.Fatalf("round %d: the parcel holds %d links (%v), want 1", round, n, err)
		}
	}
}

// raceCustomShipmentTagRows is how many parcels carry the tag, and whether the tag is still on the list.
func raceCustomShipmentTagRows(t *testing.T, db *gorm.DB, tagID uint64) (carried, listed int64) {
	t.Helper()

	err := db.Model(&models.CustomShipmentTagLink{}).Where("tag_id = ?", tagID).Count(&carried).Error
	if err != nil {
		t.Fatal(err)
	}

	err = db.Model(&models.CustomShipmentTag{}).Where("id = ?", tagID).Count(&listed).Error
	if err != nil {
		t.Fatal(err)
	}

	return carried, listed
}

// THE WAREHOUSE PUTS A TAG ON WHILE AN ADMIN DELETES IT. Either order is fine; a parcel left carrying a deleted tag is
// not. Whichever goes first: the delete succeeds; the put-on either landed first — and the delete then took it off and
// says so (it came off 1 parcel) — or found no tag (NotFound, the delete said 0). Never a row left behind. One side
// sleeps round%10 ms so both orders are hit.
func TestRace_CustomShipmentTagAdd_VsDelete(t *testing.T) {
	h, svc := raceCustomShipmentTagHarness(t)

	addedFirst, refused := 0, 0

	for round := range 20 {
		parcel := raceTagParcel(t, h.DB(), fmt.Sprintf("race-del-%d", round))

		tag := models.CustomShipmentTag{Name: fmt.Sprintf("race-Hapus %d", round), Type: "custom"}

		err := h.DB().Create(&tag).Error
		if err != nil {
			t.Fatal(err)
		}

		var off uint64

		res := h.Race(t, 2, func(i int) error {
			if i == 0 {
				if round%2 == 0 {
					time.Sleep(time.Duration(round%10) * time.Millisecond)
				}

				_, err := svc.CustomShipmentTagAdd(ctxUser(7), connect.NewRequest(&inventoryv1.CustomShipmentTagAddRequest{
					TeamId: raceWarehouse, CustomShipmentId: parcel, TagId: tag.ID,
				}))

				return err
			}

			if round%2 == 1 {
				time.Sleep(time.Duration(round%10) * time.Millisecond)
			}

			out, err := svc.CustomShipmentTagDelete(ctxUser(ctRoot), connect.NewRequest(&inventoryv1.CustomShipmentTagDeleteRequest{
				TagId: tag.ID,
			}))
			if err != nil {
				return err
			}

			off = out.Msg.GetCustomShipmentCount()

			return nil
		})

		addErr, deleteErr := res.Outcomes[0].Err, res.Outcomes[1].Err

		if deleteErr != nil {
			t.Fatalf("round %d: the delete failed: %v", round, deleteErr)
		}

		switch {
		case addErr == nil && off == 1:
			addedFirst++
		case connect.CodeOf(addErr) == connect.CodeNotFound && off == 0:
			refused++
		default:
			t.Fatalf("round %d: the put-on answered %v, the delete took the tag off %d parcels — they disagree", round, addErr, off)
		}

		carried, listed := raceCustomShipmentTagRows(t, h.DB(), tag.ID)
		if carried != 0 || listed != 0 {
			t.Fatalf("round %d: after the delete the tag is listed %d times and on %d parcels", round, listed, carried)
		}
	}

	t.Logf("put on first (then taken off) %d, refused NotFound %d", addedFirst, refused)
}

// TWO ADMINS RENAME TWO TAGS TO ONE NEW NAME at once: one rename lands, the other is AlreadyExists — never two
// custom-shipment tags with one name.
func TestRace_CustomShipmentTagRename_ToOneName(t *testing.T) {
	h, svc := raceCustomShipmentTagHarness(t)

	for round := range 5 {
		a := models.CustomShipmentTag{Name: fmt.Sprintf("race-A %d", round), Type: "custom"}
		b := models.CustomShipmentTag{Name: fmt.Sprintf("race-B %d", round), Type: "system"}

		for _, tag := range []*models.CustomShipmentTag{&a, &b} {
			err := h.DB().Create(tag).Error
			if err != nil {
				t.Fatal(err)
			}
		}

		target := fmt.Sprintf("race-Satu Nama %d", round)
		ids := []uint64{a.ID, b.ID}

		res := h.Race(t, 2, func(i int) error {
			name := target
			if i == 1 {
				name = strings.ToUpper(target)
			}

			_, err := svc.CustomShipmentTagRename(ctxUser(ctRoot), connect.NewRequest(&inventoryv1.CustomShipmentTagRenameRequest{
				TagId: ids[i], Name: name,
			}))

			return err
		})

		ok, taken := 0, 0

		for _, o := range res.Outcomes {
			switch {
			case o.Err == nil:
				ok++
			case connect.CodeOf(o.Err) == connect.CodeAlreadyExists:
				taken++
			default:
				t.Fatalf("round %d: a rename failed: %v", round, o.Err)
			}
		}

		var n int64

		h.DB().Model(&models.CustomShipmentTag{}).Where("lower(name) = lower(?)", target).Count(&n)

		if ok != 1 || taken != 1 || n != 1 {
			t.Fatalf("round %d: %d renames landed, %d refused, %d tags carry the name — want 1, 1, 1", round, ok, taken, n)
		}
	}
}
