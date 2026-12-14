//go:build raceaudit

// Concurrency audit for the draft's resi (the audit-sql skill) — the draft carries the resi after all
// (san_warehouse_extension_decision.md#its-parts-talk-through-connectrpc-service-worker, 2026-12-08).
//
// The resi rides the two draft writes as they were: OrderDraftPush and OrderDraftUpdate each read the draft FOR UPDATE
// and write `receipt_code` in the same UPDATE as the draft's other fields — no new statement, no new lock. What the new
// column adds is two rules a lost race could break: an absent resi never wipes one (pushes of one ref at once, the
// duplicate-key retry included), and a resi a person corrected is never overwritten by a push that read the touched set
// before the edit committed. Both are proved here.
//
//	go test -tags raceaudit -count=5 -run 'TestRace_OrderDraftResi|TestInterleave_OrderDraftResi' -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"fmt"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// The race's drafting team — its own, so cleaning it can never touch a row another test owns.
const raceDraftTeam uint64 = 7_700_300

func draftRaceHarness(t *testing.T) *san_race.Harness {
	t.Helper()

	h := san_race.New(t)

	// order_draft_items and order_draft_addresses go by ON DELETE CASCADE.
	clean := func() {
		err := h.DB().Exec(`DELETE FROM order_drafts WHERE team_id = ?`, raceDraftTeam).Error
		if err != nil {
			t.Errorf("cleaning the race team's drafts: %v", err)
		}
	}

	clean()
	t.Cleanup(clean)

	return h
}

// racePush is the app's push of `ref` on the race team; resi nil = the app read none this time.
func racePush(svc *selling_v1.Service, ref string, resi *string) error {
	msg := scrape()
	msg.TeamId = raceDraftTeam
	msg.ExternalId = ref
	msg.ReceiptCode = resi

	_, err := svc.OrderDraftPush(asUser(7), connect.NewRequest(msg))

	return err
}

func raceStoredResi(t *testing.T, db *gorm.DB, ref string) string {
	t.Helper()

	var codes []string

	err := db.
		Raw(`SELECT receipt_code FROM order_drafts WHERE team_id = ? AND external_id = ?`, raceDraftTeam, ref).
		Scan(&codes).
		Error
	if err != nil {
		t.Fatalf("read the resi of %s: %v", ref, err)
	}

	if len(codes) != 1 {
		t.Fatalf("%s: %d drafts, want exactly 1", ref, len(codes))
	}

	return codes[0]
}

// Eight pushes of one NEW ref at once, × 10 rounds — half carrying a resi, half without. One creates the draft, the
// others lose the insert and take the merge (the duplicate-key retry) or queue on its lock. Every push lands, there is
// one draft, and its resi is one a push SENT: an absent one never wiped it, whichever order they ran in.
func TestRace_OrderDraftResi_AnAbsentResiNeverWipesIt(t *testing.T) {
	h := draftRaceHarness(t)
	svc := newService(t, h.DB())

	const pushes = 8

	for round := range 10 {
		ref := fmt.Sprintf("SHP-RACE-%d", round)
		sent := map[string]bool{}

		for i := 0; i < pushes; i += 2 {
			sent[fmt.Sprintf("JX-%d-%d", round, i)] = true
		}

		res := h.Race(t, pushes, func(i int) error {
			if i%2 == 1 {
				return racePush(svc, ref, nil)
			}

			resi := fmt.Sprintf("JX-%d-%d", round, i)

			return racePush(svc, ref, &resi)
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() > 0 {
			t.Fatalf("round %d: %d pushes failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		if got := raceStoredResi(t, h.DB(), ref); !sent[got] {
			t.Fatalf("round %d: the draft's resi is %q — want one a push sent; an absent resi wiped it", round, got)
		}
	}
}

// THE PROOF A PUSH NEVER OVERWRITES A RESI A PERSON IS CORRECTING. A holds the draft FOR UPDATE writing the person's
// resi (marking it touched) and has not committed; B's push must wait on that row, then read the touched set and leave
// the person's resi — not write the app's over it.
func TestInterleave_OrderDraftResi_APushWaitsForThePersonsEdit(t *testing.T) {
	h := draftRaceHarness(t)
	svc := newService(t, h.DB())

	const ref = "SHP-RACE-EDIT"

	appResi := "JX-APP-1"

	err := racePush(svc, ref, &appResi)
	if err != nil {
		t.Fatalf("seed push: %v", err)
	}

	var draftID uint64

	err = h.DB().
		Raw(`SELECT id FROM order_drafts WHERE team_id = ? AND external_id = ?`, raceDraftTeam, ref).
		Scan(&draftID).
		Error
	if err != nil || draftID == 0 {
		t.Fatalf("draft id: %d, %v", draftID, err)
	}

	const push = "B pushes the app's resi on the same draft"

	sched := h.Interleave(t,
		san_race.Do("A", "A corrects the resi — FOR UPDATE holds the draft", func(tx *gorm.DB) error {
			person := "JX-PERSON-1"

			_, err := newService(t, tx).OrderDraftUpdate(asUser(7), connect.NewRequest(&sellingv1.OrderDraftUpdateRequest{
				TeamId: raceDraftTeam, DraftId: draftID, ReceiptCode: &person,
			}))

			return err
		}),
		san_race.Block("B", push, func(tx *gorm.DB) error {
			later := "JX-APP-2"

			return racePush(newService(t, tx), ref, &later)
		}),
		san_race.Commit("A"),
		san_race.Commit("B"),
	)
	sched.Report(t)

	step := sched.Get(push)
	if !step.Blocked || !step.Released || step.Err != nil {
		t.Fatalf("B's push: blocked=%v released=%v err=%v — want it to wait on the edit, then land",
			step.Blocked, step.Released, step.Err)
	}

	if got := raceStoredResi(t, h.DB(), ref); got != "JX-PERSON-1" {
		t.Fatalf("the draft's resi is %q — want the person's JX-PERSON-1; the push overwrote a touched field", got)
	}
}
