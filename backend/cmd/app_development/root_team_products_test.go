package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1/categoryv1connect"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	documentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1/documentv1connect"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1/productv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1/supplierv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE ROOT TEAM'S PRODUK NEEDS NO SERVER CHANGE (backlog #179 part A, the-root-team-picks-a-selling-team-to-manage-its-
// products — its *the picked team* row: "the server already lets Root and the Administrator write any team's products").
//
// From the root team the Produk screens send every request with the PICKED selling team's id, under a second team
// context (features/team/RootTeamScope.tsx). These tests make those calls the way the app does — a bearer token, through
// the REAL access interceptor — as Root and as the System Administrator, each a member of the root team ONLY:
//
//   - every RPC the five screens call (the list, the archive, a product's page and its sections, the form, the tags, the
//     Riwayat; the stock and cost reads beside them) is let in with the picked team as its scope, and marked an override
//     there — served by each service's own generated handler, so the interceptor sees the method as the app's mux has it;
//   - the product writes, served by the REAL product service on a database: create, edit, the tags, archive, restore and
//     delete land in the picked team, and each row that records who acted stamps the override (product_tags,
//     product_tag_links). The team's own Owner doing the same stamps none.
//
// A refusal here would be a policy change, which is the owner's — the screens send nothing a policy has to be bent for.

const (
	rpRoot    uint64 = 1  // Root, in the root team only
	rpAdmin   uint64 = 3  // the System Administrator, in the root team only
	rpOutside uint64 = 41 // a selling team's Owner — of ANOTHER selling team
	rpOwner   uint64 = 42 // the picked team's own Owner

	rpMelati uint64 = 9_000_120 // the selling team the root team picked
	rpOther  uint64 = 9_000_121 // the outsider's own selling team
)

const rpSecret = "root-team-products-secret"

// rpResolver is user_service's resolver for these four people: Root and the Administrator hold their role in the root
// team alone; the outsider owns another selling team; the Owner owns the picked one.
type rpResolver struct{}

func (rpResolver) Resolve(_ context.Context, userID, teamID uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	switch userID {
	case rpRoot:
		access.RootRole = role_basev1.Role_ROLE_ROOT
	case rpAdmin:
		access.RootRole = role_basev1.Role_ROLE_ADMINISTRATOR
	}

	if teamID == san_auth.RootTeamID {
		access.Role = access.RootRole
	}

	if (userID == rpOutside && teamID == rpOther) || (userID == rpOwner && teamID == rpMelati) {
		access.Role = role_basev1.Role_ROLE_SELLING_OWNER
	}

	return access, nil
}

func (rpResolver) Invalidate(context.Context, uint64) error { return nil }

func rpBearer(t *testing.T, userID uint64) string {
	t.Helper()

	token, err := san_auth.NewSigner(rpSecret, time.Hour).Sign(&role_basev1.Identity{
		IdentityId:   userID,
		Username:     "root-team-products",
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return token
}

func rpInterceptor() connect.Interceptor {
	return access_interceptors.NewInterceptor(san_auth.NewSigner(rpSecret, time.Hour), rpResolver{})
}

// rpSeen is what the access interceptor left in the request's ctx — read by a probe standing between it and the handler.
type rpSeen struct {
	scope    uint64
	override bool
}

type rpProbe struct {
	mu   sync.Mutex
	seen map[string]rpSeen
}

func (p *rpProbe) reset() {
	p.mu.Lock()
	defer p.mu.Unlock()

	p.seen = map[string]rpSeen{}
}

func (p *rpProbe) at(procedure string) (rpSeen, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()

	seen, ok := p.seen[procedure]

	return seen, ok
}

func (p *rpProbe) interceptor() connect.Interceptor {
	return connect.UnaryInterceptorFunc(func(next connect.UnaryFunc) connect.UnaryFunc {
		return func(ctx context.Context, req connect.AnyRequest) (connect.AnyResponse, error) {
			p.mu.Lock()
			p.seen[req.Spec().Procedure] = rpSeen{scope: san_auth.GetScope(ctx), override: san_auth.IsOverride(ctx)}
			p.mu.Unlock()

			return next(ctx, req)
		}
	})
}

// rpCall sends one request the way the app's client does — the bearer in its header — to a procedure on the server.
func rpCall[Req, Res any](base, procedure, token string, msg *Req) error {
	client := connect.NewClient[Req, Res](http.DefaultClient, base+procedure)

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	_, err := client.CallUnary(context.Background(), req)

	return err
}

// rpRPC is one RPC the screens call: its procedure, whether it is scoped to a team (the picked one), and the call.
type rpRPC struct {
	procedure string
	scoped    bool
	call      func(token string) error
}

func rpPage() *commonv1.CommonPagination {
	return &commonv1.CommonPagination{Page: 1, Limit: 20}
}

// rpScreenRPCs is EVERY RPC the root team's Produk screens call (grepped from the pages' hooks, case-insensitively), each
// as the screen sends it — the picked team's id in its scope field.
func rpScreenRPCs(base string) []rpRPC {
	team := rpMelati
	product := uint64(9171)

	product1 := func(procedure string, call func(token string) error) rpRPC {
		return rpRPC{procedure: procedure, scoped: true, call: call}
	}
	open := func(procedure string, call func(token string) error) rpRPC {
		return rpRPC{procedure: procedure, scoped: false, call: call}
	}

	return []rpRPC{
		// The list and the archive (useProducts, useProductStats), the product page (useProductDetail, useProductDerived),
		// the form (useProductRecord, useSaveProduct), the row and page actions.
		product1(productv1connect.ProductServiceProductListProcedure, func(token string) error {
			return rpCall[productv1.ProductListRequest, productv1.ProductListResponse](base, productv1connect.ProductServiceProductListProcedure, token,
				&productv1.ProductListRequest{TeamId: team, Page: rpPage()})
		}),
		product1(productv1connect.ProductServiceProductDetailProcedure, func(token string) error {
			return rpCall[productv1.ProductDetailRequest, productv1.ProductDetailResponse](base, productv1connect.ProductServiceProductDetailProcedure, token,
				&productv1.ProductDetailRequest{TeamId: team, ProductId: product})
		}),
		product1(productv1connect.ProductServiceProductByIdsProcedure, func(token string) error {
			return rpCall[productv1.ProductByIdsRequest, productv1.ProductByIdsResponse](base, productv1connect.ProductServiceProductByIdsProcedure, token,
				&productv1.ProductByIdsRequest{TeamId: team, Filter: &productv1.ProductByIdsFilter{Ids: []uint64{product}}})
		}),
		product1(productv1connect.ProductServiceProductCreateProcedure, func(token string) error {
			return rpCall[productv1.ProductCreateRequest, productv1.ProductCreateResponse](base, productv1connect.ProductServiceProductCreateProcedure, token,
				&productv1.ProductCreateRequest{TeamId: team, ProductCodePart: "GULA", Name: "Gula Aren"})
		}),
		product1(productv1connect.ProductServiceProductUpdateProcedure, func(token string) error {
			name := "Gula Aren Cair 1L"

			return rpCall[productv1.ProductUpdateRequest, productv1.ProductUpdateResponse](base, productv1connect.ProductServiceProductUpdateProcedure, token,
				&productv1.ProductUpdateRequest{TeamId: team, ProductId: product, Name: &name})
		}),
		product1(productv1connect.ProductServiceProductArchiveProcedure, func(token string) error {
			return rpCall[productv1.ProductArchiveRequest, productv1.ProductArchiveResponse](base, productv1connect.ProductServiceProductArchiveProcedure, token,
				&productv1.ProductArchiveRequest{TeamId: team, ProductId: product})
		}),
		product1(productv1connect.ProductServiceProductUnarchiveProcedure, func(token string) error {
			return rpCall[productv1.ProductUnarchiveRequest, productv1.ProductUnarchiveResponse](base, productv1connect.ProductServiceProductUnarchiveProcedure, token,
				&productv1.ProductUnarchiveRequest{TeamId: team, ProductId: product})
		}),
		product1(productv1connect.ProductServiceProductDeleteProcedure, func(token string) error {
			return rpCall[productv1.ProductDeleteRequest, productv1.ProductDeleteResponse](base, productv1connect.ProductServiceProductDeleteProcedure, token,
				&productv1.ProductDeleteRequest{TeamId: team, ProductId: product})
		}),
		// The tags — the list's filter, the page's box, Kelola tag (useProductTagCatalogue, useProductTags, useProductTagUsage).
		product1(productv1connect.ProductServiceProductTagListProcedure, func(token string) error {
			return rpCall[productv1.ProductTagListRequest, productv1.ProductTagListResponse](base, productv1connect.ProductServiceProductTagListProcedure, token,
				&productv1.ProductTagListRequest{TeamId: team, Page: rpPage()})
		}),
		product1(productv1connect.ProductServiceProductTagsByIdsProcedure, func(token string) error {
			return rpCall[productv1.ProductTagsByIdsRequest, productv1.ProductTagsByIdsResponse](base, productv1connect.ProductServiceProductTagsByIdsProcedure, token,
				&productv1.ProductTagsByIdsRequest{TeamId: team, ProductIds: []uint64{product}})
		}),
		product1(productv1connect.ProductServiceProductTagCreateProcedure, func(token string) error {
			return rpCall[productv1.ProductTagCreateRequest, productv1.ProductTagCreateResponse](base, productv1connect.ProductServiceProductTagCreateProcedure, token,
				&productv1.ProductTagCreateRequest{TeamId: team, Name: "Laris"})
		}),
		product1(productv1connect.ProductServiceProductTagAddProcedure, func(token string) error {
			return rpCall[productv1.ProductTagAddRequest, productv1.ProductTagAddResponse](base, productv1connect.ProductServiceProductTagAddProcedure, token,
				&productv1.ProductTagAddRequest{TeamId: team, ProductId: product, TagId: 5})
		}),
		product1(productv1connect.ProductServiceProductTagRemoveProcedure, func(token string) error {
			return rpCall[productv1.ProductTagRemoveRequest, productv1.ProductTagRemoveResponse](base, productv1connect.ProductServiceProductTagRemoveProcedure, token,
				&productv1.ProductTagRemoveRequest{TeamId: team, ProductId: product, TagId: 5})
		}),
		product1(productv1connect.ProductServiceProductSystemTagAddProcedure, func(token string) error {
			return rpCall[productv1.ProductSystemTagAddRequest, productv1.ProductSystemTagAddResponse](base, productv1connect.ProductServiceProductSystemTagAddProcedure, token,
				&productv1.ProductSystemTagAddRequest{TeamId: team, ProductId: product, TagId: 6})
		}),
		product1(productv1connect.ProductServiceProductSystemTagRemoveProcedure, func(token string) error {
			return rpCall[productv1.ProductSystemTagRemoveRequest, productv1.ProductSystemTagRemoveResponse](base, productv1connect.ProductServiceProductSystemTagRemoveProcedure, token,
				&productv1.ProductSystemTagRemoveRequest{TeamId: team, ProductId: product, TagId: 6})
		}),
		open(productv1connect.ProductServiceProductTagSystemCreateProcedure, func(token string) error {
			return rpCall[productv1.ProductTagSystemCreateRequest, productv1.ProductTagSystemCreateResponse](base, productv1connect.ProductServiceProductTagSystemCreateProcedure, token,
				&productv1.ProductTagSystemCreateRequest{Name: "Promo"})
		}),
		open(productv1connect.ProductServiceProductTagRenameProcedure, func(token string) error {
			return rpCall[productv1.ProductTagRenameRequest, productv1.ProductTagRenameResponse](base, productv1connect.ProductServiceProductTagRenameProcedure, token,
				&productv1.ProductTagRenameRequest{TagId: 5, Name: "Paling Laris"})
		}),
		open(productv1connect.ProductServiceProductTagDeleteProcedure, func(token string) error {
			return rpCall[productv1.ProductTagDeleteRequest, productv1.ProductTagDeleteResponse](base, productv1connect.ProductServiceProductTagDeleteProcedure, token,
				&productv1.ProductTagDeleteRequest{TagId: 5})
		}),
		open(productv1connect.ProductServiceProductTagManageListProcedure, func(token string) error {
			return rpCall[productv1.ProductTagManageListRequest, productv1.ProductTagManageListResponse](base, productv1connect.ProductServiceProductTagManageListProcedure, token,
				&productv1.ProductTagManageListRequest{Page: rpPage()})
		}),
		// The page's Riwayat Produk (useProductLogs) — read for the root team's two roles too (readsProductHistory).
		product1(productv1connect.ProductServiceProductLogListProcedure, func(token string) error {
			return rpCall[productv1.ProductLogListRequest, productv1.ProductLogListResponse](base, productv1connect.ProductServiceProductLogListProcedure, token,
				&productv1.ProductLogListRequest{TeamId: team, ProductId: product, Page: rpPage()})
		}),
		// Not a Produk call — the Categories page's — but the brief's list names it: the root team reads it already.
		open(productv1connect.ProductServiceProductCategoryCountsProcedure, func(token string) error {
			return rpCall[productv1.ProductCategoryCountsRequest, productv1.ProductCategoryCountsResponse](base, productv1connect.ProductServiceProductCategoryCountsProcedure, token,
				&productv1.ProductCategoryCountsRequest{})
		}),
		// The stock and cost beside each row and on the product's page — the owner's own reads (useProducts,
		// useProductStats, useProductActivity, BatchSection, PriceSection, HistorySection, DailySection, SuppliersSection,
		// useProductDerived).
		product1(inventoryv1connect.InventoryServiceOwnerStockByIdsProcedure, func(token string) error {
			return rpCall[inventoryv1.OwnerStockByIdsRequest, inventoryv1.OwnerStockByIdsResponse](base, inventoryv1connect.InventoryServiceOwnerStockByIdsProcedure, token,
				&inventoryv1.OwnerStockByIdsRequest{TeamId: team, Filter: &inventoryv1.OwnerStockByIdsFilter{ProductIds: []uint64{product}}})
		}),
		product1(inventoryv1connect.InventoryServiceOwnerStockStatProcedure, func(token string) error {
			return rpCall[inventoryv1.OwnerStockStatRequest, inventoryv1.OwnerStockStatResponse](base, inventoryv1connect.InventoryServiceOwnerStockStatProcedure, token,
				&inventoryv1.OwnerStockStatRequest{TeamId: team})
		}),
		product1(inventoryv1connect.InventoryServiceOwnerBatchListProcedure, func(token string) error {
			return rpCall[inventoryv1.OwnerBatchListRequest, inventoryv1.OwnerBatchListResponse](base, inventoryv1connect.InventoryServiceOwnerBatchListProcedure, token,
				&inventoryv1.OwnerBatchListRequest{TeamId: team, Page: rpPage()})
		}),
		product1(inventoryv1connect.InventoryServiceOwnerCostLayerListProcedure, func(token string) error {
			return rpCall[inventoryv1.OwnerCostLayerListRequest, inventoryv1.OwnerCostLayerListResponse](base, inventoryv1connect.InventoryServiceOwnerCostLayerListProcedure, token,
				&inventoryv1.OwnerCostLayerListRequest{TeamId: team, Page: rpPage()})
		}),
		product1(inventoryv1connect.InventoryServiceOwnerStockHistoryProcedure, func(token string) error {
			return rpCall[inventoryv1.OwnerStockHistoryRequest, inventoryv1.OwnerStockHistoryResponse](base, inventoryv1connect.InventoryServiceOwnerStockHistoryProcedure, token,
				&inventoryv1.OwnerStockHistoryRequest{TeamId: team, Page: rpPage()})
		}),
		product1(inventoryv1connect.InventoryServiceProductDailyMovesProcedure, func(token string) error {
			return rpCall[inventoryv1.ProductDailyMovesRequest, inventoryv1.ProductDailyMovesResponse](base, inventoryv1connect.InventoryServiceProductDailyMovesProcedure, token,
				&inventoryv1.ProductDailyMovesRequest{TeamId: team})
		}),
		product1(inventoryv1connect.InventoryServiceProductSupplierGoodsProcedure, func(token string) error {
			return rpCall[inventoryv1.ProductSupplierGoodsRequest, inventoryv1.ProductSupplierGoodsResponse](base, inventoryv1connect.InventoryServiceProductSupplierGoodsProcedure, token,
				&inventoryv1.ProductSupplierGoodsRequest{TeamId: team, Page: rpPage()})
		}),
		product1(inventoryv1connect.InventoryServiceDiscoverStockByIdsProcedure, func(token string) error {
			return rpCall[inventoryv1.DiscoverStockByIdsRequest, inventoryv1.DiscoverStockByIdsResponse](base, inventoryv1connect.InventoryServiceDiscoverStockByIdsProcedure, token,
				&inventoryv1.DiscoverStockByIdsRequest{TeamId: team, ProductIds: []uint64{product}})
		}),
		// The sales beside them, and the derived products (selling_service).
		product1(sellingv1connect.OrderServiceOrderProductActivityByIdsProcedure, func(token string) error {
			return rpCall[sellingv1.OrderProductActivityByIdsRequest, sellingv1.OrderProductActivityByIdsResponse](base, sellingv1connect.OrderServiceOrderProductActivityByIdsProcedure, token,
				&sellingv1.OrderProductActivityByIdsRequest{TeamId: team})
		}),
		product1(sellingv1connect.OrderServiceOrderActivityStatProcedure, func(token string) error {
			return rpCall[sellingv1.OrderActivityStatRequest, sellingv1.OrderActivityStatResponse](base, sellingv1connect.OrderServiceOrderActivityStatProcedure, token,
				&sellingv1.OrderActivityStatRequest{TeamId: team})
		}),
		product1(sellingv1connect.TeamReturnConfigurationServiceProductDerivedListProcedure, func(token string) error {
			return rpCall[sellingv1.ProductDerivedListRequest, sellingv1.ProductDerivedListResponse](base, sellingv1connect.TeamReturnConfigurationServiceProductDerivedListProcedure, token,
				&sellingv1.ProductDerivedListRequest{TeamId: team})
		}),
		// The page's suppliers (SuppliersSection).
		product1(supplierv1connect.SupplierServiceSupplierByIdsProcedure, func(token string) error {
			return rpCall[supplierv1.SupplierByIdsRequest, supplierv1.SupplierByIdsResponse](base, supplierv1connect.SupplierServiceSupplierByIdsProcedure, token,
				&supplierv1.SupplierByIdsRequest{TeamId: team})
		}),
		product1(supplierv1connect.SupplierChannelServiceSupplierChannelByIdsProcedure, func(token string) error {
			return rpCall[supplierv1.SupplierChannelByIdsRequest, supplierv1.SupplierChannelByIdsResponse](base, supplierv1connect.SupplierChannelServiceSupplierChannelByIdsProcedure, token,
				&supplierv1.SupplierChannelByIdsRequest{TeamId: team})
		}),
		// The form's pictures (ProductImagesInput).
		product1(documentv1connect.DocumentServiceRequestUploadProcedure, func(token string) error {
			return rpCall[documentv1.RequestUploadRequest, documentv1.RequestUploadResponse](base, documentv1connect.DocumentServiceRequestUploadProcedure, token,
				&documentv1.RequestUploadRequest{TeamId: team, ContentType: "image/png", SizeBytes: 10, Filename: "gula.png"})
		}),
		open(documentv1connect.DocumentServiceConfirmUploadProcedure, func(token string) error {
			return rpCall[documentv1.ConfirmUploadRequest, documentv1.ConfirmUploadResponse](base, documentv1connect.DocumentServiceConfirmUploadProcedure, token,
				&documentv1.ConfirmUploadRequest{UploadToken: "t"})
		}),
		// The labels and pickers: the warehouses (the lens, TeamSelect), the picked team and the supplier teams by id, the
		// categories, and the inner team context's own memberships (TeamProvider).
		open(teamv1connect.TeamServiceTeamListProcedure, func(token string) error {
			return rpCall[teamv1.TeamListRequest, teamv1.TeamListResponse](base, teamv1connect.TeamServiceTeamListProcedure, token,
				&teamv1.TeamListRequest{Page: rpPage()})
		}),
		open(teamv1connect.TeamServiceTeamByIdsProcedure, func(token string) error {
			return rpCall[teamv1.TeamByIdsRequest, teamv1.TeamByIdsResponse](base, teamv1connect.TeamServiceTeamByIdsProcedure, token,
				&teamv1.TeamByIdsRequest{Filter: &teamv1.TeamByIdsFilter{Ids: []uint64{team}}})
		}),
		open(categoryv1connect.CategoryServiceCategoryListProcedure, func(token string) error {
			return rpCall[categoryv1.CategoryListRequest, categoryv1.CategoryListResponse](base, categoryv1connect.CategoryServiceCategoryListProcedure, token,
				&categoryv1.CategoryListRequest{})
		}),
		open(userv1connect.UserServiceTeamAccessListProcedure, func(token string) error {
			return rpCall[userv1.TeamAccessListRequest, userv1.TeamAccessListResponse](base, userv1connect.UserServiceTeamAccessListProcedure, token,
				&userv1.TeamAccessListRequest{Page: rpPage()})
		}),
	}
}

// rpServeTheContract serves every service the screens reach as its generated Unimplemented handler behind the real
// access interceptor and the probe — a request the interceptor lets in reaches the handler and answers Unimplemented.
func rpServeTheContract(t *testing.T, probe *rpProbe) string {
	t.Helper()

	opts := connect.WithInterceptors(rpInterceptor(), probe.interceptor())

	mux := http.NewServeMux()
	mux.Handle(productv1connect.NewProductServiceHandler(productv1connect.UnimplementedProductServiceHandler{}, opts))
	mux.Handle(inventoryv1connect.NewInventoryServiceHandler(inventoryv1connect.UnimplementedInventoryServiceHandler{}, opts))
	mux.Handle(sellingv1connect.NewOrderServiceHandler(sellingv1connect.UnimplementedOrderServiceHandler{}, opts))
	mux.Handle(sellingv1connect.NewTeamReturnConfigurationServiceHandler(sellingv1connect.UnimplementedTeamReturnConfigurationServiceHandler{}, opts))
	mux.Handle(supplierv1connect.NewSupplierServiceHandler(supplierv1connect.UnimplementedSupplierServiceHandler{}, opts))
	mux.Handle(supplierv1connect.NewSupplierChannelServiceHandler(supplierv1connect.UnimplementedSupplierChannelServiceHandler{}, opts))
	mux.Handle(documentv1connect.NewDocumentServiceHandler(documentv1connect.UnimplementedDocumentServiceHandler{}, opts))
	mux.Handle(teamv1connect.NewTeamServiceHandler(teamv1connect.UnimplementedTeamServiceHandler{}, opts))
	mux.Handle(categoryv1connect.NewCategoryServiceHandler(categoryv1connect.UnimplementedCategoryServiceHandler{}, opts))
	mux.Handle(userv1connect.NewUserServiceHandler(userv1connect.UnimplementedUserServiceHandler{}, opts))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return server.URL
}

var rpCallers = []struct {
	name string
	user uint64
}{
	{"root", rpRoot},
	{"the administrator", rpAdmin},
}

// Every RPC the root team's Produk screens send with the picked team's id is let in for Root and the Administrator —
// neither holds a role in that team — with that team as the request's scope, and marked an override there.
func TestRootTeamProducts_EveryScreenRPCLetsRootInAsThePickedTeam(t *testing.T) {
	probe := &rpProbe{}
	base := rpServeTheContract(t, probe)

	for _, caller := range rpCallers {
		t.Run(caller.name, func(t *testing.T) {
			token := rpBearer(t, caller.user)

			for _, rpc := range rpScreenRPCs(base) {
				probe.reset()

				err := rpc.call(token)
				if connect.CodeOf(err) != connect.CodeUnimplemented {
					t.Errorf("%s: refused before the handler — %v", rpc.procedure, err)

					continue
				}

				seen, reached := probe.at(rpc.procedure)
				if !reached {
					t.Errorf("%s: the handler was not reached", rpc.procedure)

					continue
				}

				if !rpc.scoped {
					continue
				}

				if seen.scope != rpMelati {
					t.Errorf("%s: scope = %d, want the picked team %d", rpc.procedure, seen.scope, rpMelati)
				}

				if !seen.override {
					t.Errorf("%s: not an override — Root holds no role in the picked team", rpc.procedure)
				}
			}
		})
	}
}

// The gate is live, not open: another selling team's Owner sending the same scoped requests is refused before any
// handler, and the picked team's own Owner is let in WITHOUT the override mark.
func TestRootTeamProducts_TheSameRequestsHoldEveryoneElseToTheirTeam(t *testing.T) {
	probe := &rpProbe{}
	base := rpServeTheContract(t, probe)

	outsider := rpBearer(t, rpOutside)
	owner := rpBearer(t, rpOwner)

	for _, rpc := range rpScreenRPCs(base) {
		if !rpc.scoped {
			continue
		}

		probe.reset()

		err := rpc.call(outsider)
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("%s: another team's Owner got %v, want PermissionDenied", rpc.procedure, err)
		}

		if _, reached := probe.at(rpc.procedure); reached {
			t.Errorf("%s: another team's Owner reached the handler", rpc.procedure)
		}

		probe.reset()

		err = rpc.call(owner)
		if connect.CodeOf(err) == connect.CodePermissionDenied || connect.CodeOf(err) == connect.CodeUnauthenticated {
			// A policy the team's own Owner does not hold (a monitor-only read) is not this test's question.
			continue
		}

		seen, reached := probe.at(rpc.procedure)
		if reached && seen.override {
			t.Errorf("%s: the team's own Owner was marked an override", rpc.procedure)
		}
	}
}

// ── the product writes, on a database ────────────────────────────────────────────────────────────────────────────

type rpTeamCodes struct{}

func (rpTeamCodes) TeamCode(_ context.Context, teamID uint64) (string, error) {
	if teamID == rpMelati {
		return "RP", nil
	}

	return "XX", nil
}

type rpNoHistory struct{}

func (rpNoHistory) ProductHasHistory(context.Context, uint64) (bool, error) { return false, nil }

func rpProductClient(t *testing.T, db *gorm.DB) productv1connect.ProductServiceClient {
	t.Helper()

	products := product_v1.NewService(db, rpNoHistory{}, rpTeamCodes{}, nil, nil, nil)

	mux := http.NewServeMux()
	mux.Handle(productv1connect.NewProductServiceHandler(products, connect.WithInterceptors(rpInterceptor())))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return productv1connect.NewProductServiceClient(server.Client(), server.URL)
}

func rpAs[T any](token string, msg *T) *connect.Request[T] {
	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	return req
}

// rpStamps reads the override stamps a product's tag rows carry: the tag's own (who made it) and its link's (who put it on).
func rpStamps(t *testing.T, db *gorm.DB, tagID, productID uint64) (bool, bool) {
	t.Helper()

	var made bool

	err := db.
		Raw("SELECT created_by_is_override FROM product_tags WHERE id = ?", tagID).
		Scan(&made).
		Error
	if err != nil {
		t.Fatalf("read tag %d: %v", tagID, err)
	}

	var put bool

	err = db.
		Raw("SELECT added_by_is_override FROM product_tag_links WHERE tag_id = ? AND product_id = ?", tagID, productID).
		Scan(&put).
		Error
	if err != nil {
		t.Fatalf("read tag %d on product %d: %v", tagID, productID, err)
	}

	return made, put
}

func rpCount(t *testing.T, db *gorm.DB, query string, args ...any) int64 {
	t.Helper()

	var n int64

	err := db.
		Raw(query, args...).
		Scan(&n).
		Error
	if err != nil {
		t.Fatalf("%s: %v", query, err)
	}

	return n
}

// Root and the Administrator, holding no role in the picked selling team, run its catalogue through the real product
// service exactly as the screens do — create, edit, a tag made and put on and taken off, a system tag, archive, restore
// and delete — every write landing in the picked team, and each tag row stamped as their override.
func TestRootTeamProducts_RootManagesThePickedTeamsCatalogueAsThatTeam(t *testing.T) {
	db := san_testdb.DB(t)
	client := rpProductClient(t, db)
	ctx := context.Background()

	for i, caller := range rpCallers {
		t.Run(caller.name, func(t *testing.T) {
			token := rpBearer(t, caller.user)
			part := []string{"GULA-R", "GULA-A"}[i]

			created, err := client.ProductCreate(ctx, rpAs(token, &productv1.ProductCreateRequest{
				TeamId: rpMelati, ProductCodePart: part, Name: "Gula Aren Cair 500ml",
			}))
			if err != nil {
				t.Fatalf("ProductCreate: %v", err)
			}

			product := created.Msg.GetProduct()
			if product.GetTeamId() != rpMelati || product.GetProductCode() != "RP-"+part {
				t.Fatalf("created in team %d as %q, want team %d as %q", product.GetTeamId(), product.GetProductCode(), rpMelati, "RP-"+part)
			}

			id := product.GetId()

			listed, err := client.ProductList(ctx, rpAs(token, &productv1.ProductListRequest{TeamId: rpMelati, Page: rpPage()}))
			if err != nil {
				t.Fatalf("ProductList: %v", err)
			}

			found := false
			for _, listedID := range listed.Msg.GetIds() {
				found = found || listedID == id
			}

			if !found {
				t.Errorf("ProductList of the picked team does not carry product %d", id)
			}

			name := "Gula Aren Cair 1L"

			_, err = client.ProductUpdate(ctx, rpAs(token, &productv1.ProductUpdateRequest{TeamId: rpMelati, ProductId: id, Name: &name}))
			if err != nil {
				t.Fatalf("ProductUpdate: %v", err)
			}

			detail, err := client.ProductDetail(ctx, rpAs(token, &productv1.ProductDetailRequest{TeamId: rpMelati, ProductId: id}))
			if err != nil {
				t.Fatalf("ProductDetail: %v", err)
			}

			if detail.Msg.GetProduct().GetName() != name {
				t.Errorf("after the edit the product reads %q, want %q", detail.Msg.GetProduct().GetName(), name)
			}

			tag, err := client.ProductTagCreate(ctx, rpAs(token, &productv1.ProductTagCreateRequest{TeamId: rpMelati, Name: "Laris " + part}))
			if err != nil {
				t.Fatalf("ProductTagCreate: %v", err)
			}

			tagID := tag.Msg.GetTag().GetId()

			_, err = client.ProductTagAdd(ctx, rpAs(token, &productv1.ProductTagAddRequest{TeamId: rpMelati, ProductId: id, TagId: tagID}))
			if err != nil {
				t.Fatalf("ProductTagAdd: %v", err)
			}

			made, put := rpStamps(t, db, tagID, id)
			if !made || !put {
				t.Errorf("tag rows stamped made=%v put=%v, want both an override", made, put)
			}

			_, err = client.ProductTagsByIds(ctx, rpAs(token, &productv1.ProductTagsByIdsRequest{TeamId: rpMelati, ProductIds: []uint64{id}}))
			if err != nil {
				t.Errorf("ProductTagsByIds: %v", err)
			}

			_, err = client.ProductTagRemove(ctx, rpAs(token, &productv1.ProductTagRemoveRequest{TeamId: rpMelati, ProductId: id, TagId: tagID}))
			if err != nil {
				t.Fatalf("ProductTagRemove: %v", err)
			}

			links := rpCount(t, db, "SELECT count(*) FROM product_tag_links WHERE tag_id = ? AND product_id = ?", tagID, id)
			if links != 0 {
				t.Errorf("the tag is still on the product after ProductTagRemove (%d links)", links)
			}

			system, err := client.ProductTagSystemCreate(ctx, rpAs(token, &productv1.ProductTagSystemCreateRequest{Name: "Sistem " + part}))
			if err != nil {
				t.Fatalf("ProductTagSystemCreate: %v", err)
			}

			systemID := system.Msg.GetTag().GetId()

			_, err = client.ProductSystemTagAdd(ctx, rpAs(token, &productv1.ProductSystemTagAddRequest{TeamId: rpMelati, ProductId: id, TagId: systemID}))
			if err != nil {
				t.Fatalf("ProductSystemTagAdd: %v", err)
			}

			_, put = rpStamps(t, db, systemID, id)
			if !put {
				t.Error("the system tag put on by Root is not stamped as an override")
			}

			_, err = client.ProductSystemTagRemove(ctx, rpAs(token, &productv1.ProductSystemTagRemoveRequest{TeamId: rpMelati, ProductId: id, TagId: systemID}))
			if err != nil {
				t.Fatalf("ProductSystemTagRemove: %v", err)
			}

			_, err = client.ProductLogList(ctx, rpAs(token, &productv1.ProductLogListRequest{TeamId: rpMelati, ProductId: id, Page: rpPage()}))
			if err != nil {
				t.Errorf("ProductLogList: %v", err)
			}

			_, err = client.ProductArchive(ctx, rpAs(token, &productv1.ProductArchiveRequest{TeamId: rpMelati, ProductId: id}))
			if err != nil {
				t.Fatalf("ProductArchive: %v", err)
			}

			_, err = client.ProductUnarchive(ctx, rpAs(token, &productv1.ProductUnarchiveRequest{TeamId: rpMelati, ProductId: id}))
			if err != nil {
				t.Fatalf("ProductUnarchive: %v", err)
			}

			_, err = client.ProductArchive(ctx, rpAs(token, &productv1.ProductArchiveRequest{TeamId: rpMelati, ProductId: id}))
			if err != nil {
				t.Fatalf("ProductArchive again: %v", err)
			}

			_, err = client.ProductDelete(ctx, rpAs(token, &productv1.ProductDeleteRequest{TeamId: rpMelati, ProductId: id}))
			if err != nil {
				t.Fatalf("ProductDelete: %v", err)
			}

			left := rpCount(t, db, "SELECT count(*) FROM products WHERE id = ?", id)
			if left != 0 {
				t.Errorf("product %d is still there after ProductDelete", id)
			}
		})
	}
}

// The picked team's own Owner making and putting on a tag stamps no override — the stamp is Root's from outside, not
// every write's.
func TestRootTeamProducts_TheTeamsOwnTagsAreNoOverride(t *testing.T) {
	db := san_testdb.DB(t)
	client := rpProductClient(t, db)
	ctx := context.Background()
	token := rpBearer(t, rpOwner)

	created, err := client.ProductCreate(ctx, rpAs(token, &productv1.ProductCreateRequest{TeamId: rpMelati, ProductCodePart: "GULA-O", Name: "Gula Aren"}))
	if err != nil {
		t.Fatalf("ProductCreate: %v", err)
	}

	id := created.Msg.GetProduct().GetId()

	tag, err := client.ProductTagCreate(ctx, rpAs(token, &productv1.ProductTagCreateRequest{TeamId: rpMelati, Name: "Laris Owner"}))
	if err != nil {
		t.Fatalf("ProductTagCreate: %v", err)
	}

	_, err = client.ProductTagAdd(ctx, rpAs(token, &productv1.ProductTagAddRequest{TeamId: rpMelati, ProductId: id, TagId: tag.Msg.GetTag().GetId()}))
	if err != nil {
		t.Fatalf("ProductTagAdd: %v", err)
	}

	made, put := rpStamps(t, db, tag.Msg.GetTag().GetId(), id)
	if made || put {
		t.Errorf("the team's own tag rows stamped made=%v put=%v, want no override", made, put)
	}
}
