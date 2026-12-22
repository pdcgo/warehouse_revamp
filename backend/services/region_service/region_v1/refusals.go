package region_v1

import (
	"connectrpc.com/connect"
	"gorm.io/gorm"

	regionv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/region/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW RegionService REFUSES — one helper per RegionServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.region.<case>`.
// A refusal sent any other way fails san_refusal's guard test.

func refuse(code connect.Code, sentence error, err *regionv1.RegionServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// regionNotFound keeps the sentence it always had — gorm's "record not found" — so errors.Is(err, gorm.ErrRecordNotFound)
// still answers through the Connect error.
func regionNotFound() error {
	return refuse(connect.CodeNotFound, gorm.ErrRecordNotFound, &regionv1.RegionServiceError{
		Err: &regionv1.RegionServiceError_RegionNotFound{RegionNotFound: &regionv1.RegionNotFoundError{}},
	})
}
