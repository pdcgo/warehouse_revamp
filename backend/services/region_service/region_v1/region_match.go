package region_v1

import (
	"context"
	"strings"

	"connectrpc.com/connect"

	regionv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/region/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/region_service/region_service_models"
)

// matchCandidateLimit bounds the first read: rows of the asked leaf level (the desa, or the kecamatan when the desa is
// blank) whose name STARTS WITH the asked name. The commonest desa name in the seed (Sidomulyo) names 98 desa and the
// commonest kecamatan name (Karanganyar) 6 kecamatan, so a thousand is far above any real name, and a pathological one
// is refused as "no match" rather than read whole.
const matchCandidateLimit = 1000

// The kabupaten level's two kinds, read off a name's prefix. Every level-2 name in the seed starts with one of them.
const (
	kindAny       = ""
	kindKabupaten = "kabupaten"
	kindKota      = "kota"
)

// kabupatenPrefixes are the spellings a marketplace writes the kind in, longest first so "kab. " wins over "kab ".
// "administrasi" follows the kind on Jakarta's six (Kota Administrasi Jakarta Pusat), and nobody types it.
var kabupatenPrefixes = []struct {
	prefix string
	kind   string
}{
	{"kabupaten ", kindKabupaten},
	{"kab. ", kindKabupaten},
	{"kab.", kindKabupaten},
	{"kab ", kindKabupaten},
	{"kota ", kindKota},
}

// RegionMatch answers the draft address's pre-fill (the-cs-edits-the-whole-address-before-create, *Pre-filled when
// certain*): the ONE desa four plain names point at, or none. A blank desa (a draft read without one — a Shopee address
// has none) asks three levels instead (*A draft with no desa pre-fills its three certain levels*): the ONE kecamatan
// provinsi + kabupaten + kecamatan name, its ancestry stopping there — no desa, no kode pos. Fewer than three levels is
// no match: a kabupaten alone is too wide an area to pre-fill.
//
// With a blank desa the draft's kode pos may still pick it (*The kode pos picks the desa when it names exactly one in
// the matched kecamatan*): once the three names have matched ONE kecamatan, a kode pos of five digits (after trimming)
// that EXACTLY ONE desa of THAT kecamatan carries answers that desa with its full ancestry, as four names would. None or
// several such desa leave the kecamatan answer as it was. The kode pos never moves the kecamatan — a desa of another
// kecamatan carrying it is never read — and is never consulted when a desa is named.
//
// EXACT, after normalising what a person would not call a difference: case, runs of spaces, and the kabupaten level's
// Kabupaten / Kab. / Kab / Kota prefix (a prefix the caller wrote must agree with the place's — "Kab. Bogor" is never
// Kota Bogor; no prefix matches either). Nothing fuzzy: a near miss pre-filled would look like a person's pick, so it
// is left for the person. Several matches (a name with no prefix fitting a Kota and a Kabupaten, or two desa of one name
// in one kecamatan) answer no match too. A desa that is named but matches nothing is no match — never a fall back to
// its three levels: the draft named a place the region list does not have, and the person settles it.
//
// Two queries, never N+1: the leaf candidates (desa, or kecamatan) through `regions_name_lower_idx` (a prefix LIKE, so a
// stored trailing space cannot hide a row), then every exact candidate's ancestors at once by primary key. A third,
// only for a blank desa with a five-digit kode pos and ONE kecamatan matched: that kecamatan's desa carrying the code.
func (s *Service) RegionMatch(
	ctx context.Context,
	req *connect.Request[regionv1.RegionMatchRequest],
) (*connect.Response[regionv1.RegionMatchResponse], error) {
	provinsi := normaliseName(req.Msg.GetProvinsiName())
	kabupaten := splitKabupaten(req.Msg.GetKabupatenName())
	kecamatan := normaliseName(req.Msg.GetKecamatanName())
	desa := normaliseName(req.Msg.GetDesaName())

	// A blank provinsi, kabupaten or kecamatan names an area, not a place — validation refuses it on the wire; a direct
	// caller gets no match.
	if provinsi == "" || kabupaten.base == "" || kecamatan == "" {
		return connect.NewResponse(&regionv1.RegionMatchResponse{}), nil
	}

	// The level the names end at: the desa when one is named, else the kecamatan.
	leafLevel, leafName := region_service_models.LevelDesa, desa
	if desa == "" {
		leafLevel, leafName = region_service_models.LevelKecamatan, kecamatan
	}

	var candidates []region_service_models.Region

	err := s.db.
		WithContext(ctx).
		Where("level = ? AND LOWER(name) LIKE ?", leafLevel, escapeLike(leafName)+"%").
		Order("code ASC").
		Limit(matchCandidateLimit).
		Find(&candidates).
		Error
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	codes := make([]string, 0, len(candidates)*3)
	seen := make(map[string]bool, len(candidates)*3)
	exact := make([]string, 0, len(candidates))

	for _, candidate := range candidates {
		if normaliseName(candidate.Name) != leafName {
			continue
		}

		exact = append(exact, candidate.Code)

		// Leaves of one name share provinsi and kabupaten often — each ancestor is asked for once.
		for _, code := range ancestorCodes(candidate.Code) {
			if !seen[code] {
				seen[code] = true
				codes = append(codes, code)
			}
		}
	}

	byCode, err := s.loadByCodes(s.db.WithContext(ctx), codes)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	var matched []string

	for _, code := range exact {
		ancestry := buildAncestry(byCode, code)

		if normaliseName(ancestry.GetProvinsiName()) != provinsi ||
			normaliseName(ancestry.GetKecamatanName()) != kecamatan ||
			!kabupaten.fits(splitKabupaten(ancestry.GetKabupatenName())) {
			continue
		}

		matched = append(matched, code)
	}

	out := &regionv1.RegionMatchResponse{Matches: uint32(min(len(matched), 2))}
	if len(matched) != 1 {
		return connect.NewResponse(out), nil
	}

	out.Match = buildAncestry(byCode, matched[0])

	// The kode pos picks the desa when it names exactly one in the matched kecamatan: read only for a blank desa, and
	// only inside the ONE kecamatan the names matched — it never moves the kecamatan, and a named desa never reads it.
	kodePos := fiveDigitKodePos(req.Msg.GetKodePos())
	if desa != "" || kodePos == "" {
		return connect.NewResponse(out), nil
	}

	desaRow, err := s.onlyDesaWithKodePos(ctx, matched[0], kodePos)
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	if desaRow != nil {
		byCode[desaRow.Code] = *desaRow
		out.Match = buildAncestry(byCode, desaRow.Code)
	}

	return connect.NewResponse(out), nil
}

// onlyDesaWithKodePos is the ONE desa of the kecamatan carrying the kode pos, or nil when none or several do. One query
// through `regions_parent_code_idx` — a kecamatan holds 108 desa at most in the seed — capped at two rows: a second
// says "several", which is all the answer needs.
func (s *Service) onlyDesaWithKodePos(
	ctx context.Context,
	kecamatanCode string,
	kodePos string,
) (*region_service_models.Region, error) {
	var desas []region_service_models.Region

	err := s.db.
		WithContext(ctx).
		Where("parent_code = ? AND level = ? AND kode_pos = ?", kecamatanCode, region_service_models.LevelDesa, kodePos).
		Order("code ASC").
		Limit(2).
		Find(&desas).
		Error
	if err != nil {
		return nil, err
	}

	if len(desas) != 1 {
		return nil, nil
	}

	return &desas[0], nil
}

// fiveDigitKodePos is a kode pos as the region list writes one — five digits once trimmed — or "" for anything else (a
// blank, a partial code, a code with letters or a suffix), which then picks nothing.
func fiveDigitKodePos(raw string) string {
	kodePos := strings.TrimSpace(raw)
	if len(kodePos) != 5 {
		return ""
	}

	for _, c := range kodePos {
		if c < '0' || c > '9' {
			return ""
		}
	}

	return kodePos
}

// normaliseName is the comparison form of a region name: lower case, trimmed, every run of spaces one space.
func normaliseName(name string) string {
	return strings.ToLower(strings.Join(strings.Fields(name), " "))
}

// kabupatenName is a level-2 name split into its kind (from its prefix, or kindAny when it has none) and the rest.
type kabupatenName struct {
	kind string
	base string
}

func splitKabupaten(name string) kabupatenName {
	normal := normaliseName(name)

	for _, p := range kabupatenPrefixes {
		if !strings.HasPrefix(normal, p.prefix) {
			continue
		}

		base := strings.TrimSpace(strings.TrimPrefix(normal, p.prefix))
		base = strings.TrimPrefix(base, "administrasi ")

		return kabupatenName{kind: p.kind, base: base}
	}

	return kabupatenName{kind: kindAny, base: normal}
}

// fits says whether the asked name names the place's level-2 region: the same rest, and the same kind when the asker
// wrote one.
func (asked kabupatenName) fits(place kabupatenName) bool {
	if asked.base != place.base {
		return false
	}

	return asked.kind == kindAny || asked.kind == place.kind
}
