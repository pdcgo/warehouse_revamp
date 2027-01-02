package migration

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1/categoryv1connect"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	documentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1/documentv1connect"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1/productv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/config"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/sideload"
)

var (
	pngBytes  = []byte("\x89PNG\r\n\x1a\n-a png")
	jpegBytes = []byte("\xff\xd8\xff\xe0-a jpeg")
)

// newCatalogue is the new system as `migrate products` sees it: teams, categories, products (a composed code already
// held is refused the way product_service refuses it) and document_service's two-phase upload, its PUT signed by a
// header that must come back.
type newCatalogue struct {
	teamv1connect.UnimplementedTeamServiceHandler
	categoryv1connect.UnimplementedCategoryServiceHandler
	productv1connect.UnimplementedProductServiceHandler
	documentv1connect.UnimplementedDocumentServiceHandler

	mu         sync.Mutex
	url        string
	teams      map[uint64]*teamv1.TeamRowItem
	categories []*categoryv1.Category
	products   map[string]*productv1.ProductRowItem       // composed code → row
	creates    map[string]*productv1.ProductCreateRequest // composed code → what created it
	galleries  map[uint64][]*productv1.ProductImage
	updates    int
	pending    map[string]string // upload token → filename
	requests   int
	uploaded   map[string][]byte // upload token → the bytes PUT
}

func (n *newCatalogue) TeamList(
	_ context.Context,
	_ *connect.Request[teamv1.TeamListRequest],
) (*connect.Response[teamv1.TeamListResponse], error) {
	return connect.NewResponse(&teamv1.TeamListResponse{
		Items:    []*teamv1.TeamListResponseItem{{D: &teamv1.TeamListResponseItem_Team{Team: &teamv1.TeamRowMapItem{MapData: n.teams}}}},
		PageInfo: &commonv1.PageInfo{CurrentPage: 1, TotalPage: 1},
	}), nil
}

func (n *newCatalogue) CategoryList(
	_ context.Context,
	_ *connect.Request[categoryv1.CategoryListRequest],
) (*connect.Response[categoryv1.CategoryListResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	return connect.NewResponse(&categoryv1.CategoryListResponse{Categories: slices.Clone(n.categories)}), nil
}

func (n *newCatalogue) CategoryCreate(
	_ context.Context,
	req *connect.Request[categoryv1.CategoryCreateRequest],
) (*connect.Response[categoryv1.CategoryCreateResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	category := &categoryv1.Category{Id: uint64(100 + len(n.categories)), Name: req.Msg.GetName(), ParentId: req.Msg.GetParentId()}
	n.categories = append(n.categories, category)

	return connect.NewResponse(&categoryv1.CategoryCreateResponse{Category: category}), nil
}

func (n *newCatalogue) ProductList(
	_ context.Context,
	req *connect.Request[productv1.ProductListRequest],
) (*connect.Response[productv1.ProductListResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	rows := map[uint64]*productv1.ProductRowItem{}

	for code, row := range n.products {
		if row.GetTeamId() == req.Msg.GetTeamId() && strings.Contains(code, req.Msg.GetFilter().GetQ()) {
			rows[row.GetId()] = row
		}
	}

	return connect.NewResponse(&productv1.ProductListResponse{
		Items:    []*productv1.ProductListResponseItem{{D: &productv1.ProductListResponseItem_Product{Product: &productv1.ProductRowMapItem{MapData: rows}}}},
		PageInfo: &commonv1.PageInfo{CurrentPage: 1, TotalPage: 1},
	}), nil
}

func (n *newCatalogue) ProductCreate(
	_ context.Context,
	req *connect.Request[productv1.ProductCreateRequest],
) (*connect.Response[productv1.ProductCreateResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	code := n.teams[req.Msg.GetTeamId()].GetTeamCode() + "-" + req.Msg.GetProductCodePart()
	if _, taken := n.products[code]; taken {
		return nil, san_refusal.New(connect.CodeAlreadyExists, errors.New("product code taken"),
			&productv1.ProductServiceError{Err: &productv1.ProductServiceError_ProductCodeTaken{ProductCodeTaken: &productv1.ProductCodeTakenError{}}})
	}

	row := &productv1.ProductRowItem{Id: uint64(1000 + len(n.products)), TeamId: req.Msg.GetTeamId(), ProductCode: code, Name: req.Msg.GetName()}
	if len(req.Msg.GetImages()) > 0 {
		row.DefaultImageUrl = req.Msg.GetImages()[0].GetUrl()
	}

	n.products[code] = row
	n.creates[code] = req.Msg
	n.galleries[row.GetId()] = req.Msg.GetImages()

	return connect.NewResponse(&productv1.ProductCreateResponse{}), nil
}

func (n *newCatalogue) ProductUpdate(
	_ context.Context,
	req *connect.Request[productv1.ProductUpdateRequest],
) (*connect.Response[productv1.ProductUpdateResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	n.updates++
	n.galleries[req.Msg.GetProductId()] = req.Msg.GetImages().GetItems()

	return connect.NewResponse(&productv1.ProductUpdateResponse{}), nil
}

func (n *newCatalogue) RequestUpload(
	_ context.Context,
	req *connect.Request[documentv1.RequestUploadRequest],
) (*connect.Response[documentv1.RequestUploadResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	if req.Msg.GetResourceType() != documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_PRODUCT_IMAGE {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("not a product image"))
	}

	n.requests++

	token := "tok-" + req.Msg.GetFilename()
	n.pending[token] = req.Msg.GetFilename()

	return connect.NewResponse(&documentv1.RequestUploadResponse{
		UploadUrl:   n.url + "/put/" + token,
		Method:      http.MethodPut,
		Headers:     map[string]string{"X-Signed": "yes", "Content-Type": req.Msg.GetContentType()},
		UploadToken: token,
	}), nil
}

func (n *newCatalogue) ConfirmUpload(
	_ context.Context,
	req *connect.Request[documentv1.ConfirmUploadRequest],
) (*connect.Response[documentv1.ConfirmUploadResponse], error) {
	n.mu.Lock()
	defer n.mu.Unlock()

	filename := n.pending[req.Msg.GetUploadToken()]
	if _, ok := n.uploaded[req.Msg.GetUploadToken()]; !ok {
		return nil, connect.NewError(connect.CodeFailedPrecondition, errors.New("nothing was uploaded"))
	}

	return connect.NewResponse(&documentv1.ConfirmUploadResponse{Document: &documentv1.Document{
		PublicUrl:    "https://cdn.test/" + filename,
		ThumbnailUrl: "https://cdn.test/thumbnails/" + filename,
	}}), nil
}

// put is the storage behind upload_url: a PUT without the signed header is refused.
func (n *newCatalogue) put(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut || r.Header.Get("X-Signed") != "yes" {
		http.Error(w, "unsigned", http.StatusForbidden)
		return
	}

	data, _ := io.ReadAll(r.Body)

	n.mu.Lock()
	n.uploaded[strings.TrimPrefix(r.URL.Path, "/put/")] = data
	n.mu.Unlock()
}

// oldAssets is the old system's /v1/assets/get: img-a a PNG, img-b a JPEG sent as octet-stream, any other id a 500.
func oldAssets(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Query().Get("id") {
	case "img-a":
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(pngBytes)
	case "img-b":
		w.Header().Set("Content-Type", "application/octet-stream")
		_, _ = w.Write(jpegBytes)
	default:
		http.Error(w, "image empty", http.StatusInternalServerError)
	}
}

// path names a category by its chain of names, top level first.
func (n *newCatalogue) path(id uint64) string {
	names := []string{}

	for id != 0 {
		for _, category := range n.categories {
			if category.GetId() == id {
				names = append([]string{category.GetName()}, names...)
				id = category.GetParentId()

				break
			}
		}
	}

	return strings.Join(names, " > ")
}

// Each live old product with a variation becomes one new product in the team of its name, under its old category
// path (found, else made), its code the old one behind the team's code, its markup the same price and its images
// fetched from the old system and uploaded again; a product already there gets the old images only when it has none;
// a row the new system cannot take yet waits, and a run after the first sends nothing new.
func TestMigrateProducts(t *testing.T) {
	db := san_testdb.Pool(t)

	buf := make([]byte, 5)
	_, _ = rand.Read(buf)
	schema := "dmt_" + hex.EncodeToString(buf)

	t.Cleanup(func() {
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + ` CASCADE`)
		db.Exec(`DROP SCHEMA IF EXISTS ` + schema + `_track CASCADE`)
	})

	exec := func(sql string) {
		t.Helper()

		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	exec(`CREATE SCHEMA ` + schema)
	exec(`CREATE TABLE ` + schema + `.teams (id bigint PRIMARY KEY, team_code text, name text)`)
	exec(`CREATE TABLE ` + schema + `.products (id bigint PRIMARY KEY, team_id bigint, deleted boolean, name text,
		image jsonb, "desc" text, ref_id text, markup_percent double precision)`)
	exec(`CREATE TABLE ` + schema + `.variation_values (id bigint PRIMARY KEY, product_id bigint)`)
	exec(`CREATE TABLE ` + schema + `.categories (id bigint PRIMARY KEY, parent_id bigint, level int, name text)`)
	exec(`CREATE TABLE ` + schema + `.product_category (product_id bigint, category_id bigint)`)

	exec(`INSERT INTO ` + schema + `.teams VALUES (1, 'S1', 'Toko Satu'), (2, 'S2', 'Toko Dua'), (3, 'X9', 'Not migrated')`)
	exec(`INSERT INTO ` + schema + `.categories VALUES
		(1, NULL, 1, 'Fashion'), (2, 1, 2, 'Kaos'), (3, 2, 3, 'Kaos Polos'),
		(4, NULL, 1, 'Dapur'), (5, 4, 2, 'Panci')`)
	exec(`INSERT INTO ` + schema + `.products VALUES
		(10, 1, false, 'Kaos Hitam', '["img-a", "img-missing", "img-b"]', 'Kaos polos', 'S1-HERI-P-X-A', 20),
		(11, 1, false, 'Kaos Putih', '[]', '', 'S1-HERI-P-X-B', 0),
		(12, 2, false, 'Panci Besar', '[]', '` + strings.Repeat("d", 1200) + `', 'S2-BUDI-P-X-C', 50),
		(13, 1, true, 'Dihapus', '[]', '', 'S1-HERI-P-X-D', 0),
		(14, 1, false, 'Tanpa Variasi', '[]', '', 'S1-HERI-P-X-E', 0),
		(15, 1, false, 'Tanpa Kategori', '["img-a"]', '', 'S1-HERI-P-X-F', 0),
		(16, 3, false, 'Tim Lain', '["img-a"]', '', 'X9-ANI-P-X-10', 0),
		(17, 2, false, 'Sudah Ada', '["img-b"]', '', 'S2-BUDI-P-X-11', 0),
		(18, 2, false, 'Ada Bergambar', '["img-a"]', '', 'S2-BUDI-P-X-12', 0),
		(19, 1, false, 'Hanya Daun', '[]', '', 'S1-HERI-P-X-13', 0)`)
	// Kaos Hitam has three variations: still one product.
	exec(`INSERT INTO ` + schema + `.variation_values VALUES (1, 10), (2, 10), (3, 10), (4, 11), (5, 12), (6, 13), (7, 15), (8, 16),
		(9, 17), (10, 18), (11, 19)`)
	// Filed under every level of its path: Kaos Hitam and Kaos Putih under Fashion > Kaos > Kaos Polos, Panci Besar
	// under Dapur > Panci. Hanya Daun under the leaf Kaos Polos alone, as the old product_service files one.
	exec(`INSERT INTO ` + schema + `.product_category VALUES (10, 3), (10, 1), (10, 2), (11, 1), (11, 2), (11, 3), (12, 5), (12, 4),
		(16, 1), (17, 4), (18, 4), (19, 3)`)

	query := productsQuery
	productsQuery.Name = schema + ".migrate_products"
	productsQuery.Query = strings.NewReplacer(" products ", " "+schema+".products ", " teams ", " "+schema+".teams ",
		" variation_values ", " "+schema+".variation_values ").Replace(query.Query)
	t.Cleanup(func() { productsQuery = query })

	categoriesSQL := sideload.ProductCategoriesSQL
	sideload.ProductCategoriesSQL = strings.NewReplacer(" product_category ", " "+schema+".product_category ", " categories ", " "+schema+".categories ").Replace(categoriesSQL)
	t.Cleanup(func() { sideload.ProductCategoriesSQL = categoriesSQL })

	// The real sideload, its index in a scratch folder: the paths come through it.
	productCategories, closeIndex, err := sideload.NewProductCategorySideload(&config.Config{Cache: config.Cache{SideloadDir: t.TempDir()}}, &database.MigrationDatabase{OldDB: db})
	if err != nil {
		t.Fatalf("NewProductCategorySideload: %v", err)
	}

	t.Cleanup(closeIndex)

	backoff := fetchBackoff
	fetchBackoff = time.Millisecond
	t.Cleanup(func() { fetchBackoff = backoff })

	catalogue := &newCatalogue{
		teams: map[uint64]*teamv1.TeamRowItem{
			1:  {Id: 1, Name: "Root", TeamCode: "ROOT"},
			20: {Id: 20, Name: "Toko Satu", TeamCode: "S1"},
			21: {Id: 21, Name: "Toko Dua", TeamCode: "S2"},
		},
		// Fashion is in the new tree already, under another case.
		categories: []*categoryv1.Category{{Id: 50, Name: "FASHION"}},
		// Sudah Ada was made by an earlier run without images; Ada Bergambar has its cover already.
		products: map[string]*productv1.ProductRowItem{
			"S2-S2-BUDI-P-X-11": {Id: 900, TeamId: 21, ProductCode: "S2-S2-BUDI-P-X-11", Name: "Sudah Ada"},
			"S2-S2-BUDI-P-X-12": {Id: 901, TeamId: 21, ProductCode: "S2-S2-BUDI-P-X-12", Name: "Ada Bergambar", DefaultImageUrl: "https://cdn.test/old.png"},
		},
		creates:   map[string]*productv1.ProductCreateRequest{},
		galleries: map[uint64][]*productv1.ProductImage{},
		pending:   map[string]string{},
		uploaded:  map[string][]byte{},
	}

	mux := http.NewServeMux()
	mux.Handle(teamv1connect.NewTeamServiceHandler(catalogue))
	mux.Handle(categoryv1connect.NewCategoryServiceHandler(catalogue))
	mux.Handle(productv1connect.NewProductServiceHandler(catalogue))
	mux.Handle(documentv1connect.NewDocumentServiceHandler(catalogue))
	mux.HandleFunc("/put/", catalogue.put)
	mux.HandleFunc("/v1/assets/get", oldAssets)

	server := httptest.NewServer(mux)
	defer server.Close()

	catalogue.url = server.URL

	migrate := NewProductMigrationAction(&database.MigrationDatabase{OldDB: db},
		productv1connect.NewProductServiceClient(server.Client(), server.URL),
		categoryv1connect.NewCategoryServiceClient(server.Client(), server.URL),
		teamv1connect.NewTeamServiceClient(server.Client(), server.URL),
		NewImageCopier(OldAssetURL(server.URL+"/v1/assets/get"), documentv1connect.NewDocumentServiceClient(server.Client(), server.URL)),
		productCategories)

	err = migrate(context.Background(), &cli.Command{})
	if err != nil {
		t.Fatalf("first run: %v", err)
	}

	type want struct {
		team     uint64
		name     string
		category string
		bps      uint32
		images   string
	}

	wants := map[string]want{
		// img-missing answered a 500 on the first try and all 3 retries: skipped, the other two kept in order.
		"S1-S1-HERI-P-X-A": {20, "Kaos Hitam", "FASHION > Kaos > Kaos Polos", 2500, "https://cdn.test/img-a.png https://cdn.test/img-b.jpg"},
		"S1-S1-HERI-P-X-B": {20, "Kaos Putih", "FASHION > Kaos > Kaos Polos", 0, ""},
		"S2-S2-BUDI-P-X-C": {21, "Panci Besar", "Dapur > Panci", 10000, ""},
		// No category, and a leaf without its parents: Lain > Lain.
		"S1-S1-HERI-P-X-F":  {20, "Tanpa Kategori", "Lain > Lain", 0, "https://cdn.test/img-a.png"},
		"S1-S1-HERI-P-X-13": {20, "Hanya Daun", "Lain > Lain", 0, ""},
	}

	urls := func(images []*productv1.ProductImage) string {
		got := []string{}
		for _, image := range images {
			got = append(got, image.GetUrl())
		}

		return strings.Join(got, " ")
	}

	for code, w := range wants {
		got := catalogue.creates[code]
		if got == nil {
			t.Errorf("%s not created", code)
			continue
		}

		if got.GetTeamId() != w.team || got.GetName() != w.name || catalogue.path(got.GetCategoryId()) != w.category ||
			got.GetCrossMarkupBps() != w.bps || urls(got.GetImages()) != w.images {
			t.Errorf("%s: team %d, name %q, category %q, markup %d bps, images %q; want %d, %q, %q, %d, %q", code,
				got.GetTeamId(), got.GetName(), catalogue.path(got.GetCategoryId()), got.GetCrossMarkupBps(), urls(got.GetImages()),
				w.team, w.name, w.category, w.bps, w.images)
		}
	}

	if thumb := catalogue.creates["S1-S1-HERI-P-X-A"].GetImages()[0].GetThumbnailUrl(); thumb != "https://cdn.test/thumbnails/img-a.png" {
		t.Errorf("cover thumbnail %q, want the one ConfirmUpload answered", thumb)
	}

	if n := len([]rune(catalogue.creates["S2-S2-BUDI-P-X-C"].GetDescription())); n != 1000 {
		t.Errorf("a 1200-character description arrived with %d, want it cut to 1000", n)
	}

	// The bytes uploaded are the old image's own; img-b, sent as octet-stream, is stored as the JPEG it is.
	if string(catalogue.uploaded["tok-img-a.png"]) != string(pngBytes) || string(catalogue.uploaded["tok-img-b.jpg"]) != string(jpegBytes) {
		t.Errorf("uploaded %v, not the old images' bytes", slices.Sorted(maps.Keys(catalogue.uploaded)))
	}

	// Sudah Ada had no image: it got the old one. Ada Bergambar had its cover: left alone.
	if got := urls(catalogue.galleries[900]); got != "https://cdn.test/img-b.jpg" || catalogue.updates != 1 {
		t.Errorf("Sudah Ada's gallery %q after %d updates, want https://cdn.test/img-b.jpg after 1", got, catalogue.updates)
	}

	// The deleted, the one without a variation and the one in a team not migrated never became products.
	if len(catalogue.products) != 7 {
		t.Errorf("%d products in the new system, want 7 (5 created, 2 there before)", len(catalogue.products))
	}

	// Fashion found under another case, Kaos and Kaos Polos made once, Dapur and Panci made, Lain > Lain made once.
	if len(catalogue.categories) != 7 {
		t.Errorf("%d new categories, want 5: %v", len(catalogue.categories), catalogue.categories)
	}

	var acked int64

	err = db.Raw(`SELECT count(*) FROM ` + schema + `_track.migrate_products_view_track`).Scan(&acked).Error
	if err != nil {
		t.Fatal(err)
	}

	// 8 rows in the query: 5 created, Sudah Ada and Ada Bergambar acked; Tim Lain waits, and its image was never
	// uploaded.
	if acked != 7 {
		t.Errorf("%d rows acknowledged, want 7", acked)
	}

	// img-a and img-b for Kaos Hitam, img-b again for Sudah Ada, img-a for Tanpa Kategori; img-missing never got as far
	// as an upload.
	if catalogue.requests != 4 {
		t.Errorf("%d uploads requested, want 4", catalogue.requests)
	}

	creates, updates, requests := len(catalogue.creates), catalogue.updates, catalogue.requests

	err = migrate(context.Background(), &cli.Command{})
	if err != nil {
		t.Fatalf("second run: %v", err)
	}

	if len(catalogue.creates) != creates || catalogue.updates != updates || catalogue.requests != requests {
		t.Errorf("second run: %d creates, %d updates, %d uploads; want none new", len(catalogue.creates)-creates,
			catalogue.updates-updates, catalogue.requests-requests)
	}
}

// The old system not answering at all stops the run: it is not an image to skip.
func TestImageCopierStopsWhenTheOldSystemIsDown(t *testing.T) {
	backoff := fetchBackoff
	fetchBackoff = time.Millisecond
	t.Cleanup(func() { fetchBackoff = backoff })

	down := httptest.NewServer(http.NotFoundHandler())
	address := down.URL
	down.Close()

	copier := NewImageCopier(OldAssetURL(address+"/v1/assets/get"), nil)

	_, err := copier.CopyAll(context.Background(), 20, []string{"img-a"})
	if err == nil || errors.Is(err, errImageMissing) {
		t.Errorf("CopyAll with the old system down: %v, want an error that stops the run", err)
	}
}

func TestCrossMarkupBps(t *testing.T) {
	for _, c := range []struct {
		percent float64
		bps     uint32
		ok      bool
	}{
		{0, 0, true},
		{20, 2500, true},  // cost / 0.8 = cost × 1.25
		{50, 10000, true}, // cost / 0.5 = cost × 2
		{10, 1111, true},  // cost / 0.9 = cost × 1.1111
		{90.9, 99890, true},
		{91, 0, false}, // over 1000%
		{100, 0, false},
		{-5, 0, false},
	} {
		bps, ok := crossMarkupBps(c.percent)
		if bps != c.bps || ok != c.ok {
			t.Errorf("crossMarkupBps(%v) = %d, %v; want %d, %v", c.percent, bps, ok, c.bps, c.ok)
		}
	}

}

// A path is one category per level from a top-level one down; anything else is said why.
func TestPathProblem(t *testing.T) {
	top := &Category{Level: 0, Name: "Fashion", TopLevel: true}
	kaos := &Category{Level: 1, Name: "Kaos"}
	polos := &Category{Level: 2, Name: "Kaos Polos"}

	for _, c := range []struct {
		path []*Category
		why  string
	}{
		{[]*Category{top, kaos, polos}, ""},
		{[]*Category{top}, ""},
		{nil, "no category"},
		{[]*Category{polos}, "its categories do not start at a top-level one"},
		{[]*Category{top, kaos, {Level: 1, Name: "Kemeja"}}, "two categories at one level: Kaos, Kemeja"},
		{[]*Category{top, polos}, "a level is missing above Kaos Polos"},
	} {
		if why := pathProblem(c.path); why != c.why {
			t.Errorf("pathProblem(%d categories) = %q, want %q", len(c.path), why, c.why)
		}
	}
}

// A 500 is retried 3 times, waiting longer each time (1×, 2×, 4× the backoff); an image arriving on a retry is copied,
// one still a 500 after the 3 is skipped, and a 404 is not retried.
func TestImageFetchRetriesA500(t *testing.T) {
	backoff := fetchBackoff
	fetchBackoff = 5 * time.Millisecond
	t.Cleanup(func() { fetchBackoff = backoff })

	var (
		mu    sync.Mutex
		calls = map[string][]time.Time{}
	)

	old := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("id")

		mu.Lock()
		calls[id] = append(calls[id], time.Now())
		n := len(calls[id])
		mu.Unlock()

		switch {
		case id == "late" && n == 3: // two 500s, then the image
			w.Header().Set("Content-Type", "image/png")
			_, _ = w.Write(pngBytes)
		case id == "gone":
			http.NotFound(w, r)
		default:
			http.Error(w, "image empty", http.StatusInternalServerError)
		}
	}))
	defer old.Close()

	copier := NewImageCopier(OldAssetURL(old.URL), nil)

	data, contentType, err := copier.fetch(context.Background(), "late")
	if err != nil || string(data) != string(pngBytes) || contentType != "image/png" {
		t.Errorf("late: %q %q %v, want the PNG after two retries", data, contentType, err)
	}

	_, _, err = copier.fetch(context.Background(), "broken")
	if !errors.Is(err, errImageMissing) {
		t.Errorf("broken: %v, want it skipped as missing after the retries", err)
	}

	_, _, err = copier.fetch(context.Background(), "gone")
	if !errors.Is(err, errImageMissing) {
		t.Errorf("gone: %v, want it skipped as missing", err)
	}

	if got := []int{len(calls["late"]), len(calls["broken"]), len(calls["gone"])}; !slices.Equal(got, []int{3, 4, 1}) {
		t.Errorf("asked late, broken, gone %v times, want [3 4 1]", got)
	}

	// The waits between broken's 4 calls grow: at least 5, 10 and 20 ms.
	at := calls["broken"]
	for i, least := range []time.Duration{5, 10, 20} {
		if i+1 < len(at) {
			if gap := at[i+1].Sub(at[i]); gap < least*time.Millisecond {
				t.Errorf("wait before retry %d was %v, want at least %v", i+1, gap, least*time.Millisecond)
			}
		}
	}
}
