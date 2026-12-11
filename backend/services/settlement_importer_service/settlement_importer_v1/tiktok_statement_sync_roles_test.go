package settlement_importer_v1_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1/settlement_importerv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// WHO MAY SYNC (the-extension-syncs-tiktok-statement-transactions, *the calls*: the same roles as ShopeeWalletSync —
// root, administrator, selling owner / admin / CS). Both RPCs are called as the app serves them — the service's register
// behind the validator and the REAL access interceptor, the caller's role resolved in the team — so a warehouse role is
// refused by the request_policy before the handler runs, and a selling CS gets through. The validator also refuses a
// row whose id is not TikTok's digits, or whose commission is positive.
func TestTiktokStatementSync_OnlySellingRolesSync(t *testing.T) {
	at := wib("2026-09-06", "10:00:00")
	row := ttRow("7600000000000000200", 2, 5, 1_000, at, "", nil)

	call := func(t *testing.T, role role_basev1.Role, tx *settlement_importerv1.TiktokStatementTransaction) (*world, error, error) {
		t.Helper()

		w := newWorld(t, san_testdb.DB(t))

		signer := san_auth.NewSigner("tiktok-statement-roles-test", time.Hour)
		chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, rolesIn{team: role}))

		mux := http.NewServeMux()
		settlement_importer_service.NewRegister(mux, w.svc, chain)()

		server := httptest.NewServer(mux)
		t.Cleanup(server.Close)

		token, err := signer.Sign(&role_basev1.Identity{IdentityId: uploader}, time.Now())
		if err != nil {
			t.Fatalf("sign: %v", err)
		}

		client := settlement_importerv1connect.NewSettlementImporterServiceClient(server.Client(), server.URL)

		syncReq := connect.NewRequest(&settlement_importerv1.TiktokStatementSyncRequest{
			TeamId: team, ShopId: tiktokShop, Transactions: []*settlement_importerv1.TiktokStatementTransaction{tx},
		})
		syncReq.Header().Set("Authorization", "Bearer "+token)

		_, syncErr := client.TiktokStatementSync(context.Background(), syncReq)

		stateReq := connect.NewRequest(&settlement_importerv1.TiktokStatementSyncStateRequest{
			TeamId: team, ShopId: tiktokShop, Rows: []*settlement_importerv1.TiktokStatementSyncStateRow{ttStateRow(tx)},
		})
		stateReq.Header().Set("Authorization", "Bearer "+token)

		_, stateErr := client.TiktokStatementSyncState(context.Background(), stateReq)

		return w, syncErr, stateErr
	}

	for _, role := range []role_basev1.Role{
		role_basev1.Role_ROLE_WAREHOUSE_OWNER,
		role_basev1.Role_ROLE_WAREHOUSE_ADMIN,
		role_basev1.Role_ROLE_WAREHOUSE_STAFF,
	} {
		t.Run(role.String(), func(t *testing.T) {
			w, syncErr, stateErr := call(t, role, row)
			if connect.CodeOf(syncErr) != connect.CodePermissionDenied || connect.CodeOf(stateErr) != connect.CodePermissionDenied {
				t.Errorf("%s: sync %v, state %v — want both PermissionDenied", role, syncErr, stateErr)
			}

			if len(w.ledger.posted()) != 0 {
				t.Errorf("%s: a refused role posted", role)
			}
		})
	}

	for _, role := range []role_basev1.Role{
		role_basev1.Role_ROLE_SELLING_OWNER,
		role_basev1.Role_ROLE_SELLING_ADMIN,
		role_basev1.Role_ROLE_SELLING_CS,
	} {
		t.Run(role.String(), func(t *testing.T) {
			w, syncErr, stateErr := call(t, role, row)
			if syncErr != nil || stateErr != nil {
				t.Fatalf("%s: sync %v, state %v — want both through", role, syncErr, stateErr)
			}

			if len(w.ledger.posted()) != 1 {
				t.Errorf("%s: %d posts, want the row's one", role, len(w.ledger.posted()))
			}
		})
	}

	t.Run("the validator", func(t *testing.T) {
		notDigits := ttRow("76000-ABC", 2, 5, 1_000, at, "", nil)
		positive := ttRow("7600000000000000201", 1, 0, 1_000, at, "580000000000000201", commissionOf(500))

		for name, tx := range map[string]*settlement_importerv1.TiktokStatementTransaction{"an id not digits": notDigits, "a positive commission": positive} {
			t.Run(name, func(t *testing.T) {
				_, syncErr, _ := call(t, role_basev1.Role_ROLE_SELLING_CS, tx)
				if connect.CodeOf(syncErr) != connect.CodeInvalidArgument {
					t.Errorf("row %s (commission %v): %v — want InvalidArgument", tx.GetStatementDetailId(), tx.AffiliateCommission, syncErr)
				}
			})
		}
	})
}
