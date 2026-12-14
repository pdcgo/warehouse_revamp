//go:build raceaudit

// Concurrency audit for THE RIWAYAT LINE A ROOT EDIT WRITES (backlog #179 part B, a-root-edit-of-a-product-writes-a-riwayat-line):
// ProductUpdate, as an override, reads the product under its row's lock (FOR NO KEY UPDATE — the lock its own UPDATE
// takes) before it writes, and appends one `updated` line in the same transaction.
//
//   - several Root edits of one product at the same second: they serialise on the row, so the lines CHAIN — each line's
//     "old" name is the previous line's "new", the first the name before them all, the last the product's name now. Read
//     without the lock, two edits would both say they replaced the same name;
//   - a refused Root edit (a correction onto a taken code) commits nothing: no line, the name as it was — the line is in
//     the edit's transaction, never written beside it.
//
// Build-tagged so it never runs beside the rolling-back tests: san_race COMMITS. It empties the product tables (as the
// tag and bundle audits do).
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestRace_ProductUpdate' -v ./backend/services/product_service/product_v1/
package product_v1_test

import (
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
	product_v1 "github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

func raceEditHarness(t *testing.T) (*san_race.Harness, *product_v1.Service) {
	t.Helper()

	h := san_race.New(t, "product_logs", "product_reprint_waits", "product_tag_links", "bundle_products", "bundles",
		"product_images", "products")

	return h, newService(t, h.DB())
}

func raceEditProduct(t *testing.T, db *gorm.DB, round int, code string) uint64 {
	t.Helper()

	p := product_service_models.Product{
		TeamID: melati, ProductCode: fmt.Sprintf("T12-%s-%d-%d", code, round, time.Now().UnixNano()), Name: "Nama awal",
	}

	err := db.Create(&p).Error
	if err != nil {
		t.Fatalf("seed product: %v", err)
	}

	return p.ID
}

// raceEditLines is the product's committed history, oldest first.
func raceEditLines(t *testing.T, db *gorm.DB, productID uint64) []product_service_models.ProductLog {
	t.Helper()

	var rows []product_service_models.ProductLog

	err := db.
		Where("product_id = ?", productID).
		Order("id ASC").
		Find(&rows).
		Error
	if err != nil {
		t.Fatal(err)
	}

	return rows
}

// EIGHT ROOT EDITS OF ONE PRODUCT AT ONCE, each renaming it: every edit lands, one line each, and the lines chain.
func TestRace_ProductUpdate_RootEditsOfOneProductChain(t *testing.T) {
	h, svc := raceEditHarness(t)
	root := scopedAs(rlRoot, melati, role_basev1.Role_ROLE_UNSPECIFIED)

	const callers = 8

	for round := range 5 {
		id := raceEditProduct(t, h.DB(), round, "CHAIN")

		res := h.Race(t, callers, func(i int) error {
			_, err := svc.ProductUpdate(root, connect.NewRequest(&productv1.ProductUpdateRequest{
				TeamId: melati, ProductId: id, Name: proto.String(fmt.Sprintf("Nama %d-%d", round, i)),
			}))

			return err
		})

		if res.Failed() != 0 {
			res.Report(t)
			t.Fatalf("round %d: %d edits failed", round, res.Failed())
		}

		lines := raceEditLines(t, h.DB(), id)
		if len(lines) != callers {
			t.Fatalf("round %d: %d lines, want %d — one per edit", round, len(lines), callers)
		}

		prev := "Nama awal"

		for i, line := range lines {
			if len(line.Changes) != 1 || line.Changes[0].Field != product_service_models.ProductLogFieldName {
				t.Fatalf("round %d line %d: changes %+v, want the name alone", round, i, line.Changes)
			}

			if line.Changes[0].Old != prev {
				t.Fatalf("round %d line %d: old name %q, want %q — two edits read the same name (no row lock)", round, i,
					line.Changes[0].Old, prev)
			}

			prev = line.Changes[0].New
		}

		var p product_service_models.Product

		err := h.DB().First(&p, id).Error
		if err != nil {
			t.Fatal(err)
		}

		if p.Name != prev {
			t.Fatalf("round %d: the product is named %q, the last line says %q", round, p.Name, prev)
		}
	}
}

// A REFUSED ROOT EDIT COMMITS NOTHING: a rename sent with a correction onto a code another product holds is
// AlreadyExists, and on the committed database there is no line and the name is as it was.
func TestRace_ProductUpdate_ARefusedRootEditCommitsNoLine(t *testing.T) {
	h, svc := raceEditHarness(t)
	root := scopedAs(rlRoot, melati, role_basev1.Role_ROLE_UNSPECIFIED)

	id := raceEditProduct(t, h.DB(), 0, "REFUSED")
	taken := raceEditProduct(t, h.DB(), 1, "TAKEN")

	var holder product_service_models.Product

	err := h.DB().First(&holder, taken).Error
	if err != nil {
		t.Fatal(err)
	}

	_, err = svc.ProductUpdate(root, connect.NewRequest(&productv1.ProductUpdateRequest{
		TeamId: melati, ProductId: id, Name: proto.String("Nama baru"),
		ProductCodePart: proto.String(holder.ProductCode[len("T12-"):]),
	}))
	if codeOf(err) != connect.CodeAlreadyExists {
		t.Fatalf("a correction onto a taken code = %v, want AlreadyExists", err)
	}

	if lines := raceEditLines(t, h.DB(), id); len(lines) != 0 {
		t.Fatalf("a refused edit committed %d history lines: %+v", len(lines), lines)
	}

	var p product_service_models.Product

	err = h.DB().First(&p, id).Error
	if err != nil {
		t.Fatal(err)
	}

	if p.Name != "Nama awal" {
		t.Fatalf("a refused edit renamed the product to %q", p.Name)
	}
}
