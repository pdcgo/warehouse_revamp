package settlement_importer_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1/settlement_importerv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service"
	settlement_importer_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE SETTLEMENT IMPORTER'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/settlement/settlement_importer.md, one test
// per id (TestSettlementImporterAcceptance_<id>_…), one subtest per role the given names (selling:all = owner, admin, CS),
// each in its own database.
//
// The WHEN is called as the app serves it: settlement_importer_service's register behind the validator and the REAL
// access interceptor, the caller's role resolved in Selling 1 — so a role's run proves the request_policy lets it in as
// well as the import's answer. The four services the importer is a client of are the package's fakes (setup_test.go):
// the ledger here is SettlementPost's idempotency on the key; the real ledger's effects are the `integration` givens, in
// backend/cmd/app_development.

// THE SEED: Selling 1 (owner, admin, CS) — the fakes' team — with Shop 1 on Shopee and Shop 2 on TikTok, each with a
// primary CS.
var siaRoles = []role_basev1.Role{
	role_basev1.Role_ROLE_SELLING_OWNER,
	role_basev1.Role_ROLE_SELLING_ADMIN,
	role_basev1.Role_ROLE_SELLING_CS,
}

const (
	siaShop1 = shopeeShop
	siaShop2 = tiktokShop
)

// siaPerson is the seed person holding `role` in Selling 1.
func siaPerson(role role_basev1.Role) uint64 {
	return 9_600 + uint64(role)
}

// siaSeedRoles is the access interceptor's role lookup over the seed: each person holds their one role in Selling 1.
type siaSeedRoles struct{}

func (siaSeedRoles) Resolve(_ context.Context, user, teamID uint64) (access_interceptors.Access, error) {
	for _, role := range siaRoles {
		if siaPerson(role) == user && teamID == team {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (siaSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// siaWorld is one role's run: the fakes' world, served behind the real chain, and that role's bearer.
type siaWorld struct {
	*world

	client settlement_importerv1connect.SettlementImporterServiceClient
	token  string
	role   role_basev1.Role
}

func siaSeed(t *testing.T, role role_basev1.Role) *siaWorld {
	t.Helper()

	return siaSeedOn(t, san_testdb.DB(t), role)
}

func siaSeedOn(t *testing.T, db *gorm.DB, role role_basev1.Role) *siaWorld {
	t.Helper()

	w := &siaWorld{world: newWorld(t, db), role: role}

	// The seed's names: Shop 1 sells on Shopee, Shop 2 on TikTok.
	for id, name := range map[uint64]string{siaShop1: "Shop 1", siaShop2: "Shop 2"} {
		shop := w.shops.shops[id]
		shop.Name = name
		w.shops.shops[id] = shop
	}

	signer := san_auth.NewSigner("settlement-importer-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, siaSeedRoles{}))

	mux := http.NewServeMux()
	settlement_importer_service.NewRegister(mux, w.svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   siaPerson(role),
		Username:     fmt.Sprintf("seed-%d", siaPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	w.client = settlement_importerv1connect.NewSettlementImporterServiceClient(server.Client(), server.URL)
	w.token = token

	return w
}

// drain reads a stream to its end into messages.
func drain[T interface {
	GetLevel() settlement_importerv1.LogLevel
	GetMessage() string
	GetStep() uint32
	GetCount() uint32
	GetFile() *settlement_importerv1.UploadedFile
}](t *testing.T, stream interface {
	Receive() bool
	Msg() T
	Err() error
	Close() error
}) []message {
	t.Helper()

	defer stream.Close()

	var out []message

	for stream.Receive() {
		m := stream.Msg()
		out = append(out, message{m.GetLevel(), m.GetMessage(), m.GetStep(), m.GetCount(), m.GetFile()})
	}

	if stream.Err() != nil {
		t.Fatalf("stream: %v", stream.Err())
	}

	return out
}

// shopee is ShopeeSettlementImport as the role's person calls it, read to its end.
func (w *siaWorld) shopee(t *testing.T, ctx context.Context, shopID uint64, content []byte) []message {
	t.Helper()

	req := connect.NewRequest(&settlement_importerv1.ShopeeSettlementImportRequest{TeamId: team, ShopId: shopID, FileContent: content})
	req.Header().Set("Authorization", "Bearer "+w.token)

	stream, err := w.client.ShopeeSettlementImport(ctx, req)
	if err != nil {
		t.Fatalf("%s's ShopeeSettlementImport: %v", w.role, err)
	}

	return drain[*settlement_importerv1.ShopeeSettlementImportResponse](t, stream)
}

// tiktok is TiktokSettlementImport as the role's person calls it, read to its end.
func (w *siaWorld) tiktok(t *testing.T, shopID uint64, content []byte) []message {
	t.Helper()

	req := connect.NewRequest(&settlement_importerv1.TiktokSettlementImportRequest{TeamId: team, ShopId: shopID, FileContent: content})
	req.Header().Set("Authorization", "Bearer "+w.token)

	stream, err := w.client.TiktokSettlementImport(context.Background(), req)
	if err != nil {
		t.Fatalf("%s's TiktokSettlementImport: %v", w.role, err)
	}

	return drain[*settlement_importerv1.TiktokSettlementImportResponse](t, stream)
}

// files is UploadedFileList as the role's person reads it — the import list's rows, newest first.
func (w *siaWorld) files(t *testing.T) []*settlement_importerv1.UploadedFile {
	t.Helper()

	req := connect.NewRequest(&settlement_importerv1.UploadedFileListRequest{
		TeamId: team,
		Filter: &settlement_importerv1.UploadedFileListFilter{},
		DataRequest: []settlement_importerv1.UploadedFileListDataType{
			settlement_importerv1.UploadedFileListDataType_UPLOADED_FILE_LIST_DATA_TYPE_FILE,
		},
		Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
	})
	req.Header().Set("Authorization", "Bearer "+w.token)

	resp, err := w.client.UploadedFileList(context.Background(), req)
	if err != nil {
		t.Fatalf("%s's UploadedFileList: %v", w.role, err)
	}

	var byID map[uint64]*settlement_importerv1.UploadedFile

	for _, item := range resp.Msg.GetItems() {
		if item.GetFile() != nil {
			byID = item.GetFile().GetMapData()
		}
	}

	out := make([]*settlement_importerv1.UploadedFile, 0, len(resp.Msg.GetIds()))
	for _, id := range resp.Msg.GetIds() {
		out = append(out, byID[id])
	}

	return out
}

// incomeRow is one Shopee order income line on `ref`.
func incomeRow(at, ref, amount string) shopeeRow {
	return shopeeRow{at, "Penghasilan dari Pesanan", "Penghasilan dari Pesanan #" + ref, ref, "Transaksi Masuk", amount, "Transaksi Selesai", amount}
}

// 5 — selling:all wants to record the platform's payouts (Shop 1 Shopee statement · payout Rp 80.000 on an order of
// Shop 1 · same file twice), calls ShopeeSettlementImport → nothing posted twice: the second upload answers its line
// already there, and the ledger holds the one post.
func TestSettlementImporterAcceptance_5_TheSameFileTwicePostsNothingTwice(t *testing.T) {
	for _, role := range siaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := siaSeed(t, role)
			w.orders.byRef["2611ORD5"] = []settlement_importer_v1.OrderRef{{OrderID: 951, ShopID: siaShop1}}

			content := shopeeStatement(t, incomeRow("2026-09-02 10:00:00", "2611ORD5", "80000.00"))

			first := last(w.shopee(t, context.Background(), siaShop1, content))
			if first.text != "Done — 1 posted, 0 already there, 0 held, 0 skipped" {
				t.Fatalf("the first upload ended %q", first.text)
			}

			second := last(w.shopee(t, context.Background(), siaShop1, content))
			if second.text != "Done — 0 posted, 1 already there, 0 held, 0 skipped" {
				t.Fatalf("the second upload ended %q, want its line already there", second.text)
			}

			posts := w.ledger.posted()
			if len(posts) != 1 || posts[0].OrderID != 951 || posts[0].Change != 80_000 {
				t.Fatalf("the ledger took %+v, want the one 80.000 post", posts)
			}
		})
	}
}

// 7 — selling:all wants to record the platform's payouts (Shop 1 Shopee statement · payout Rp 70.000 on an order of
// Shop 1 · payout Rp 60.000 on an order of Shop 2), calls ShopeeSettlementImport → nothing posted.
func TestSettlementImporterAcceptance_7_AFileWithAnotherShopsOrderPostsNothing(t *testing.T) {
	for _, role := range siaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := siaSeed(t, role)
			w.orders.byRef["2611ORD71"] = []settlement_importer_v1.OrderRef{{OrderID: 971, ShopID: siaShop1}}
			w.orders.byRef["2611ORD72"] = []settlement_importer_v1.OrderRef{{OrderID: 972, ShopID: siaShop2}}

			end := last(w.shopee(t, context.Background(), siaShop1, shopeeStatement(t,
				incomeRow("2026-09-02 10:00:00", "2611ORD71", "70000.00"),
				incomeRow("2026-09-02 11:00:00", "2611ORD72", "60000.00"),
			)))

			if end.level != settlement_importerv1.LogLevel_LOG_LEVEL_ERROR ||
				end.file.GetStatus() != settlement_importerv1.UploadedFileStatus_UPLOADED_FILE_STATUS_FAILED {
				t.Fatalf("the import ended %+v, want the file refused", end)
			}

			if len(w.ledger.posted()) != 0 {
				t.Fatalf("the refused file posted %+v — nothing may post", w.ledger.posted())
			}
		})
	}
}

// 8 — selling:all wants to record the platform's payouts (Shop 1 Shopee statement · failed withdrawal Rp 50.000 and its
// return), calls ShopeeSettlementImport → both skipped.
func TestSettlementImporterAcceptance_8_AFailedWithdrawalAndItsReturnAreSkipped(t *testing.T) {
	for _, role := range siaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := siaSeed(t, role)

			end := last(w.shopee(t, context.Background(), siaShop1, shopeeStatement(t,
				shopeeRow{"2026-09-04 09:00:00", "Penarikan Dana", "Penarikan Dana", "-", "Transaksi Keluar", "-50000.00", "Gagal", "0.00"},
				shopeeRow{"2026-09-05 09:00:00", "Penarikan Dana", "Pengembalian Dana untuk Penarikan Gagal", "-", "Transaksi Masuk", "50000.00", "Transaksi Selesai", "50000.00"},
			)))

			if end.text != "Done — 0 posted, 0 already there, 0 held, 2 skipped" {
				t.Fatalf("the import ended %q, want both lines skipped", end.text)
			}

			if len(w.ledger.posted()) != 0 {
				t.Fatalf("the ledger took %+v, want nothing", w.ledger.posted())
			}

			files := fileRows(t, w.db)
			for _, line := range lineRows(t, w.db, files[len(files)-1].ID) {
				if line.Outcome != "skipped" || line.Reason != "failed_withdrawal" {
					t.Errorf("line %d = %s/%s, want skipped/failed_withdrawal", line.LineNo, line.Outcome, line.Reason)
				}
			}
		})
	}
}

// 9 — selling:all wants to record the platform's payouts (Shop 2 TikTok statement · order row Rp 97.000 and logistics
// reimbursement Rp 8.000, both with the order's related order ID), calls TiktokSettlementImport → rows matched by
// related order ID: both post to that one order.
func TestSettlementImporterAcceptance_9_TiktokRowsMatchByRelatedOrderID(t *testing.T) {
	for _, role := range siaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := siaSeed(t, role)
			w.orders.byRef["5779001"] = []settlement_importer_v1.OrderRef{{OrderID: 991, ShopID: siaShop2}}

			end := last(w.tiktok(t, siaShop2, tiktokStatement(t, "IDR", false,
				[]tiktokOrder{
					{"5779001", "Order", "5779001", "2026/09/03", "97000", "0", "0"},
					{"7779002", "Logistics reimbursement", "5779001", "2026/09/04", "8000", "", ""},
				},
				nil,
			)))

			if end.text != "Done — 2 posted, 0 already there, 0 held, 0 skipped" {
				t.Fatalf("the import ended %q", end.text)
			}

			posts := w.ledger.posted()
			if len(posts) != 2 {
				t.Fatalf("%d posts, want 2: %+v", len(posts), posts)
			}

			want := map[settlementv1.SettlementType]float64{
				settlementv1.SettlementType_SETTLEMENT_TYPE_FUND:                   97_000,
				settlementv1.SettlementType_SETTLEMENT_TYPE_LOGISTIC_REIMBURSEMENT: 8_000,
			}

			for _, p := range posts {
				if p.OrderID != 991 || want[p.SettlementType] != p.Change {
					t.Errorf("post %+v, want it on order 991 — found by the related order ID", p)
				}
			}
		})
	}
}

// 10 — selling:all wants to record the platform's payouts (Shop 1 Shopee statement · page closed / reloaded / changed
// during import), calls ShopeeSettlementImport → import still processed until finish · result shown in the import list:
// the watcher leaves after the first row, every line still posts, and UploadedFileList reads the file Done with its
// tallies.
func TestSettlementImporterAcceptance_10_TheImportFinishesWithNobodyWatching(t *testing.T) {
	for _, role := range siaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := siaSeed(t, role)
			w.ledger.delay = 50 * time.Millisecond
			w.orders.byRef["2611ORD101"] = []settlement_importer_v1.OrderRef{{OrderID: 1011, ShopID: siaShop1}}
			w.orders.byRef["2611ORD102"] = []settlement_importer_v1.OrderRef{{OrderID: 1012, ShopID: siaShop1}}
			w.orders.byRef["2611ORD103"] = []settlement_importer_v1.OrderRef{{OrderID: 1013, ShopID: siaShop1}}

			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()

			req := connect.NewRequest(&settlement_importerv1.ShopeeSettlementImportRequest{
				TeamId: team, ShopId: siaShop1, FileContent: shopeeStatement(t,
					incomeRow("2026-09-02 10:00:00", "2611ORD101", "85000.00"),
					incomeRow("2026-09-02 11:00:00", "2611ORD102", "90000.00"),
					incomeRow("2026-09-02 12:00:00", "2611ORD103", "60000.00"),
				),
			})
			req.Header().Set("Authorization", "Bearer "+w.token)

			stream, err := w.client.ShopeeSettlementImport(ctx, req)
			if err != nil {
				t.Fatalf("ShopeeSettlementImport: %v", err)
			}

			for stream.Receive() {
				if stream.Msg().GetStep() == 1 {
					break
				}
			}

			// The page closes.
			cancel()
			_ = stream.Close()

			w.svc.Wait()

			if len(w.ledger.posted()) != 3 {
				t.Fatalf("%d posts after the page closed, want all 3", len(w.ledger.posted()))
			}

			files := w.files(t)
			if len(files) != 1 {
				t.Fatalf("the import list holds %d files, want the one", len(files))
			}

			if files[0].GetStatus() != settlement_importerv1.UploadedFileStatus_UPLOADED_FILE_STATUS_DONE ||
				files[0].GetTally().GetPosted() != 3 {
				t.Fatalf("the import list reads %+v, want Done with 3 posted", files[0])
			}
		})
	}
}

// 11 — selling:all wants to record the platform's payouts (Shop 1 Shopee shop · TikTok statement), calls
// ShopeeSettlementImport → file refused · nothing posted.
func TestSettlementImporterAcceptance_11_ATiktokStatementIsRefusedOnAShopeeShop(t *testing.T) {
	for _, role := range siaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := siaSeed(t, role)
			w.orders.byRef["5779001"] = []settlement_importer_v1.OrderRef{{OrderID: 991, ShopID: siaShop1}}

			end := last(w.shopee(t, context.Background(), siaShop1, tiktokStatement(t, "IDR", false,
				[]tiktokOrder{{"5779001", "Order", "5779001", "2026/09/03", "97000", "-2500", "-500"}},
				[]tiktokWithdrawal{{"Withdrawal", "WD1", "2026/09/05", "-120000", "Transferred"}},
			)))

			if end.level != settlement_importerv1.LogLevel_LOG_LEVEL_ERROR || !strings.HasPrefix(end.text, "This is not a Shopee statement") ||
				end.file.GetStatus() != settlement_importerv1.UploadedFileStatus_UPLOADED_FILE_STATUS_FAILED {
				t.Fatalf("the import ended %+v, want the file refused as not a Shopee statement", end)
			}

			if len(w.ledger.posted()) != 0 {
				t.Fatalf("the refused file posted %+v", w.ledger.posted())
			}
		})
	}
}
