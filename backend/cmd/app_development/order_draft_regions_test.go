package main

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/region_service/region_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/region_service/region_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// plantRegion writes one region row; parents first (parent_code is a real self-FK).
func plantRegion(t *testing.T, db *gorm.DB, code, parent string, level int, name, kodePos string) {
	t.Helper()

	row := region_service_models.Region{Code: code, Level: level, Name: name}
	if parent != "" {
		row.ParentCode = &parent
	}

	if kodePos != "" {
		row.KodePos = &kodePos
	}

	err := db.Create(&row).Error
	if err != nil {
		t.Fatalf("plant region %s: %v", code, err)
	}
}

// THE DRAFT ADDRESS IS PRE-FILLED THROUGH THE REAL WIRING (the-cs-edits-the-whole-address-before-create): a draft
// pushed with the marketplace's "KAB. BOGOR" opens with region_service's one matching place as `region_match`, codes
// and the region list's spelling; the twin Bogor a prefix-less scrape could mean opens with none. The only place the
// selling read and the region matcher meet a database together.
func TestDraftRegionMatcher_PrefillsADraftsAddressFromTheRegionList(t *testing.T) {
	db := san_testdb.DB(t)

	plantRegion(t, db, "98", "", 1, "Jawa Barat Uji", "")
	plantRegion(t, db, "98.01", "98", 2, "Kabupaten Bogor", "")
	plantRegion(t, db, "98.01.01", "98.01", 3, "Bogor Barat", "")
	plantRegion(t, db, "98.01.01.1001", "98.01.01", 4, "Menteng", "16111")
	plantRegion(t, db, "98.71", "98", 2, "Kota Bogor", "")
	plantRegion(t, db, "98.71.01", "98.71", 3, "Bogor Barat", "")
	plantRegion(t, db, "98.71.01.1001", "98.71.01", 4, "Menteng", "16112")

	drafts := selling_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil,
		NewDraftRegionMatcher(region_v1.NewService(db)), nil)
	ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: 7})

	pushed := func(ref, kabupaten string) *sellingv1.OrderDraft {
		t.Helper()

		res, err := drafts.OrderDraftPush(ctx, connect.NewRequest(&sellingv1.OrderDraftPushRequest{
			TeamId: 2, Source: "scraper-app", ExternalId: ref, CustomerName: "Budi",
			Address: &sellingv1.OrderAddress{
				ProvinsiName: "JAWA BARAT UJI", KabupatenName: kabupaten, KecamatanName: "Bogor Barat",
				DesaName: "Menteng", AddressLine: "Jl. Raya 1",
			},
		}))
		if err != nil {
			t.Fatalf("OrderDraftPush %s: %v", ref, err)
		}

		detail, err := drafts.OrderDraftDetail(ctx, connect.NewRequest(&sellingv1.OrderDraftDetailRequest{
			TeamId: 2, DraftId: res.Msg.GetDraft().GetId(),
		}))
		if err != nil {
			t.Fatalf("OrderDraftDetail %s: %v", ref, err)
		}

		return detail.Msg.GetDraft()
	}

	certain := pushed("SHP-KAB", "KAB. BOGOR")

	match := certain.GetRegionMatch()
	if match.GetKabupatenCode() != "98.01" || match.GetDesaCode() != "98.01.01.1001" ||
		match.GetKabupatenName() != "Kabupaten Bogor" || match.GetKodePos() != "16111" {
		t.Fatalf("region_match = %+v — want Menteng of Kabupaten Bogor", match)
	}

	if certain.GetAddress().GetKabupatenName() != "KAB. BOGOR" {
		t.Fatalf("the draft's text became %q — it must stay as the app read it", certain.GetAddress().GetKabupatenName())
	}

	if unsure := pushed("SHP-ANY", "Bogor"); unsure.GetRegionMatch() != nil {
		t.Fatalf("a Bogor that fits two places was pre-filled with %+v", unsure.GetRegionMatch())
	}
}

// A DRAFT WITH NO DESA PRE-FILLS ITS THREE CERTAIN LEVELS, through the real wiring: a Shopee-shaped push (provinsi,
// kabupaten, kecamatan, a kode pos, no desa) passes the request's validation with its blank desa, and opens with
// region_service's one kecamatan as `region_match` — codes and the region list's spelling, desa and kode pos empty —
// while the draft's own postcode stays on `address`. Two levels (the kecamatan blank too) are never pre-filled.
func TestDraftRegionMatcher_ADraftWithNoDesaPrefillsThreeLevels(t *testing.T) {
	db := san_testdb.DB(t)

	plantRegion(t, db, "98", "", 1, "Jawa Barat Uji", "")
	plantRegion(t, db, "98.01", "98", 2, "Kabupaten Bogor", "")
	plantRegion(t, db, "98.01.01", "98.01", 3, "Bogor Barat", "")
	plantRegion(t, db, "98.01.01.1001", "98.01.01", 4, "Menteng", "16111")
	plantRegion(t, db, "98.01.01.1002", "98.01.01", 4, "Cilendek", "16112")

	drafts := selling_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil,
		NewDraftRegionMatcher(region_v1.NewService(db)), nil)
	ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: 7})

	pushed := func(ref, kecamatan string) *sellingv1.OrderDraft {
		t.Helper()

		res, err := drafts.OrderDraftPush(ctx, connect.NewRequest(&sellingv1.OrderDraftPushRequest{
			TeamId: 2, Source: "scraper-app", ExternalId: ref, CustomerName: "Budi",
			Address: &sellingv1.OrderAddress{
				ProvinsiName: "JAWA BARAT UJI", KabupatenName: "KAB. BOGOR", KecamatanName: kecamatan,
				KodePos: "16119", AddressLine: "Jl. Raya 1",
			},
		}))
		if err != nil {
			t.Fatalf("OrderDraftPush %s: %v", ref, err)
		}

		detail, err := drafts.OrderDraftDetail(ctx, connect.NewRequest(&sellingv1.OrderDraftDetailRequest{
			TeamId: 2, DraftId: res.Msg.GetDraft().GetId(),
		}))
		if err != nil {
			t.Fatalf("OrderDraftDetail %s: %v", ref, err)
		}

		return detail.Msg.GetDraft()
	}

	three := pushed("SHP-NODESA", "BOGOR BARAT")

	match := three.GetRegionMatch()
	if match.GetProvinsiCode() != "98" || match.GetKabupatenCode() != "98.01" || match.GetKecamatanCode() != "98.01.01" ||
		match.GetKecamatanName() != "Bogor Barat" || match.GetKabupatenName() != "Kabupaten Bogor" {
		t.Fatalf("region_match = %+v — want Bogor Barat of Kabupaten Bogor", match)
	}

	if match.GetDesaCode() != "" || match.GetDesaName() != "" || match.GetKodePos() != "" {
		t.Fatalf("region_match = %+v — a draft with no desa gets no desa and no kode pos from the region list", match)
	}

	if three.GetAddress().GetKodePos() != "16119" {
		t.Fatalf("the draft's postcode became %q — it must stay as the app read it", three.GetAddress().GetKodePos())
	}

	if two := pushed("SHP-TWOLEVELS", ""); two.GetRegionMatch() != nil {
		t.Fatalf("a draft naming two levels was pre-filled with %+v", two.GetRegionMatch())
	}
}

// THE KODE POS PICKS THE DESA WHEN IT NAMES EXACTLY ONE IN THE MATCHED KECAMATAN, through the real wiring: a draft with no
// desa whose postcode ONE desa of its kecamatan carries opens with that desa as `region_match` — full ancestry, the
// region list's spelling and kode pos — while a postcode two desa carry, one another kecamatan's desa carries, and one
// too long for the request (dropped at the seam, never costing the names' match) keep the three levels.
func TestDraftRegionMatcher_ADraftsKodePosPicksItsDesa(t *testing.T) {
	db := san_testdb.DB(t)

	plantRegion(t, db, "98", "", 1, "Jawa Barat Uji", "")
	plantRegion(t, db, "98.01", "98", 2, "Kabupaten Bogor", "")
	plantRegion(t, db, "98.01.01", "98.01", 3, "Bogor Barat", "")
	plantRegion(t, db, "98.01.01.1001", "98.01.01", 4, "Menteng", "16111")
	plantRegion(t, db, "98.01.01.1002", "98.01.01", 4, "Cilendek", "16112")
	plantRegion(t, db, "98.01.01.1003", "98.01.01", 4, "Semplak", "16112")
	plantRegion(t, db, "98.01.02", "98.01", 3, "Cibinong", "")
	plantRegion(t, db, "98.01.02.1001", "98.01.02", 4, "Pakansari", "16915")

	drafts := selling_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil,
		NewDraftRegionMatcher(region_v1.NewService(db)), nil)
	ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: 7})

	pushed := func(ref, kodePos string) *sellingv1.OrderDraft {
		t.Helper()

		res, err := drafts.OrderDraftPush(ctx, connect.NewRequest(&sellingv1.OrderDraftPushRequest{
			TeamId: 2, Source: "scraper-app", ExternalId: ref, CustomerName: "Budi",
			Address: &sellingv1.OrderAddress{
				ProvinsiName: "JAWA BARAT UJI", KabupatenName: "KAB. BOGOR", KecamatanName: "BOGOR BARAT",
				KodePos: kodePos, AddressLine: "Jl. Raya 1",
			},
		}))
		if err != nil {
			t.Fatalf("OrderDraftPush %s: %v", ref, err)
		}

		detail, err := drafts.OrderDraftDetail(ctx, connect.NewRequest(&sellingv1.OrderDraftDetailRequest{
			TeamId: 2, DraftId: res.Msg.GetDraft().GetId(),
		}))
		if err != nil {
			t.Fatalf("OrderDraftDetail %s: %v", ref, err)
		}

		return detail.Msg.GetDraft()
	}

	picked := pushed("SHP-ONEDESA", "16111")

	match := picked.GetRegionMatch()
	if match.GetProvinsiCode() != "98" || match.GetKabupatenCode() != "98.01" || match.GetKecamatanCode() != "98.01.01" ||
		match.GetDesaCode() != "98.01.01.1001" || match.GetDesaName() != "Menteng" || match.GetKodePos() != "16111" ||
		match.GetKabupatenName() != "Kabupaten Bogor" {
		t.Fatalf("region_match = %+v — want Menteng of Bogor Barat, the one desa carrying 16111", match)
	}

	if picked.GetAddress().GetDesaName() != "" || picked.GetAddress().GetKodePos() != "16111" {
		t.Fatalf("address = %+v — the draft's own text and postcode must stay as the app read them", picked.GetAddress())
	}

	for ref, kodePos := range map[string]string{
		"SHP-TWODESA":   "16112",
		"SHP-OTHERKEC":  "16915",
		"SHP-LONGPOST":  "16111 Bogor Barat",
		"SHP-NOPOSTAL":  "",
		"SHP-NOSUCHONE": "16119",
	} {
		match := pushed(ref, kodePos).GetRegionMatch()
		if match.GetKecamatanCode() != "98.01.01" || match.GetDesaCode() != "" || match.GetKodePos() != "" {
			t.Fatalf("%s (%q): region_match = %+v — want Bogor Barat's three levels, no desa", ref, kodePos, match)
		}
	}
}
