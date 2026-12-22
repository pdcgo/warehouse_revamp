package shipment_v1_test

import (
	"context"
	"errors"
	"maps"
	"os"
	"slices"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"gorm.io/gorm"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	shipmentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/shipment/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	shipment_v1 "github.com/pdcgo/warehouse_revamp/backend/services/shipment_service/shipment_v1"
)

// THE CHANNEL'S BITESHIP CODE (an-orders-tracking-is-read-through-biteship, its *which courier* row): the code Biteship
// knows a courier by, "" = Biteship cannot track it. Seeded by shipment 00004, kept by root, read by List and ByIds.

// biteshipSeed is the decision's *which courier* row, for every seeded channel.
var biteshipSeed = map[string]string{
	"jne":         "jne",
	"jnt":         "jnt",
	"sicepat":     "sicepat",
	"anteraja":    "anteraja",
	"idexpress":   "idexpress",
	"pos":         "pos",
	"jntcargo":    "jntcargo",
	"gosend":      "gojek",
	"grabexpress": "grab",
	"spx":         "",
	"lex":         "",
}

// storedBiteshipCodes reads every seeded channel's code straight from the table.
func storedBiteshipCodes(t *testing.T, db *gorm.DB) map[string]string {
	t.Helper()

	var rows []struct {
		Code                string
		BiteshipCourierCode string
	}

	err := db.
		Raw("SELECT code, biteship_courier_code FROM shipment_channels WHERE code IN ?", slices.Collect(maps.Keys(biteshipSeed))).
		Scan(&rows).
		Error
	if err != nil {
		t.Fatalf("read the Biteship codes: %v", err)
	}

	got := make(map[string]string, len(rows))
	for _, r := range rows {
		got[r.Code] = r.BiteshipCourierCode
	}

	return got
}

// rerun00004 runs shipment 00004's Down and then its Up inside the test's transaction — so a test reads what the
// migration FILE does, not only what an earlier run left in this database. All of it rolls back with the test.
func rerun00004(t *testing.T, db *gorm.DB) {
	t.Helper()

	raw, err := os.ReadFile("../db_migrations/00004_add_biteship_tracking.sql")
	if err != nil {
		t.Fatalf("the migration: %v", err)
	}

	parts := strings.SplitN(string(raw), "-- +goose Down", 2)
	if len(parts) != 2 {
		t.Fatal("the migration has no Down")
	}

	for _, sql := range []string{parts[1], parts[0]} {
		err = db.Exec(sql).Error
		if err != nil {
			t.Fatalf("run the migration: %v", err)
		}
	}
}

// The seed, as applied to this database AND as the migration seeds it again — a deleted channel included (its old
// orders still read their tracking): inside the test's transaction jne is deleted and its code cleared, 00004's Down
// and Up run, and every code comes back as the decision says.
func TestShipmentChannelBiteshipCode_SeededAsTheDecisionSays(t *testing.T) {
	db := san_testdb.DB(t)

	if got := storedBiteshipCodes(t, db); !maps.Equal(got, biteshipSeed) {
		t.Fatalf("applied seed = %v, want %v", got, biteshipSeed)
	}

	err := db.Exec("UPDATE shipment_channels SET is_deleted = TRUE WHERE code IN ('jne', 'gosend')").Error
	if err != nil {
		t.Fatalf("delete jne and gosend: %v", err)
	}

	rerun00004(t, db)

	if got := storedBiteshipCodes(t, db); !maps.Equal(got, biteshipSeed) {
		t.Fatalf("re-seeded = %v, want %v (deleted channels included)", got, biteshipSeed)
	}
}

func createWithBiteship(svc *shipment_v1.Service, code string, biteship *string) (*shipmentv1.ShipmentChannel, error) {
	resp, err := svc.ShipmentChannelCreate(context.Background(), connect.NewRequest(&shipmentv1.ShipmentChannelCreateRequest{
		Code:                code,
		Name:                strings.ToUpper(code),
		BiteshipCourierCode: biteship,
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg.GetChannel(), nil
}

func updateBiteship(svc *shipment_v1.Service, id uint64, biteship *string) (*shipmentv1.ShipmentChannel, error) {
	resp, err := svc.ShipmentChannelUpdate(context.Background(), connect.NewRequest(&shipmentv1.ShipmentChannelUpdateRequest{
		ChannelId:           id,
		Name:                "Renamed",
		BiteshipCourierCode: biteship,
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg.GetChannel(), nil
}

// listedBiteship reads one channel's code back from ShipmentChannelList (deleted ones included).
func listedBiteship(t *testing.T, svc *shipment_v1.Service, id uint64) string {
	t.Helper()

	resp := list(t, svc, &shipmentv1.ShipmentChannelListFilter{IncludeDeleted: true}, 1, 200)

	for _, it := range resp.GetItems() {
		if c := it.GetChannel(); c != nil {
			got, ok := c.GetMapData()[id]
			if !ok {
				t.Fatalf("channel %d is not on the list", id)
			}

			return got.GetBiteshipCourierCode()
		}
	}

	t.Fatal("the list has no CHANNEL slice")

	return ""
}

// storedBiteship is the row's own column.
func storedBiteship(t *testing.T, db *gorm.DB, id uint64) string {
	t.Helper()

	var code string

	err := db.
		Raw("SELECT biteship_courier_code FROM shipment_channels WHERE id = ?", id).
		Scan(&code).
		Error
	if err != nil {
		t.Fatalf("read biteship_courier_code: %v", err)
	}

	return code
}

// Create keeps it (trimmed), and the create's answer, List and ByIds all carry it; absent is "".
func TestShipmentChannelBiteshipCode_CreateKeepsItAndEveryReadCarriesIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	got, err := createWithBiteship(svc, "ninja", proto.String("  ninja_xpress  "))
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	if got.GetBiteshipCourierCode() != "ninja_xpress" {
		t.Fatalf("created code = %q, want ninja_xpress (trimmed)", got.GetBiteshipCourierCode())
	}

	if c := listedBiteship(t, svc, got.GetId()); c != "ninja_xpress" {
		t.Errorf("List code = %q", c)
	}

	if c := byIdsChannel(t, svc, got.GetId()).GetBiteshipCourierCode(); c != "ninja_xpress" {
		t.Errorf("ByIds code = %q", c)
	}

	none, err := createWithBiteship(svc, "kurirku", nil)
	if err != nil {
		t.Fatalf("create without a code: %v", err)
	}

	if none.GetBiteshipCourierCode() != "" || storedBiteship(t, db, none.GetId()) != "" {
		t.Fatalf("a channel created without a code holds %q", storedBiteship(t, db, none.GetId()))
	}
}

// Update: ABSENT leaves it, "" clears it, a code sets it — and the seeded channels read theirs on List and ByIds.
func TestShipmentChannelBiteshipCode_UpdateAbsentLeavesEmptyClears(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	jne := seeded(t, db, "jne")

	if c := listedBiteship(t, svc, jne.ID); c != "jne" {
		t.Fatalf("seeded jne lists %q", c)
	}

	gosend := seeded(t, db, "gosend")
	if c := byIdsChannel(t, svc, gosend.ID).GetBiteshipCourierCode(); c != "gojek" {
		t.Fatalf("seeded gosend resolves %q", c)
	}

	got, err := updateBiteship(svc, jne.ID, nil)
	if err != nil {
		t.Fatalf("update without the field: %v", err)
	}

	if got.GetBiteshipCourierCode() != "jne" || storedBiteship(t, db, jne.ID) != "jne" {
		t.Fatalf("an update without the field changed the code to %q", storedBiteship(t, db, jne.ID))
	}

	got, err = updateBiteship(svc, jne.ID, proto.String("jne_trucking"))
	if err != nil {
		t.Fatalf("update to jne_trucking: %v", err)
	}

	if got.GetBiteshipCourierCode() != "jne_trucking" || storedBiteship(t, db, jne.ID) != "jne_trucking" {
		t.Fatalf("set: answered %q, stored %q", got.GetBiteshipCourierCode(), storedBiteship(t, db, jne.ID))
	}

	got, err = updateBiteship(svc, jne.ID, proto.String(""))
	if err != nil {
		t.Fatalf("clear: %v", err)
	}

	if got.GetBiteshipCourierCode() != "" || storedBiteship(t, db, jne.ID) != "" {
		t.Fatalf("an empty code did not clear it: %q", storedBiteship(t, db, jne.ID))
	}
}

// A code that is not lower-case letters, digits and _, up to 50, is refused on create and update — and nothing is
// written.
func TestShipmentChannelBiteshipCode_RefusesABadCode(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	jne := seeded(t, db, "jne")

	for _, bad := range []string{"GoJek", "go-jek", "go jek", "jne!", strings.Repeat("a", 51)} {
		_, err := createWithBiteship(svc, "bad_create", proto.String(bad))
		if connectCode(t, err) != connect.CodeInvalidArgument {
			t.Fatalf("create %q: %v, want InvalidArgument", bad, err)
		}

		if msg := connectMessage(t, err); !strings.Contains(msg, "Biteship courier code") {
			t.Fatalf("create %q refused for %q", bad, msg)
		}

		if refusalOf(t, err).GetBiteshipCodeMalformed() == nil {
			t.Fatalf("create %q: refusal %v, want biteship_code_malformed", bad, refusalOf(t, err))
		}

		_, err = updateBiteship(svc, jne.ID, proto.String(bad))
		if connectCode(t, err) != connect.CodeInvalidArgument {
			t.Fatalf("update %q: %v, want InvalidArgument", bad, err)
		}

		if refusalOf(t, err).GetBiteshipCodeMalformed() == nil {
			t.Fatalf("update %q: refusal %v, want biteship_code_malformed", bad, refusalOf(t, err))
		}

		if c := storedBiteship(t, db, jne.ID); c != "jne" {
			t.Fatalf("a refused update wrote %q", c)
		}
	}

	var n int64

	err := db.Raw("SELECT COUNT(*) FROM shipment_channels WHERE code = 'bad_create'").Scan(&n).Error
	if err != nil || n != 0 {
		t.Fatalf("a refused create wrote %d rows (%v)", n, err)
	}

	_, err = createWithBiteship(svc, "fifty", proto.String(strings.Repeat("a", 50)))
	if err != nil {
		t.Fatalf("a 50-character code was refused: %v", err)
	}
}

// The table's CHECK (as 00004 makes it) refuses what the handler refuses, even written straight to the row.
func TestShipmentChannelBiteshipCode_TheTableRefusesABadCode(t *testing.T) {
	db := san_testdb.DB(t)

	rerun00004(t, db)

	err := db.Transaction(func(tx *gorm.DB) error {
		return tx.Exec("UPDATE shipment_channels SET biteship_courier_code = 'GoJek' WHERE code = 'gosend'").Error
	})
	if !errors.Is(err, gorm.ErrCheckConstraintViolated) {
		t.Fatalf("the table took an upper-case code: %v", err)
	}
}

// A deleted channel keeps its code, and ByIds still resolves it — its old orders still read their tracking.
func TestShipmentChannelBiteshipCode_ADeletedChannelKeepsIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	pos := seeded(t, db, "pos")

	_, err := svc.ShipmentChannelDelete(context.Background(), connect.NewRequest(&shipmentv1.ShipmentChannelDeleteRequest{ChannelId: pos.ID}))
	if err != nil {
		t.Fatalf("delete pos: %v", err)
	}

	got := byIdsChannel(t, svc, pos.ID)
	if !got.GetIsDeleted() || got.GetBiteshipCourierCode() != "pos" {
		t.Fatalf("deleted pos resolves deleted=%v code=%q", got.GetIsDeleted(), got.GetBiteshipCourierCode())
	}
}

// ROOT ONLY (only-root-manages-channels): the code is written by Create and Update alone, both exactly ROLE_ROOT.
func TestShipmentChannelBiteshipCode_OnlyRootWritesIt(t *testing.T) {
	for _, name := range []string{
		"warehouse.shipment.v1.ShipmentChannelCreateRequest",
		"warehouse.shipment.v1.ShipmentChannelUpdateRequest",
	} {
		desc, err := protoregistry.GlobalFiles.FindDescriptorByName(protoreflect.FullName(name))
		if err != nil {
			t.Fatalf("descriptor %s: %v", name, err)
		}

		md := desc.(protoreflect.MessageDescriptor)

		field := md.Fields().ByName("biteship_courier_code")
		if field == nil || !field.HasPresence() {
			t.Fatalf("%s carries no OPTIONAL biteship_courier_code", name)
		}

		policy := san_auth.PolicyOf(md)
		if policy == nil || policy.GetAllowAll() || policy.GetAllowOnlyAuthenticated() {
			t.Fatalf("%s policy = %v", name, policy)
		}

		if got := policy.GetRoles(); !slices.Equal(got, []role_basev1.Role{role_basev1.Role_ROLE_ROOT}) {
			t.Fatalf("%s roles = %v, want exactly ROLE_ROOT", name, got)
		}
	}
}

// WHAT IS KEPT (as 00004 makes it): one row per courier code + resi — a second row of the pair is refused, while the
// same resi under another courier, or another case of it, is a row of its own (the resi's case is kept).
func TestShipmentTrackings_OneRowPerCourierAndResi(t *testing.T) {
	db := san_testdb.DB(t)

	rerun00004(t, db)

	insert := func(courier, resi string) error {
		return db.Transaction(func(tx *gorm.DB) error {
			return tx.Exec(`INSERT INTO shipment_trackings (courier_code, resi, read_at) VALUES (?, ?, NOW())`,
				courier, resi).Error
		})
	}

	for _, row := range [][2]string{{"jne", "JP1"}, {"jnt", "JP1"}, {"jne", "jp1"}} {
		err := insert(row[0], row[1])
		if err != nil {
			t.Fatalf("insert %v: %v", row, err)
		}
	}

	err := insert("jne", "JP1")
	if !errors.Is(err, gorm.ErrDuplicatedKey) {
		t.Fatalf("a second jne JP1 row: %v, want a duplicate key", err)
	}
}
