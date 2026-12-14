package region_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	regionv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/region/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	region_v1 "github.com/pdcgo/warehouse_revamp/backend/services/region_service/region_v1"
)

// seedMatchTree plants the cases the matcher must tell apart:
//
//	Jawa Barat (32)
//	  Kabupaten Bogor (32.01)
//	    Cibinong (32.01.01) — Pakansari (…1001, 16915)
//	    Bogor Barat (32.01.02) — Menteng (…1001)                ← a twin of Kota Bogor's, by name
//	  Kota Bogor (32.71)
//	    Bogor Barat (32.71.01) — Menteng (…1001)
//	    Bogor Tengah (32.71.02) — Paledang (…1001, 16122)
//	Jambi (15)
//	  Kabupaten Tanjung Jabung Barat (15.07)
//	    Merlung (15.07.01) — Merlung (…1001) and Merlung (…2001)   ← two desa of one name in one kecamatan, as in the seed
//	Daerah Khusus Ibukota Jakarta (31)
//	  Kota Administrasi Jakarta Utara  (31.72, with the seed's trailing space)
//	    Koja (31.72.03) — Tugu Utara (…1001)
func seedMatchTree(t *testing.T, db *gorm.DB) {
	t.Helper()

	insertRegion(t, db, "32", "", 1, "Jawa Barat", "")
	insertRegion(t, db, "32.01", "32", 2, "Kabupaten Bogor", "")
	insertRegion(t, db, "32.01.01", "32.01", 3, "Cibinong", "")
	insertRegion(t, db, "32.01.01.1001", "32.01.01", 4, "Pakansari", "16915")
	insertRegion(t, db, "32.01.02", "32.01", 3, "Bogor Barat", "")
	insertRegion(t, db, "32.01.02.1001", "32.01.02", 4, "Menteng", "16111")
	insertRegion(t, db, "32.71", "32", 2, "Kota Bogor", "")
	insertRegion(t, db, "32.71.01", "32.71", 3, "Bogor Barat", "")
	insertRegion(t, db, "32.71.01.1001", "32.71.01", 4, "Menteng", "16111")
	insertRegion(t, db, "32.71.02", "32.71", 3, "Bogor Tengah", "")
	insertRegion(t, db, "32.71.02.1001", "32.71.02", 4, "Paledang", "16122")
	insertRegion(t, db, "15", "", 1, "Jambi", "")
	insertRegion(t, db, "15.07", "15", 2, "Kabupaten Tanjung Jabung Barat", "")
	insertRegion(t, db, "15.07.01", "15.07", 3, "Merlung", "")
	insertRegion(t, db, "15.07.01.1001", "15.07.01", 4, "Merlung", "36554")
	insertRegion(t, db, "15.07.01.2001", "15.07.01", 4, "Merlung", "36554")
	insertRegion(t, db, "31", "", 1, "Daerah Khusus Ibukota Jakarta", "")
	insertRegion(t, db, "31.72", "31", 2, "Kota Administrasi Jakarta Utara ", "")
	insertRegion(t, db, "31.72.03", "31.72", 3, "Koja", "")
	insertRegion(t, db, "31.72.03.1001", "31.72.03", 4, "Tugu Utara", "14260")
}

func match(t *testing.T, db *gorm.DB, provinsi, kabupaten, kecamatan, desa string) *regionv1.RegionMatchResponse {
	t.Helper()

	resp, err := newService(t, db).RegionMatch(context.Background(), connect.NewRequest(&regionv1.RegionMatchRequest{
		ProvinsiName:  provinsi,
		KabupatenName: kabupaten,
		KecamatanName: kecamatan,
		DesaName:      desa,
	}))
	if err != nil {
		t.Fatalf("RegionMatch: %v", err)
	}

	return resp.Msg
}

// The pre-fill: four names that name one place give that place — its codes, the region list's own spelling and the
// desa's kode pos — whatever the case and spacing the marketplace wrote them in.
func TestRegionMatch_ExactNamesGiveTheOnePlace(t *testing.T) {
	db := san_testdb.DB(t)
	seedMatchTree(t, db)

	got := match(t, db, "JAWA BARAT", "kabupaten  bogor", " Cibinong ", "pakansari")

	if got.GetMatches() != 1 || got.GetMatch() == nil {
		t.Fatalf("want one match, got %d (%+v)", got.GetMatches(), got.GetMatch())
	}

	m := got.GetMatch()
	if m.GetProvinsiCode() != "32" || m.GetKabupatenCode() != "32.01" || m.GetKecamatanCode() != "32.01.01" ||
		m.GetDesaCode() != "32.01.01.1001" {
		t.Fatalf("codes wrong: %+v", m)
	}

	if m.GetKabupatenName() != "Kabupaten Bogor" || m.GetDesaName() != "Pakansari" || m.GetKodePos() != "16915" {
		t.Fatalf("the region list's own names and kode pos expected: %+v", m)
	}
}

// Every way a marketplace writes the kabupaten's kind settles to the place's own; a kind that DISAGREES is no match.
func TestRegionMatch_KabupatenPrefixVariants(t *testing.T) {
	db := san_testdb.DB(t)
	seedMatchTree(t, db)

	for _, kabupaten := range []string{"Kabupaten Bogor", "Kab. Bogor", "KAB.Bogor", "Kab Bogor", "Bogor"} {
		got := match(t, db, "Jawa Barat", kabupaten, "Cibinong", "Pakansari")
		if got.GetMatches() != 1 || got.GetMatch().GetDesaCode() != "32.01.01.1001" {
			t.Fatalf("%q: want Pakansari of Kabupaten Bogor, got %d %+v", kabupaten, got.GetMatches(), got.GetMatch())
		}
	}

	for _, kabupaten := range []string{"Kota Bogor", "KOTA BOGOR"} {
		got := match(t, db, "Jawa Barat", kabupaten, "Bogor Tengah", "Paledang")
		if got.GetMatches() != 1 || got.GetMatch().GetDesaCode() != "32.71.02.1001" {
			t.Fatalf("%q: want Paledang of Kota Bogor, got %d %+v", kabupaten, got.GetMatches(), got.GetMatch())
		}
	}

	// Cibinong is the Kabupaten's — a Kota prefix names the other Bogor, where it is not.
	got := match(t, db, "Jawa Barat", "Kota Bogor", "Cibinong", "Pakansari")
	if got.GetMatches() != 0 || got.GetMatch() != nil {
		t.Fatalf("a disagreeing prefix must not match: %d %+v", got.GetMatches(), got.GetMatch())
	}

	// Jakarta's "Kota Administrasi …" (and the seed's trailing space) answer to plain "Kota Jakarta Utara".
	got = match(t, db, "Daerah Khusus Ibukota Jakarta", "Kota Jakarta Utara", "Koja", "Tugu Utara")
	if got.GetMatches() != 1 || got.GetMatch().GetDesaCode() != "31.72.03.1001" {
		t.Fatalf("Kota Administrasi: want Tugu Utara, got %d %+v", got.GetMatches(), got.GetMatch())
	}
}

// Ambiguous is no pre-fill: a prefix-less name that fits a Kota and a Kabupaten, or two desa of one name in one
// kecamatan. The count says it was several, not none.
func TestRegionMatch_AmbiguousGivesNoPlace(t *testing.T) {
	db := san_testdb.DB(t)
	seedMatchTree(t, db)

	got := match(t, db, "Jawa Barat", "Bogor", "Bogor Barat", "Menteng")
	if got.GetMatches() != 2 || got.GetMatch() != nil {
		t.Fatalf("Bogor with no prefix fits both: want 2 and no match, got %d %+v", got.GetMatches(), got.GetMatch())
	}

	// The prefix settles it.
	got = match(t, db, "Jawa Barat", "Kab. Bogor", "Bogor Barat", "Menteng")
	if got.GetMatches() != 1 || got.GetMatch().GetDesaCode() != "32.01.02.1001" {
		t.Fatalf("Kab. settles it: got %d %+v", got.GetMatches(), got.GetMatch())
	}

	got = match(t, db, "Jambi", "Kabupaten Tanjung Jabung Barat", "Merlung", "Merlung")
	if got.GetMatches() != 2 || got.GetMatch() != nil {
		t.Fatalf("two Merlung desa: want 2 and no match, got %d %+v", got.GetMatches(), got.GetMatch())
	}
}

// A DRAFT WITH NO DESA PRE-FILLS ITS THREE CERTAIN LEVELS (the-cs-edits-the-whole-address-before-create): a blank desa
// asks provinsi + kabupaten + kecamatan, by the same normalising, and answers the ONE kecamatan — its codes and the
// region list's own spelling, the desa and the kode pos empty (a kecamatan has none; the draft's postcode stays the
// form's).
func TestRegionMatch_ABlankDesaMatchesTheOneKecamatan(t *testing.T) {
	db := san_testdb.DB(t)
	seedMatchTree(t, db)

	got := match(t, db, "JAWA BARAT", "kab.  bogor", " cibinong ", "")
	if got.GetMatches() != 1 || got.GetMatch() == nil {
		t.Fatalf("want one kecamatan, got %d (%+v)", got.GetMatches(), got.GetMatch())
	}

	m := got.GetMatch()
	if m.GetProvinsiCode() != "32" || m.GetKabupatenCode() != "32.01" || m.GetKecamatanCode() != "32.01.01" {
		t.Fatalf("codes wrong: %+v", m)
	}

	if m.GetProvinsiName() != "Jawa Barat" || m.GetKabupatenName() != "Kabupaten Bogor" ||
		m.GetKecamatanName() != "Cibinong" {
		t.Fatalf("the region list's own names expected: %+v", m)
	}

	if m.GetDesaCode() != "" || m.GetDesaName() != "" || m.GetKodePos() != "" {
		t.Fatalf("a three-level match carries no desa and no kode pos: %+v", m)
	}

	// Two desa of one name made the four-level ask ambiguous; their ONE kecamatan is certain — the read is of
	// kecamatan rows, not of desa named like it.
	got = match(t, db, "Jambi", "Kabupaten Tanjung Jabung Barat", "Merlung", "")
	if got.GetMatches() != 1 || got.GetMatch().GetKecamatanCode() != "15.07.01" || got.GetMatch().GetDesaCode() != "" {
		t.Fatalf("Merlung kecamatan: want 15.07.01 and no desa, got %d %+v", got.GetMatches(), got.GetMatch())
	}

	// Jakarta's "Kota Administrasi …" (and the seed's trailing space) answer to plain "Kota Jakarta Utara" here too.
	got = match(t, db, "Daerah Khusus Ibukota Jakarta", "Kota Jakarta Utara", "Koja", "")
	if got.GetMatches() != 1 || got.GetMatch().GetKecamatanCode() != "31.72.03" {
		t.Fatalf("Kota Administrasi: want Koja, got %d %+v", got.GetMatches(), got.GetMatch())
	}
}

// Several kecamatan or none is no pre-fill, as with four names: a prefix-less kabupaten fitting the Kota and the
// Kabupaten that both hold a Bogor Barat (the prefix settles it), a kecamatan of the other Bogor, an alias.
func TestRegionMatch_ABlankDesaWithSeveralOrNoKecamatan(t *testing.T) {
	db := san_testdb.DB(t)
	seedMatchTree(t, db)

	got := match(t, db, "Jawa Barat", "Bogor", "Bogor Barat", "")
	if got.GetMatches() != 2 || got.GetMatch() != nil {
		t.Fatalf("Bogor Barat in both Bogors: want 2 and no match, got %d %+v", got.GetMatches(), got.GetMatch())
	}

	got = match(t, db, "Jawa Barat", "Kota Bogor", "Bogor Barat", "")
	if got.GetMatches() != 1 || got.GetMatch().GetKecamatanCode() != "32.71.01" || got.GetMatch().GetDesaCode() != "" {
		t.Fatalf("Kota settles it: got %d %+v", got.GetMatches(), got.GetMatch())
	}

	for _, c := range [][3]string{
		{"Jawa Barat", "Kabupaten Bogor", "Bogor Tengah"},
		{"DKI Jakarta", "Kota Jakarta Utara", "Koja"},
		{"Jawa Barat", "Kabupaten Bogor", "Cibinon"},
	} {
		got = match(t, db, c[0], c[1], c[2], "")
		if got.GetMatches() != 0 || got.GetMatch() != nil {
			t.Fatalf("%v: want no match, got %d %+v", c, got.GetMatches(), got.GetMatch())
		}
	}
}

// Fewer than three levels read NOTHING — not a candidate scan that the exact compare would empty afterwards (a blank
// kecamatan would be `LIKE '%'` over every kecamatan, up to the candidate cap) — and three levels read in the same two
// queries as four.
func TestRegionMatch_FewerThanThreeLevelsReadNothing(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	seedMatchTree(t, db)

	svc := region_v1.NewService(db)
	ask := func(provinsi, kabupaten, kecamatan, desa string) *regionv1.RegionMatchResponse {
		t.Helper()

		probe.Reset()

		resp, err := svc.RegionMatch(context.Background(), connect.NewRequest(&regionv1.RegionMatchRequest{
			ProvinsiName: provinsi, KabupatenName: kabupaten, KecamatanName: kecamatan, DesaName: desa,
		}))
		if err != nil {
			t.Fatalf("RegionMatch: %v", err)
		}

		return resp.Msg
	}

	for _, c := range [][4]string{
		{"Jawa Barat", "Kabupaten Bogor", "", ""},
		{"Jawa Barat", "Kabupaten Bogor", "", "Pakansari"},
		{"Jawa Barat", "", "Cibinong", ""},
		{"", "Kabupaten Bogor", "Cibinong", "Pakansari"},
	} {
		got := ask(c[0], c[1], c[2], c[3])
		if got.GetMatches() != 0 || probe.Count() != 0 {
			t.Fatalf("%v: want no match and no query, got %d after %d queries", c, got.GetMatches(), probe.Count())
		}
	}

	got := ask("Jawa Barat", "Kab. Bogor", "Cibinong", "")
	if got.GetMatches() != 1 || probe.Count() != 2 {
		t.Fatalf("three levels: want one match in two queries, got %d after %d", got.GetMatches(), probe.Count())
	}
}

// No match: a level spelled otherwise (no fuzzy guessing — an alias like "DKI Jakarta" is the person's to pick), a
// desa that is not there (never a fall back to its three levels — the draft named a place the list lacks), a kecamatan
// of another kabupaten, and a blank provinsi, kabupaten or kecamatan — two levels name too wide an area, a desa or not.
func TestRegionMatch_NoMatch(t *testing.T) {
	db := san_testdb.DB(t)
	seedMatchTree(t, db)

	cases := [][4]string{
		{"DKI Jakarta", "Kota Jakarta Utara", "Koja", "Tugu Utara"},
		{"Jawa Barat", "Kabupaten Bogor", "Cibinong", "Pakansar"},
		{"Jawa Barat", "Kabupaten Bogor", "Bogor Tengah", "Paledang"},
		{"Jawa Barat", "Kabupaten Bogor", "", ""},
		{"Jawa Barat", "Kabupaten Bogor", "", "Pakansari"},
		{"", "Kabupaten Bogor", "Cibinong", ""},
		{"Jawa Barat", "Kab.", "Cibinong", "Pakansari"},
		{"Jawa Barat", "Kab.", "Cibinong", ""},
	}

	for _, c := range cases {
		got := match(t, db, c[0], c[1], c[2], c[3])
		if got.GetMatches() != 0 || got.GetMatch() != nil {
			t.Fatalf("%v: want no match, got %d %+v", c, got.GetMatches(), got.GetMatch())
		}
	}
}

// seedKodePosTree is seedMatchTree with Cibinong's desa filled out the way the seed has them — one kode pos naming ONE
// desa (Pakansari 16915, Karadenan 16913) and one naming SEVERAL (16914, Pondok Rajeg and Tengah):
//
//	Kabupaten Bogor › Cibinong (32.01.01) — Pakansari 16915, Pondok Rajeg 16914, Tengah 16914, Karadenan 16913
//	Kabupaten Bogor › Bogor Barat (32.01.02) — Menteng 16111
//	Kota Bogor › Bogor Tengah (32.71.02) — Paledang 16122   ← a code no Cibinong desa carries, ONE desa elsewhere
func seedKodePosTree(t *testing.T, db *gorm.DB) {
	t.Helper()

	seedMatchTree(t, db)
	insertRegion(t, db, "32.01.01.1002", "32.01.01", 4, "Pondok Rajeg", "16914")
	insertRegion(t, db, "32.01.01.1003", "32.01.01", 4, "Tengah", "16914")
	insertRegion(t, db, "32.01.01.1004", "32.01.01", 4, "Karadenan", "16913")
}

func matchWithKodePos(
	t *testing.T,
	svc *region_v1.Service,
	provinsi, kabupaten, kecamatan, desa, kodePos string,
) *regionv1.RegionMatchResponse {
	t.Helper()

	resp, err := svc.RegionMatch(context.Background(), connect.NewRequest(&regionv1.RegionMatchRequest{
		ProvinsiName:  provinsi,
		KabupatenName: kabupaten,
		KecamatanName: kecamatan,
		DesaName:      desa,
		KodePos:       kodePos,
	}))
	if err != nil {
		t.Fatalf("RegionMatch: %v", err)
	}

	return resp.Msg
}

// wantCibinongOnly fails unless the answer is the three-level one: Cibinong with no desa and no kode pos.
func wantCibinongOnly(t *testing.T, label string, got *regionv1.RegionMatchResponse) {
	t.Helper()

	m := got.GetMatch()
	if got.GetMatches() != 1 || m.GetKecamatanCode() != "32.01.01" || m.GetKabupatenCode() != "32.01" ||
		m.GetDesaCode() != "" || m.GetDesaName() != "" || m.GetKodePos() != "" {
		t.Fatalf("%s: want Cibinong with no desa, got %d %+v", label, got.GetMatches(), m)
	}
}

// THE KODE POS PICKS THE DESA WHEN IT NAMES EXACTLY ONE IN THE MATCHED KECAMATAN (the-cs-edits-the-whole-address-before-
// create): a draft with no desa whose three names match ONE kecamatan, and whose kode pos ONE desa of that kecamatan
// carries, is answered with that desa — its full ancestry, codes, the region list's spelling and its kode pos, as four
// names would give. Trimmed first; in one extra query.
func TestRegionMatch_ABlankDesasKodePosPicksTheOneDesaOfItsKecamatan(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	seedKodePosTree(t, db)
	svc := region_v1.NewService(db)

	probe.Reset()

	got := matchWithKodePos(t, svc, "JAWA BARAT", "KAB. BOGOR", "CIBINONG", "", "16915")
	if got.GetMatches() != 1 || got.GetMatch() == nil {
		t.Fatalf("want one match, got %d (%+v)", got.GetMatches(), got.GetMatch())
	}

	m := got.GetMatch()
	if m.GetProvinsiCode() != "32" || m.GetKabupatenCode() != "32.01" || m.GetKecamatanCode() != "32.01.01" ||
		m.GetDesaCode() != "32.01.01.1001" {
		t.Fatalf("codes wrong: %+v", m)
	}

	if m.GetProvinsiName() != "Jawa Barat" || m.GetKabupatenName() != "Kabupaten Bogor" ||
		m.GetKecamatanName() != "Cibinong" || m.GetDesaName() != "Pakansari" || m.GetKodePos() != "16915" {
		t.Fatalf("the region list's own names and kode pos expected: %+v", m)
	}

	if probe.Count() != 3 {
		t.Fatalf("the kode pos costs ONE extra query, got %d in all", probe.Count())
	}

	// Trimmed: a kode pos with spaces round it is the same code.
	got = matchWithKodePos(t, svc, "Jawa Barat", "Kabupaten Bogor", "Cibinong", "", " 16913 ")
	if got.GetMatch().GetDesaCode() != "32.01.01.1004" || got.GetMatch().GetDesaName() != "Karadenan" {
		t.Fatalf("a trimmed 16913: want Karadenan, got %d %+v", got.GetMatches(), got.GetMatch())
	}
}

// Several desa of the kecamatan carrying the kode pos, or none, leave the three-level answer as #303 built it — and so
// does a kode pos that is not five digits (partial, with letters, with a suffix, blank), which costs no extra query. A
// kode pos ONE desa of ANOTHER kecamatan carries never moves the answer there.
func TestRegionMatch_ABlankDesasKodePosNamingSeveralNoneOrAnotherKecamatanKeepsThreeLevels(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	seedKodePosTree(t, db)
	svc := region_v1.NewService(db)

	for label, kodePos := range map[string]string{
		"two desa carry 16914":               "16914",
		"no desa carries 16999":              "16999",
		"16122 is Paledang's, in Kota Bogor": "16122",
		"16111 is Menteng's, in Bogor Barat": "16111",
	} {
		wantCibinongOnly(t, label, matchWithKodePos(t, svc, "Jawa Barat", "Kab. Bogor", "Cibinong", "", kodePos))
	}

	for label, kodePos := range map[string]string{
		"partial":  "1691",
		"letters":  "1691a",
		"a suffix": "16915-1",
		"blank":    "",
	} {
		probe.Reset()

		wantCibinongOnly(t, label, matchWithKodePos(t, svc, "Jawa Barat", "Kab. Bogor", "Cibinong", "", kodePos))

		if probe.Count() != 2 {
			t.Fatalf("%s: a kode pos that is not five digits reads nothing more — want two queries, got %d", label,
				probe.Count())
		}
	}
}

// A NAMED DESA IGNORES THE KODE POS: four names that match one desa answer it whatever the kode pos names (here another
// desa of the same kecamatan), in the four-name match's two queries — the kode pos is never read. A named desa matching
// nothing stays no match, even when the kode pos names one desa of the kecamatan.
func TestRegionMatch_ANamedDesaIgnoresTheKodePos(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	seedKodePosTree(t, db)
	svc := region_v1.NewService(db)

	probe.Reset()

	got := matchWithKodePos(t, svc, "Jawa Barat", "Kab. Bogor", "Cibinong", "Pakansari", "16913")
	if got.GetMatches() != 1 || got.GetMatch().GetDesaCode() != "32.01.01.1001" || got.GetMatch().GetKodePos() != "16915" {
		t.Fatalf("a named desa: want Pakansari 16915, got %d %+v", got.GetMatches(), got.GetMatch())
	}

	if probe.Count() != 2 {
		t.Fatalf("a named desa reads no kode pos: want two queries, got %d", probe.Count())
	}

	got = matchWithKodePos(t, svc, "Jawa Barat", "Kab. Bogor", "Cibinong", "Pakansar", "16913")
	if got.GetMatches() != 0 || got.GetMatch() != nil {
		t.Fatalf("a desa matching nothing: want no match, got %d %+v", got.GetMatches(), got.GetMatch())
	}
}

// The kode pos never stands in for the names: several kecamatan matched (a prefix-less Bogor's two Bogor Barat) or none
// stay no match even with a kode pos ONE desa of one of them carries.
func TestRegionMatch_AKodePosNeverSettlesTheKecamatan(t *testing.T) {
	db := san_testdb.DB(t)
	seedKodePosTree(t, db)
	svc := region_v1.NewService(db)

	got := matchWithKodePos(t, svc, "Jawa Barat", "Bogor", "Bogor Barat", "", "16111")
	if got.GetMatches() != 2 || got.GetMatch() != nil {
		t.Fatalf("two Bogor Barat: want 2 and no match, got %d %+v", got.GetMatches(), got.GetMatch())
	}

	got = matchWithKodePos(t, svc, "Jawa Barat", "Kabupaten Bogor", "Cibinon", "", "16915")
	if got.GetMatches() != 0 || got.GetMatch() != nil {
		t.Fatalf("a misspelt kecamatan: want no match, got %d %+v", got.GetMatches(), got.GetMatch())
	}
}
