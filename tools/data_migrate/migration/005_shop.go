package migration

import (
	"context"
	"fmt"
	"log/slog"
	"net/url"
	"strings"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

type Shop struct {
	OldShopID uint
	Name      string
	Username  string
	Type      string // lazada, shopee, mengantar, tokopedia, tiktok, custom
	Uri       string
	TeamName  string
}

// shopsQuery is what `migrate shops` tracks, one row per live old shop (marketplaces). m.id is added to the query as
// the identifier: nothing else in it is unique (the old system keeps a username unique per team AND type). A var only
// so a test can point it at scratch tables.
var shopsQuery = san_table_mirroring.TrackedQuery{
	Name: "public.migrate_shops",
	Query: `select
	m.id as old_shop_id,
	m.mp_name as name,
	m.mp_username as username,
	m.mp_type as type,
	m.uri,
	t.name as team_name
from marketplaces m
join teams t on t.id = m.team_id
where
	m.deleted is not true`,
	IdentifierField: []string{"old_shop_id"},
}

// shopMarketplaces is the old type's marketplace in the new system. Mengantar and custom have none of their own.
var shopMarketplaces = map[string]marketplacev1.Marketplace{
	"shopee":    marketplacev1.Marketplace_MARKETPLACE_SHOPEE,
	"tokopedia": marketplacev1.Marketplace_MARKETPLACE_TOKOPEDIA,
	"lazada":    marketplacev1.Marketplace_MARKETPLACE_LAZADA,
	"tiktok":    marketplacev1.Marketplace_MARKETPLACE_TIKTOK,
	"mengantar": marketplacev1.Marketplace_MARKETPLACE_OTHER,
	"custom":    marketplacev1.Marketplace_MARKETPLACE_OTHER,
}

// shopCodeKey is one username in one team.
type shopCodeKey struct {
	teamName string
	username string
}

// sharedUsernames is every username one team holds on more than one marketplace in the old system (it allowed that:
// unique per team AND type). The new shop code is unique per team, so those shops get `<username>-<type>`.
func sharedUsernames(shops []*Shop) map[shopCodeKey]bool {
	types := map[shopCodeKey]map[string]bool{}

	for _, shop := range shops {
		key := shopCodeKey{teamName: shop.TeamName, username: strings.TrimSpace(shop.Username)}
		if types[key] == nil {
			types[key] = map[string]bool{}
		}

		types[key][shop.Type] = true
	}

	shared := map[shopCodeKey]bool{}

	for key, seen := range types {
		if len(seen) > 1 {
			shared[key] = true
		}
	}

	return shared
}

// shopCode is the new shop's code: the old username, `-<type>` behind it when the team holds the username on several
// marketplaces, cut to the 32 characters the new system takes.
func shopCode(shop *Shop, shared map[shopCodeKey]bool) string {
	code := strings.TrimSpace(shop.Username)
	if shared[shopCodeKey{teamName: shop.TeamName, username: code}] {
		code += "-" + shop.Type
	}

	code, _ = cut(code, 32)

	return code
}

// shopLink is the old uri as the new shop's link: an absolute http(s) address with a host, `https://` put in front of
// one written without; anything else is no link ("", false).
func shopLink(uri string) (string, bool) {
	link := strings.TrimSpace(uri)
	if link == "" {
		return "", true
	}

	if !strings.Contains(link, "://") {
		link = "https://" + link
	}

	parsed, err := url.Parse(link)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" || len([]rune(link)) > 500 {
		return "", false
	}

	return link, true
}

// ShopMigrationAction is `data_migrate migrate shops`.
type ShopMigrationAction cli.ActionFunc

func NewShopMigrationAction(
	migrationDB *database.MigrationDatabase,
	shopServiceClient sellingv1connect.ShopServiceClient,
	teamServiceClient teamv1connect.TeamServiceClient,
) ShopMigrationAction {
	db := migrationDB.Old()

	// ctx arrives logged in as root: `migrate`'s Before (RootLogin) did it.
	return func(ctx context.Context, c *cli.Command) error {
		// Every live old shop first, read whole: a username's code depends on the team's other shops.
		all := []*Shop{}

		err := db.WithContext(ctx).Raw(shopsQuery.Query).Scan(&all).Error
		if err != nil {
			return fmt.Errorf("reading the old shops: %w", err)
		}

		shared := sharedUsernames(all)

		// The new teams by name, read once: a shop row names its team by name. A name two new teams share cannot
		// place a shop.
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

		query := shopsQuery

		return san_table_mirroring.TrackWithQuery(ctx, db, &query, func(ctx context.Context, change san_table_mirroring.Change[*Shop]) error {
			// Deleted in the old system: the new shop stays open.
			if change.Change == san_table_mirroring.ChangeTypeDeleted {
				slog.Info("shop removed from the old system, the new shop is kept", "key", change.Key)
				return change.Ack(db)
			}

			// Acked before, so migrated before: the edit is not copied (and its code is not worked out again — a username
			// the team since took on another marketplace would give it a second code).
			if change.Change == san_table_mirroring.ChangeTypeModified {
				slog.Info("shop edited in the old system after its migration, not copied", "key", change.Key)
				return change.Ack(db)
			}

			shop := change.Data

			// Not acked in any of these: fixed in the old system or the new one, the next run takes it.
			team := teams[shop.TeamName]
			if len(team) != 1 {
				slog.Warn("team not in the new system, or its name held by several new teams", "team", shop.TeamName, "matches", len(team), "shop", shop.OldShopID)
				return nil
			}

			marketplace, ok := shopMarketplaces[shop.Type]
			if !ok {
				slog.Warn("shop type with no marketplace in the new system", "type", shop.Type, "shop", shop.OldShopID)
				return nil
			}

			code := shopCode(shop, shared)
			if code == "" {
				slog.Warn("shop has no username for its code", "shop", shop.OldShopID, "name", shop.Name)
				return nil
			}

			name, nameCut := cut(strings.TrimSpace(shop.Name), 128)
			if name == "" {
				name = code
			}

			link, ok := shopLink(shop.Uri)
			if !ok {
				slog.Warn("shop's link is not an http(s) address, left out", "shop", shop.OldShopID, "uri", shop.Uri)
			}

			if nameCut {
				slog.Warn("shop name longer than 128 characters, cut", "shop", shop.OldShopID)
			}

			// Mengantar and custom share Other: the description keeps which it was.
			description := ""
			if marketplace == marketplacev1.Marketplace_MARKETPLACE_OTHER {
				description = shop.Type
			}

			slog.Info("create shop", "shop", shop.OldShopID, "code", code, "marketplace", marketplace, "team", shop.TeamName)

			_, err := shopServiceClient.ShopCreate(ctx, connect.NewRequest(&sellingv1.ShopCreateRequest{
				TeamId:      team[0].GetId(),
				Name:        name,
				ShopCode:    code,
				Marketplace: marketplace,
				Description: description,
				Url:         link,
			}))
			if err != nil {
				refusal, ok := san_refusal.Of[*sellingv1.SellingServiceError](err)

				// Made by an earlier run (its tracking reset), or a shop the new system already had.
				if ok && refusal.GetShopCodeTaken() != nil {
					slog.Info("shop code already taken in the team, counted as migrated", "shop", shop.OldShopID, "code", code)
					return change.Ack(db)
				}

				return fmt.Errorf("shop %d (%s): %w", shop.OldShopID, code, err)
			}

			return change.Ack(db)
		})
	}
}
