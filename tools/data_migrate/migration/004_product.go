package migration

import (
	"context"
	"fmt"
	"log/slog"
	"math"
	"strings"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"
	"gorm.io/datatypes"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1/categoryv1connect"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1/productv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/old_model"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/sideload"
)

type Product struct {
	OldProductID  uint
	TeamName      string // use this for mapping team owner
	ProductName   string
	Images        datatypes.JSONSlice[string]
	Description   string
	ProductCode   string
	MarkupPercent float64
}

// productsQuery is what `migrate products` tracks, one row per live old product. A product is kept only when it has
// a variation, as the variation_values join did — as an EXISTS, because the join sent a product once per variation
// and the identifier must be unique. A var only so a test can point it at scratch tables.
var productsQuery = san_table_mirroring.TrackedQuery{
	Name: "public.migrate_products",
	Query: `select
	t.name as team_name,
	p.id as old_product_id,
	p.name as product_name,
	p.image as images,
	p.desc as description,
	p.ref_id as product_code,
	p.markup_percent
from products p
join teams t on t.id = p.team_id
where
	p.deleted != true
	and exists (select 1 from variation_values vv where vv.product_id = p.id)`,
	IdentifierField: []string{"old_product_id"},
}

// Category is one level of an old product's category path, read through sideload.ProductCategorySideload.
type Category = old_model.ProductCategory

// fallbackPath is where a product goes when its old categories are not a path the new tree can take
// (owner, 2026-12-26: "make category lain > lain").
var fallbackPath = []*Category{{Name: "Lain"}, {Name: "Lain"}}

// pathProblem says why the old categories are not a path, "" when they are: one category per level, from a
// top-level one down, no level skipped. The old product_service files a product under the ONE category picked, so a
// product filed under a leaf alone has no top level.
func pathProblem(path []*Category) string {
	if len(path) == 0 {
		return "no category"
	}

	if !path[0].TopLevel {
		return "its categories do not start at a top-level one"
	}

	for i := 1; i < len(path); i++ {
		switch {
		case path[i].Level == path[i-1].Level:
			return "two categories at one level: " + path[i-1].Name + ", " + path[i].Name
		case path[i].Level != path[i-1].Level+1:
			return "a level is missing above " + path[i].Name
		}
	}

	return ""
}

// crossMarkupBps turns the old markup into the new one, keeping the price another team pays. The old system charged
// cost × 100 / (100 − markup) (db_models.MarkupValue.Markup); the new one charges cost + cost × bps / 10000. So an
// old 20 (cost / 0.8) is 2500 bps (cost × 1.25). Outside what the new system takes (0 to 100000 bps), ok is false.
func crossMarkupBps(markupPercent float64) (uint32, bool) {
	if markupPercent == 0 {
		return 0, true
	}

	if markupPercent < 0 || markupPercent >= 100 {
		return 0, false
	}

	bps := math.Round(10000 * markupPercent / (100 - markupPercent))
	if bps > 100000 {
		return 0, false
	}

	return uint32(bps), true
}

// cut keeps at most limit characters of text, the limit the new system's field takes.
func cut(text string, limit int) (string, bool) {
	runes := []rune(text)
	if len(runes) <= limit {
		return text, false
	}

	return string(runes[:limit]), true
}

// findProduct is the new product holding this composed code in the team, nil when none (an archived one is not
// looked at: its code is still refused as taken on create).
func findProduct(ctx context.Context, productServiceClient productv1connect.ProductServiceClient, teamID uint64, code string) (*productv1.ProductRowItem, error) {
	res, err := productServiceClient.ProductList(ctx, connect.NewRequest(&productv1.ProductListRequest{
		TeamId:      teamID,
		Filter:      &productv1.ProductListFilter{Q: code},
		DataRequest: []productv1.ProductListDataType{productv1.ProductListDataType_PRODUCT_LIST_DATA_TYPE_PRODUCT},
		Page:        &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		return nil, fmt.Errorf("finding product %s: %w", code, err)
	}

	// The search also matches a longer code holding this one: only the exact code counts.
	for _, item := range res.Msg.GetItems() {
		for _, row := range item.GetProduct().GetMapData() {
			if row.GetProductCode() == code {
				return row, nil
			}
		}
	}

	return nil, nil
}

type categoryKey struct {
	parentID uint64
	name     string
}

func keyOf(parentID uint64, name string) categoryKey {
	return categoryKey{parentID: parentID, name: strings.ToLower(strings.TrimSpace(name))}
}

// ProductMigrationAction is `data_migrate migrate products`.
type ProductMigrationAction cli.ActionFunc

func NewProductMigrationAction(
	migrationDB *database.MigrationDatabase,
	productServiceClient productv1connect.ProductServiceClient,
	categoryServiceClient categoryv1connect.CategoryServiceClient,
	teamServiceClient teamv1connect.TeamServiceClient,
	imageCopier *ImageCopier,
	productCategories sideload.ProductCategorySideload,
) ProductMigrationAction {
	db := migrationDB.Old()

	// ctx arrives logged in as root: `migrate`'s Before (RootLogin) did it.
	return func(ctx context.Context, c *cli.Command) error {
		// The new teams by name, read once: a product row names its team by name. A name two new teams share
		// cannot place a product.
		teams := map[string][]*teamv1.TeamRowItem{}

		for page := uint32(1); ; page++ {
			res, err := teamServiceClient.TeamList(ctx, connect.NewRequest(&teamv1.TeamListRequest{
				DataRequest: []teamv1.TeamListDataType{teamv1.TeamListDataType_TEAM_LIST_DATA_TYPE_TEAM},
				Page:        &commonv1.CommonPagination{Page: page, Limit: 200},
			}))
			if err != nil {
				return fmt.Errorf("reading the new teams: %w", err)
			}

			for _, item := range res.Msg.GetItems() {
				for _, row := range item.GetTeam().GetMapData() {
					teams[row.GetName()] = append(teams[row.GetName()], row)
				}
			}

			if page >= res.Msg.GetPageInfo().GetTotalPage() {
				break
			}
		}

		// The new category tree, read once and grown as old paths are filed: (parent, name in lower case) → id.
		categories := map[categoryKey]uint64{}

		res, err := categoryServiceClient.CategoryList(ctx, connect.NewRequest(&categoryv1.CategoryListRequest{}))
		if err != nil {
			return fmt.Errorf("reading the new categories: %w", err)
		}

		for _, category := range res.Msg.GetCategories() {
			categories[keyOf(category.GetParentId(), category.GetName())] = category.GetId()
		}

		query := productsQuery

		return san_table_mirroring.TrackWithQuery(ctx, db, &query, func(ctx context.Context, change san_table_mirroring.Change[*Product]) error {
			// Deleted in the old system (or no variation left): the new product stays.
			if change.Change == san_table_mirroring.ChangeTypeDeleted {
				slog.Info("product removed from the old system, the new product is kept", "key", change.Key)
				return change.Ack(db)
			}

			product := change.Data

			// Not acked in any of these: fixed in the old system or the new one, the next run takes it.
			team := teams[product.TeamName]
			if len(team) != 1 {
				slog.Warn("team not in the new system, or its name held by several new teams", "team", product.TeamName, "matches", len(team), "product", product.OldProductID)
				return nil
			}

			// The old code as it is, as the team's part: the new system puts the team's code in front
			// (`S1-HERI-P-X-3C` is stored `S1-S1-HERI-P-X-3C`).
			part := strings.TrimSpace(product.ProductCode)
			if part == "" {
				slog.Warn("product has no code", "product", product.OldProductID, "name", product.ProductName)
				return nil
			}

			if team[0].GetTeamCode() == "" {
				slog.Warn("the new team has no code to compose the product code with", "team", product.TeamName, "product", product.OldProductID)
				return nil
			}

			teamID := team[0].GetId()
			code := team[0].GetTeamCode() + "-" + part

			// Already in the new system — made by an earlier run, or before images were copied: it is migrated, and
			// it only gets the old images when it has none (an edit is not copied).
			existing, err := findProduct(ctx, productServiceClient, teamID, code)
			if err != nil {
				return err
			}

			if existing != nil {
				if existing.GetDefaultImageUrl() != "" || len(product.Images) == 0 {
					slog.Info("product already migrated", "product", product.OldProductID, "code", code)
					return change.Ack(db)
				}

				images, err := imageCopier.CopyAll(ctx, teamID, product.Images)
				if err != nil {
					return fmt.Errorf("product %d: %w", product.OldProductID, err)
				}

				if len(images) > 0 {
					slog.Info("add the old images to a product migrated without them", "product", product.OldProductID, "code", code, "images", len(images))

					_, err = productServiceClient.ProductUpdate(ctx, connect.NewRequest(&productv1.ProductUpdateRequest{
						TeamId:    teamID,
						ProductId: existing.GetId(),
						Images:    &productv1.ProductImages{Items: images},
					}))
					if err != nil {
						return fmt.Errorf("product %d: adding its images: %w", product.OldProductID, err)
					}
				}

				return change.Ack(db)
			}

			markupBps, ok := crossMarkupBps(product.MarkupPercent)
			if !ok {
				slog.Warn("markup the new system cannot hold", "product", product.OldProductID, "markup_percent", product.MarkupPercent)
				return nil
			}

			// The old path: from the on-disk sideload, the old database the first time.
			path, err := productCategories.GetByProductID(product.OldProductID)
			if err != nil {
				return fmt.Errorf("reading product %d's categories: %w", product.OldProductID, err)
			}

			why := pathProblem(path)
			if why != "" {
				slog.Warn("old category not usable, filed under Lain > Lain", "product", product.OldProductID, "name", product.ProductName, "why", why)
				path = fallbackPath
			}

			// The old path, top level first, found or made in the new tree: the product goes under its last.
			var categoryID uint64

			for _, category := range path {
				key := keyOf(categoryID, category.Name)

				id, ok := categories[key]
				if !ok {
					created, err := categoryServiceClient.CategoryCreate(ctx, connect.NewRequest(&categoryv1.CategoryCreateRequest{
						Name:     strings.TrimSpace(category.Name),
						ParentId: categoryID,
					}))
					if err != nil {
						return fmt.Errorf("product %d: creating category %q: %w", product.OldProductID, category.Name, err)
					}

					id = created.Msg.GetCategory().GetId()
					categories[key] = id

					slog.Info("create category", "name", category.Name, "parent", categoryID)
				}

				categoryID = id
			}

			name, nameCut := cut(strings.TrimSpace(product.ProductName), 200)
			description, descriptionCut := cut(product.Description, 1000)

			if nameCut || descriptionCut {
				slog.Warn("name or description longer than the new system takes, cut", "product", product.OldProductID, "name_cut", nameCut, "description_cut", descriptionCut)
			}

			// Copied last, once nothing above can leave the row waiting: an upload is not made for a product not created.
			images, err := imageCopier.CopyAll(ctx, teamID, product.Images)
			if err != nil {
				return fmt.Errorf("product %d: %w", product.OldProductID, err)
			}

			slog.Info("create product", "product", product.OldProductID, "code", code, "team", product.TeamName, "images", len(images))

			_, err = productServiceClient.ProductCreate(ctx, connect.NewRequest(&productv1.ProductCreateRequest{
				TeamId:          teamID,
				ProductCodePart: part,
				Name:            name,
				Description:     description,
				CategoryId:      categoryID,
				Images:          images,
				CrossMarkupBps:  markupBps,
			}))
			if err != nil {
				refusal, ok := san_refusal.Of[*productv1.ProductServiceError](err)
				if !ok {
					return fmt.Errorf("product %d: %w", product.OldProductID, err)
				}

				// Held by an archived product (findProduct looks at live ones only).
				if refusal.GetProductCodeTaken() != nil {
					slog.Info("product code already taken, counted as migrated", "product", product.OldProductID, "code", part)
					return change.Ack(db)
				}

				if refusal.GetTeamHasNoCode() != nil {
					slog.Warn("the new team has no code to compose the product code with", "team", product.TeamName, "product", product.OldProductID)
					return nil
				}

				return fmt.Errorf("product %d: %w", product.OldProductID, err)
			}

			return change.Ack(db)
		})
	}
}
