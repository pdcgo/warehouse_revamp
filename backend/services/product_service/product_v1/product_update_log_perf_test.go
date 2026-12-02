//go:build perfaudit

// Performance audit (the audit-rpc-performance skill) for THE RIWAYAT LINE A ROOT EDIT WRITES (backlog #179 part B,
// a-root-edit-of-a-product-writes-a-riwayat-line): ProductUpdate as an override reads the row under its lock (and the
// gallery, when the pictures are replaced) and appends one `updated` line to product_logs; the team's own edit does
// neither. On the bundle audit's seed (10 000 products over forty teams) plus 50 000 `code_changed` history lines (five
// per product, so both product_logs indexes are a realistic size), ONE process, ONE seed:
//
//   - BEFORE — the team's Owner renaming a product (no read, no line: today's path for everyone);
//   - AFTER  — Root renaming it from outside the team (the locked read + the INSERT), and Root replacing the pictures too
//     (the gallery read + the line);
//
// each a fresh name per run, so every call changes something and writes its line. Wall, DB time and query count per run,
// the median; the AFTER side's SELECTs EXPLAINed (both are by primary / foreign key).
//
//	go test -tags perfaudit -p 1 -count=1 -timeout 15m -run 'TestPerf_ProductUpdateRiwayatLine' -v ./backend/services/product_service/product_v1/
package product_v1_test

import (
	"fmt"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
)

func TestPerf_ProductUpdateRiwayatLine(t *testing.T) {
	svc, db, probe, seed := perfService(t)
	own := seed.products[perfBundleTeam]

	// Five code changes per product — the history the card pages through.
	logs := make([]product_service_models.ProductLog, 0, 5*len(own)*perfBundleTeams)
	for team, ids := range seed.products {
		for _, id := range ids {
			for step := range 5 {
				logs = append(logs, product_service_models.ProductLog{
					ProductID: id,
					Kind:      product_service_models.ProductLogCodeChanged,
					OldCode:   fmt.Sprintf("OLD%d-%d-%d", step, team, id),
					NewCode:   fmt.Sprintf("NEW%d-%d-%d", step, team, id),
					ActorID:   61,
				})
			}
		}
	}
	san_perf.SeedRows(t, db, &logs)
	t.Logf("seeded %d history lines", len(logs))

	target := own[len(own)/2]
	owner := scopedAs(61, perfBundleTeam, role_basev1.Role_ROLE_SELLING_OWNER)
	root := scopedAs(rlRoot, perfBundleTeam, role_basev1.Role_ROLE_UNSPECIFIED)

	run := 0
	rename := func(label string) func() error {
		return func() error {
			run++

			_, err := svc.ProductUpdate(owner, connect.NewRequest(&productv1.ProductUpdateRequest{
				TeamId: perfBundleTeam, ProductId: target, Name: proto.String(fmt.Sprintf("%s %d", label, run)),
			}))

			return err
		}
	}

	measure(t, probe, "ProductUpdate BEFORE — the team's own rename (no line)", rename("Owner"))

	measure(t, probe, "ProductUpdate AFTER — Root's rename (locked read + line)", func() error {
		run++

		_, err := svc.ProductUpdate(root, connect.NewRequest(&productv1.ProductUpdateRequest{
			TeamId: perfBundleTeam, ProductId: target, Name: proto.String(fmt.Sprintf("Root %d", run)),
		}))

		return err
	})

	measure(t, probe, "ProductUpdate AFTER — Root's rename + 5 pictures (locked read + gallery read + line)", func() error {
		run++

		images := make([]*productv1.ProductImage, 0, 5)
		for i := range 5 {
			images = append(images, &productv1.ProductImage{Url: fmt.Sprintf("https://cdn/p-%d-%d.jpg", run, i)})
		}

		_, err := svc.ProductUpdate(root, connect.NewRequest(&productv1.ProductUpdateRequest{
			TeamId: perfBundleTeam, ProductId: target, Name: proto.String(fmt.Sprintf("Root %d", run)),
			Images: &productv1.ProductImages{Items: images},
		}))

		return err
	})

	// The AFTER side's statements: the locked read and the gallery read (both by key), then the line's INSERT.
	explainReads(t, db, probe)

	// The BEFORE side again, after the AFTER runs — so a warm-cache drift shows rather than reads as the line's cost.
	measure(t, probe, "ProductUpdate BEFORE (again) — the team's own rename (no line)", rename("Owner"))

	var lines int64

	err := db.
		Model(&product_service_models.ProductLog{}).
		Where("product_id = ? AND kind = ?", target, product_service_models.ProductLogUpdated).
		Count(&lines).
		Error
	if err != nil {
		t.Fatal(err)
	}

	// 6 Root renames + 6 Root renames with pictures (one warm-up + five each); the team's own wrote none.
	if lines != 12 {
		t.Fatalf("%d `updated` lines, want 12 — one per Root edit, none for the Owner's", lines)
	}
}
