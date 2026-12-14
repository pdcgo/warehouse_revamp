package inventory_v1_test

import (
	"slices"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/descriptorpb"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// A RESI ANOTHER TEAM'S RESTOCK HOLDS — the form's warning (a-reference-in-use-stops-the-restock-form, its 🔄 2026-12-09,
// owner B): whether a restock of any OTHER team, not cancelled, carries the resi — letter case and the spaces around it
// aside — answered yes or no, and nothing else. This team's own restocks are 00048's refusal
// (restock_reference_in_use_test.go), never this answer.

const refThirdTeam uint64 = 4

// heldByOther asks as `team`, and returns the whole answer.
func heldByOther(t *testing.T, svc *inventory_v1.Service, team uint64, receipt string) *inventoryv1.RestockReceiptHeldByOtherTeamResponse {
	t.Helper()

	res, err := svc.RestockReceiptHeldByOtherTeam(ctxUser(1), connect.NewRequest(&inventoryv1.RestockReceiptHeldByOtherTeamRequest{
		TeamId: team, Receipt: receipt,
	}))
	if err != nil {
		t.Fatalf("ask %q as team %d: %v", receipt, team, err)
	}

	return res.Msg
}

func wantHeld(t *testing.T, svc *inventory_v1.Service, team uint64, receipt string, want bool) {
	t.Helper()

	got := heldByOther(t, svc, team, receipt).GetHeld()
	if got != want {
		t.Fatalf("team %d asks %q: held = %v, want %v", team, receipt, got, want)
	}
}

// ANOTHER TEAM'S LIVE RESTOCK HOLDS IT — in every status but cancelled: on its way, arrived, accepted, lost (a lost box
// may still turn up).
func TestRestockReceiptHeldByOtherTeam_AnotherTeamsLiveRestockHoldsIt(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	wantHeld(t, svc, refTeam, "HBOT-JNT-0001", false)

	mustRefCreate(t, svc, refOtherTeam, "HBOT-JNT-0001", "")
	wantHeld(t, svc, refTeam, "HBOT-JNT-0001", true)

	for _, status := range []string{"arrived", "accepted", "lost"} {
		receipt := "HBOT-" + status
		r := mustRefCreate(t, svc, refOtherTeam, receipt, "")
		setRestockStatus(t, db, r.GetId(), status)

		wantHeld(t, svc, refTeam, receipt, true)
	}
}

// A CANCELLED RESTOCK HOLDS NOTHING — its parcel never came. Through the real cancel.
func TestRestockReceiptHeldByOtherTeam_ACancelledOneHoldsNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	r := mustRefCreate(t, svc, refOtherTeam, "HBOT-CANCEL-1", "")
	wantHeld(t, svc, refTeam, "HBOT-CANCEL-1", true)

	_, err := svc.RestockRequestCancel(ctxUser(1), connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
		TeamId: refOtherTeam, RequestId: r.GetId(),
	}))
	if err != nil {
		t.Fatalf("cancel: %v", err)
	}

	wantHeld(t, svc, refTeam, "HBOT-CANCEL-1", false)
}

// THIS TEAM'S OWN RESTOCK IS NOT THE ANSWER — that is the per-team rule's (00048 refuses it, the form's danger shows it).
// Held by this team only: no; by this team and another: yes; the other team asking about this team's: yes.
func TestRestockReceiptHeldByOtherTeam_ThisTeamsOwnIsNotTheAnswer(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mustRefCreate(t, svc, refTeam, "HBOT-OWN-1", "")
	wantHeld(t, svc, refTeam, "HBOT-OWN-1", false)
	wantHeld(t, svc, refOtherTeam, "HBOT-OWN-1", true)

	mustRefCreate(t, svc, refOtherTeam, "HBOT-OWN-1", "")
	wantHeld(t, svc, refTeam, "HBOT-OWN-1", true)
}

// THE MATCH IS 00048's: exact, letter case and the spaces around it aside, on either side; a near value, or another
// team's ORDER ID equal to the resi, is no match; an empty or spaces-only resi is held by nobody, however many restocks
// carry none.
func TestRestockReceiptHeldByOtherTeam_CaseAndSpacesAside(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	mustRefCreate(t, svc, refOtherTeam, "  HBOT-Scp7777 ", "HBOT-INV-77")
	mustRefCreate(t, svc, refOtherTeam, "", "")
	mustRefCreate(t, svc, refOtherTeam, "   ", "")

	for receipt, want := range map[string]bool{
		"HBOT-Scp7777":     true,
		"hbot-scp7777":     true,
		"  HBOT-SCP7777  ": true,
		"HBOT-SCP77770":    false,
		"HBOT-SCP777":      false,
		"HBOT-SCP 7777":    false,
		"HBOT-INV-77":      false,
		"":                 false,
		"   ":              false,
	} {
		wantHeld(t, svc, refTeam, receipt, want)
	}
}

// WHAT THE ANSWER LEAKS: nothing but `held`. The response has one field, a bool; its bytes on the wire are exactly
// `held: true` — whichever team, restock and status hold the resi — and exactly empty when nobody does.
func TestRestockReceiptHeldByOtherTeam_TheAnswerIsYesOrNoOnly(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	fields := (&inventoryv1.RestockReceiptHeldByOtherTeamResponse{}).ProtoReflect().Descriptor().Fields()
	if fields.Len() != 1 || fields.Get(0).Name() != "held" || fields.Get(0).Kind() != protoreflect.BoolKind {
		t.Fatalf("the answer carries more than a yes or no: %d fields", fields.Len())
	}

	yes, err := proto.Marshal(&inventoryv1.RestockReceiptHeldByOtherTeamResponse{Held: true})
	if err != nil {
		t.Fatal(err)
	}

	ongoingOne := mustRefCreate(t, svc, refOtherTeam, "HBOT-LEAK-1", "HBOT-LEAK-INV-1")
	acceptedOne := mustRefCreate(t, svc, refThirdTeam, "HBOT-LEAK-2", "HBOT-LEAK-INV-2")
	setRestockStatus(t, db, acceptedOne.GetId(), "accepted")

	for _, receipt := range []string{"HBOT-LEAK-1", "HBOT-LEAK-2"} {
		got, marshalErr := proto.Marshal(heldByOther(t, svc, refTeam, receipt))
		if marshalErr != nil {
			t.Fatal(marshalErr)
		}

		if string(got) != string(yes) {
			t.Fatalf("%q: the answer's bytes %x are not exactly held=true %x", receipt, got, yes)
		}
	}

	no, err := proto.Marshal(heldByOther(t, svc, refTeam, "HBOT-LEAK-NOBODY"))
	if err != nil {
		t.Fatal(err)
	}

	if len(no) != 0 {
		t.Fatalf("nobody holds it, yet the answer carries bytes: %x", no)
	}

	// The holders exist as made: the answer said nothing of them, not that they are not there.
	if ongoingOne.GetId() == 0 || acceptedOne.GetId() == 0 {
		t.Fatal("the holders were not raised")
	}
}

// WHO MAY ASK: exactly the roles that raise a restock (RestockRequestCreate's) — the selling form asks it — scoped to the
// asking team. A read: marked NO_SIDE_EFFECTS.
func TestRestockReceiptHeldByOtherTeam_Policy(t *testing.T) {
	message := func(name protoreflect.FullName) protoreflect.MessageDescriptor {
		desc, err := protoregistry.GlobalFiles.FindDescriptorByName(name)
		if err != nil {
			t.Fatal(err)
		}

		return desc.(protoreflect.MessageDescriptor)
	}

	ask := san_auth.PolicyOf(message("warehouse.inventory.v1.RestockReceiptHeldByOtherTeamRequest"))
	create := san_auth.PolicyOf(message("warehouse.inventory.v1.RestockRequestCreateRequest"))

	if ask == nil || create == nil {
		t.Fatal("a policy is missing")
	}

	if !slices.Equal(ask.GetRoles(), create.GetRoles()) {
		t.Fatalf("roles = %v, want RestockRequestCreate's %v", ask.GetRoles(), create.GetRoles())
	}

	method, err := protoregistry.GlobalFiles.FindDescriptorByName(
		"warehouse.inventory.v1.RestockRequestService.RestockReceiptHeldByOtherTeam",
	)
	if err != nil {
		t.Fatal(err)
	}

	opts, _ := method.(protoreflect.MethodDescriptor).Options().(*descriptorpb.MethodOptions)
	if opts.GetIdempotencyLevel() != descriptorpb.MethodOptions_NO_SIDE_EFFECTS {
		t.Fatal("RestockReceiptHeldByOtherTeam must be marked NO_SIDE_EFFECTS")
	}
}
