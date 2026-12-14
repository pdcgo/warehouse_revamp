package selling_v1

import (
	"context"
	"log/slog"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// RegionMatcher finds the ONE region_service place a draft's region names name — region_service's RegionMatch (exact on
// every level asked after normalising case, spacing and the Kabupaten / Kab. / Kota prefix) — for the order form's
// address pre-fill (the-cs-edits-the-whole-address-before-create, *Pre-filled when certain*). A blank desa asks three
// levels and answers the one kecamatan, desa and kode pos empty (*A draft with no desa pre-fills its three certain
// levels*) — unless the kode pos names exactly one desa of that kecamatan, which is then the answer, full ancestry and
// all (*The kode pos picks the desa when it names exactly one in the matched kecamatan*). nil, nil = no unique match. An
// interface this service owns, so selling_service never imports region_service: the composition root answers it
// in-process (cmd/app_development/order_draft_regions.go).
type RegionMatcher interface {
	MatchRegion(ctx context.Context, provinsi, kabupaten, kecamatan, desa, kodePos string) (*sellingv1.OrderAddress, error)
}

// draftRegionMatch is OrderDraftDetail's `region_match`: the place the draft's names match, or nil — when the provinsi,
// kabupaten or kecamatan is blank (fewer than three levels name too wide an area to pre-fill), when no matcher is wired,
// and when the lookup fails. A blank DESA is asked with the other three (a Shopee address has none): the answer is the
// one kecamatan, its desa left for the person to pick and no kode pos from the region list — the draft's postcode stays
// the form's. The draft's postcode goes with every ask, as the draft holds it: the region list reads it only for a blank
// desa, where a postcode exactly one desa of the matched kecamatan carries makes that desa the answer instead. A
// pre-fill is a convenience, so a failed one leaves the form's dropdowns empty for the person to pick rather than
// failing the draft's read; the failure is logged.
func (s *Service) draftRegionMatch(
	ctx context.Context,
	address *selling_service_models.OrderDraftAddress,
) *sellingv1.OrderAddress {
	if s.regions == nil || address == nil {
		return nil
	}

	if address.ProvinsiName == "" || address.KabupatenName == "" || address.KecamatanName == "" {
		return nil
	}

	match, err := s.regions.MatchRegion(ctx, address.ProvinsiName, address.KabupatenName, address.KecamatanName,
		address.DesaName, address.PostalCode)
	if err != nil {
		slog.WarnContext(ctx, "order draft: the address pre-fill lookup failed — the form opens with empty dropdowns",
			"order_draft_id", address.OrderDraftID, "error", err)

		return nil
	}

	return match
}
