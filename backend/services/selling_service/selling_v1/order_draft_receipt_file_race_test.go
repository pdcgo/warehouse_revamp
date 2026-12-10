//go:build raceaudit

// Concurrency audit for the draft's label file (the audit-sql skill) — the-panel-uploads-the-label-file
// (san_warehouse_extension_decision.md, owner A, 2026-12-09).
//
// The file rides the two draft writes as the resi does (order_draft_receipt_code_race_test.go): OrderDraftPush and
// OrderDraftUpdate each read the draft FOR UPDATE and write the three `receipt_*` columns in the same UPDATE as the
// draft's other fields — no new statement, no new lock. The two rules a lost race could break: an absent file never
// wipes one (pushes of one ref at once, the duplicate-key retry included), and a file a person attached is never
// overwritten by a push that read the touched set before the edit committed. Both are proved here.
//
//	go test -tags raceaudit -count=5 -run 'TestRace_OrderDraftLabelFile|TestInterleave_OrderDraftLabelFile' -v ./backend/services/selling_service/selling_v1/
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

// raceLabelPush is the panel's push of `ref` on the race team; label nil = it sent no file this time.
func raceLabelPush(svc *selling_v1.Service, ref string, label *sellingv1.OrderReceipt) error {
	msg := scrape()
	msg.TeamId = raceDraftTeam
	msg.ExternalId = ref
	msg.Receipt = label

	_, err := svc.OrderDraftPush(asUser(7), connect.NewRequest(msg))

	return err
}

// raceStoredLabel is the draft's document id and filename — the pair a lost race would tear apart.
func raceStoredLabel(t *testing.T, db *gorm.DB, ref string) string {
	t.Helper()

	var labels []string

	err := db.
		Raw(`SELECT receipt_document_id || '|' || receipt_filename FROM order_drafts WHERE team_id = ? AND external_id = ?`,
			raceDraftTeam, ref).
		Scan(&labels).
		Error
	if err != nil {
		t.Fatalf("read the label file of %s: %v", ref, err)
	}

	if len(labels) != 1 {
		t.Fatalf("%s: %d drafts, want exactly 1", ref, len(labels))
	}

	return labels[0]
}

// Eight pushes of one NEW ref at once, × 10 rounds — half carrying a file, half without. One creates the draft, the
// others lose the insert and take the merge (the duplicate-key retry) or queue on its lock. Every push lands, there is
// one draft, and its file is one a push SENT, its name with it: an absent file never wiped it, whichever order they ran.
func TestRace_OrderDraftLabelFile_AnAbsentFileNeverWipesIt(t *testing.T) {
	h := draftRaceHarness(t)
	svc := newService(t, h.DB())

	const pushes = 8

	for round := range 10 {
		ref := fmt.Sprintf("SHP-RACE-FILE-%d", round)
		sent := map[string]bool{}

		for i := 0; i < pushes; i += 2 {
			sent[fmt.Sprintf("doc-%d-%d|label-%d-%d.pdf", round, i, round, i)] = true
		}

		res := h.Race(t, pushes, func(i int) error {
			if i%2 == 1 {
				return raceLabelPush(svc, ref, nil)
			}

			return raceLabelPush(svc, ref, &sellingv1.OrderReceipt{
				DocumentId: fmt.Sprintf("doc-%d-%d", round, i),
				Filename:   fmt.Sprintf("label-%d-%d.pdf", round, i),
				MimeType:   "application/pdf",
			})
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() > 0 {
			t.Fatalf("round %d: %d pushes failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		if got := raceStoredLabel(t, h.DB(), ref); !sent[got] {
			t.Fatalf("round %d: the draft's file is %q — want one a push sent; an absent file wiped it", round, got)
		}
	}
}

// THE PROOF A PUSH NEVER OVERWRITES A FILE A PERSON IS ATTACHING. A holds the draft FOR UPDATE writing the person's file
// (marking it touched) and has not committed; B's push must wait on that row, then read the touched set and leave the
// person's file — not write the panel's over it.
func TestInterleave_OrderDraftLabelFile_APushWaitsForThePersonsEdit(t *testing.T) {
	h := draftRaceHarness(t)
	svc := newService(t, h.DB())

	const ref = "SHP-RACE-FILE-EDIT"

	err := raceLabelPush(svc, ref, &sellingv1.OrderReceipt{DocumentId: "doc-app-1", Filename: "app-1.pdf"})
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

	const push = "B pushes the panel's file on the same draft"

	sched := h.Interleave(t,
		san_race.Do("A", "A attaches the person's file — FOR UPDATE holds the draft", func(tx *gorm.DB) error {
			_, err := newService(t, tx).OrderDraftUpdate(asUser(7), connect.NewRequest(&sellingv1.OrderDraftUpdateRequest{
				TeamId: raceDraftTeam, DraftId: draftID,
				Receipt: &sellingv1.OrderReceipt{DocumentId: "doc-person-1", Filename: "person-1.jpg"},
			}))

			return err
		}),
		san_race.Block("B", push, func(tx *gorm.DB) error {
			return raceLabelPush(newService(t, tx), ref, &sellingv1.OrderReceipt{DocumentId: "doc-app-2", Filename: "app-2.pdf"})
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

	if got := raceStoredLabel(t, h.DB(), ref); got != "doc-person-1|person-1.jpg" {
		t.Fatalf("the draft's file is %q — want the person's doc-person-1; the push overwrote a touched field", got)
	}
}
