package settlement_importer_v1

import (
	"errors"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
)

// Every refusal helper (refusals.go): today's Connect code, today's English sentence BYTE FOR BYTE as the message (the
// literals are copied from the refusals before they were typed — the wire text, and the import's ERROR line the shop
// check writes, did not change), its sentinel still answering errors.Is, and its case with its fields. A case of the
// proto with no row here fails.
func TestRefusalHelpers(t *testing.T) {
	melati := ShopCheck{ID: 24, Name: "Melati Store", Marketplace: marketplacev1.Marketplace_MARKETPLACE_TIKTOK}
	pending := tiktokStatementRow{id: "7600000000000000061", status: 1}

	type sie = settlement_importerv1.SettlementImporterServiceError

	cases := []struct {
		name     string
		err      error
		code     connect.Code
		sentence string
		sentinel error
		want     *sie
	}{
		{"uploaded_file_not_found", uploadedFileNotFound(), connect.CodeNotFound, "uploaded file not found", errFileMissing,
			&sie{Err: &settlement_importerv1.SettlementImporterServiceError_UploadedFileNotFound{
				UploadedFileNotFound: &settlement_importerv1.UploadedFileNotFoundError{},
			}}},
		{"shop_not_in_team", shopNotInTeam(), connect.CodeNotFound,
			"This shop is not one of your team's shops — nothing was stored", errShopNotInTeam,
			&sie{Err: &settlement_importerv1.SettlementImporterServiceError_ShopNotInTeam{
				ShopNotInTeam: &settlement_importerv1.ShopNotInTeamError{},
			}}},
		{"shop_wrong_marketplace", shopWrongMarketplace(melati, marketplacev1.Marketplace_MARKETPLACE_SHOPEE),
			connect.CodeFailedPrecondition, "Melati Store is not a Shopee shop — nothing was stored", nil,
			&sie{Err: &settlement_importerv1.SettlementImporterServiceError_ShopWrongMarketplace{
				ShopWrongMarketplace: &settlement_importerv1.ShopWrongMarketplaceError{
					ShopId: 24, ShopName: "Melati Store", Marketplace: marketplacev1.Marketplace_MARKETPLACE_SHOPEE,
				},
			}}},
		{"shop_no_primary_cs", shopNoPrimaryCs(melati), connect.CodeFailedPrecondition,
			"Melati Store has no primary CS — choose a primary CS first", nil,
			&sie{Err: &settlement_importerv1.SettlementImporterServiceError_ShopNoPrimaryCs{
				ShopNoPrimaryCs: &settlement_importerv1.ShopNoPrimaryCsError{ShopId: 24, ShopName: "Melati Store"},
			}}},
		{"row_not_settled", rowNotSettled(pending), connect.CodeInvalidArgument,
			"row 7600000000000000061 is not settled (settlement_status 1) — only a settled row syncs; nothing was synced", nil,
			&sie{Err: &settlement_importerv1.SettlementImporterServiceError_RowNotSettled{
				RowNotSettled: &settlement_importerv1.StatementRowNotSettledError{RowId: "7600000000000000061", Status: 1},
			}}},
		{"row_without_commission", rowWithoutCommission(pending), connect.CodeInvalidArgument,
			"order row 7600000000000000061 came without its affiliate_commission — read its detail and sync it again; nothing was synced",
			nil,
			&sie{Err: &settlement_importerv1.SettlementImporterServiceError_RowWithoutCommission{
				RowWithoutCommission: &settlement_importerv1.StatementRowWithoutCommissionError{RowId: "7600000000000000061"},
			}}},
	}

	seen := map[string]bool{}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var connectErr *connect.Error
			if !errors.As(c.err, &connectErr) {
				t.Fatalf("%v is not a Connect error", c.err)
			}

			if connectErr.Code() != c.code {
				t.Errorf("code %v, want %v", connectErr.Code(), c.code)
			}

			if connectErr.Message() != c.sentence {
				t.Errorf("sentence changed:\n got %q\nwant %q", connectErr.Message(), c.sentence)
			}

			if c.sentinel != nil && !errors.Is(c.err, c.sentinel) {
				t.Errorf("errors.Is(%v, %v) = false — the sentinel no longer answers", c.err, c.sentinel)
			}

			got := detailOf(t, connectErr)

			reflected := got.ProtoReflect()
			set := reflected.WhichOneof(reflected.Descriptor().Oneofs().ByName("err"))
			if set == nil || string(set.Name()) != c.name {
				t.Fatalf("case %v, want %s", set, c.name)
			}

			if !proto.Equal(got, c.want) {
				t.Errorf("detail %v, want %v", got, c.want)
			}
		})

		seen[c.name] = true
	}

	oneof := (&sie{}).ProtoReflect().Descriptor().Oneofs().ByName("err")
	for i := 0; i < oneof.Fields().Len(); i++ {
		name := string(oneof.Fields().Get(i).Name())
		if !seen[name] {
			t.Errorf("SettlementImporterServiceError.%s has no helper row here", name)
		}
	}
}

// The shop check's import line is the refusal's own sentence: checkShop reads it off the error.
func TestCheckShopLineIsTheRefusalsSentence(t *testing.T) {
	for _, err := range []error{
		shopNotInTeam(),
		shopNoPrimaryCs(ShopCheck{ID: 26, Name: "Melati Tanpa CS"}),
	} {
		var connectErr *connect.Error
		if !errors.As(err, &connectErr) {
			t.Fatalf("%v is not a Connect error", err)
		}

		if rpcMessage(err) != connectErr.Message() || rpcMessage(err) == "" {
			t.Errorf("the import line %q is not the refusal's sentence %q", rpcMessage(err), connectErr.Message())
		}
	}
}

// detailOf is the SettlementImporterServiceError the Connect error carries — fails when it carries none.
func detailOf(t *testing.T, connectErr *connect.Error) *settlement_importerv1.SettlementImporterServiceError {
	t.Helper()

	for _, detail := range connectErr.Details() {
		msg, err := detail.Value()
		if err != nil {
			continue
		}

		typed, ok := msg.(*settlement_importerv1.SettlementImporterServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no SettlementImporterServiceError detail", connectErr)

	return nil
}
