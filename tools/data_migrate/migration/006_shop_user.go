package migration

import (
	"context"
	"fmt"
	"log/slog"

	"connectrpc.com/connect"
	"github.com/urfave/cli/v3"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
)

type UserShop struct {
	Username     string
	OldShopID    uint
	ShopUsername string
	ShopType     string
	TeamName     string
}

// userShopsQuery is what `migrate shop-users` tracks, one row per person's access to a live old shop
// (user_marketplaces). m.id and m.mp_type are added to the query: the type to work the shop's new code out as
// `migrate shops` did, the id because a team may hold one shop username on several marketplaces. A var only so a test
// can point it at scratch tables.
var userShopsQuery = san_table_mirroring.TrackedQuery{
	Name: "public.migrate_shop_users",
	Query: `select
	u.username,
	m.id as old_shop_id,
	m.mp_username as shop_username,
	m.mp_type as shop_type,
	t.name as team_name
from user_marketplaces um
join users u on u.id = um.user_id
join marketplaces m on m.id = um.marketplace_id
join teams t on t.id = m.team_id
where
	m.deleted is not true`,
	IdentifierField: []string{"username", "old_shop_id"},
}

// ShopUserMigrationAction is `data_migrate migrate shop-users`.
type ShopUserMigrationAction cli.ActionFunc

func NewShopUserMigrationAction(
	migrationDB *database.MigrationDatabase,
	shopServiceClient sellingv1connect.ShopServiceClient,
	teamServiceClient teamv1connect.TeamServiceClient,
	userServiceClient userv1connect.UserServiceClient,
) ShopUserMigrationAction {
	db := migrationDB.Old()

	// ctx arrives logged in as root: `migrate`'s Before (RootLogin) did it.
	return func(ctx context.Context, c *cli.Command) error {
		// The old shops whole, to work a shop's code out as `migrate shops` did.
		all := []*Shop{}

		err := db.WithContext(ctx).Raw(shopsQuery.Query).Scan(&all).Error
		if err != nil {
			return fmt.Errorf("reading the old shops: %w", err)
		}

		shared := sharedUsernames(all)

		// The usernames `migrate users` set aside: none of them is a new account to grant.
		setAside, err := readSetAside(ctx, db)
		if err != nil {
			return err
		}

		// The new teams by name, read once.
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

		// Each new team's open shops by code, read the first time a row names the team.
		shopsByTeam := map[uint64]map[string]uint64{}

		query := userShopsQuery

		return san_table_mirroring.TrackWithQuery(ctx, db, &query, func(ctx context.Context, change san_table_mirroring.Change[*UserShop]) error {
			// Taken away in the old system (or the shop deleted there): the new grant stays.
			if change.Change == san_table_mirroring.ChangeTypeDeleted {
				slog.Info("shop access removed in the old system, the new grant is kept", "key", change.Key)
				return change.Ack(db)
			}

			row := change.Data

			// Not acked in any of these: the next run tries again.
			team := teams[row.TeamName]
			if len(team) != 1 {
				slog.Warn("team not in the new system, or its name held by several new teams", "team", row.TeamName, "matches", len(team), "shop", row.OldShopID)
				return nil
			}

			teamID := team[0].GetId()

			shops, ok := shopsByTeam[teamID]
			if !ok {
				shops = map[string]uint64{}

				for page := uint32(1); ; page++ {
					res, err := shopServiceClient.ShopList(ctx, connect.NewRequest(&sellingv1.ShopListRequest{
						TeamId:      teamID,
						Filter:      &sellingv1.ShopListFilter{Status: sellingv1.ShopListStatus_SHOP_LIST_STATUS_OPEN},
						DataRequest: []sellingv1.ShopListDataType{sellingv1.ShopListDataType_SHOP_LIST_DATA_TYPE_SHOP},
						Page:        &commonv1.CommonPagination{Page: page, Limit: 200},
					}))
					if err != nil {
						return fmt.Errorf("reading team %s's shops: %w", row.TeamName, err)
					}

					for _, item := range res.Msg.GetItems() {
						for _, shop := range item.GetShop().GetMapData() {
							shops[shop.GetShopCode()] = shop.GetId()
						}
					}

					if page >= res.Msg.GetPageInfo().GetTotalPage() {
						break
					}
				}

				shopsByTeam[teamID] = shops
			}

			code := shopCode(&Shop{Username: row.ShopUsername, Type: row.ShopType, TeamName: row.TeamName}, shared)

			shopID := shops[code]
			if shopID == 0 {
				slog.Warn("shop not in the new system yet: run `migrate shops` first", "shop", row.OldShopID, "code", code, "team", row.TeamName)
				return nil
			}

			if why, ok := setAside[row.Username]; ok {
				slog.Warn("username set aside, its shop access is not given", "username", row.Username, "shop", code, "why", why)
				return nil
			}

			username := newUsername(row.Username)

			found, err := userServiceClient.SearchUser(ctx, connect.NewRequest(&userv1.SearchUserRequest{
				Q:      username,
				Limit:  20,
				TeamId: teamID,
			}))
			if err != nil {
				return fmt.Errorf("finding %s: %w", username, err)
			}

			var userID uint64

			for _, user := range found.Msg.GetUsers() {
				if user.GetUsername() == username {
					userID = user.GetId()
				}
			}

			if userID == 0 {
				slog.Warn("user not in the new system yet: run `migrate users` first", "username", username, "shop", code)
				return nil
			}

			// A grant goes only to a member of the shop's team: `migrate team-roles` makes them one.
			if _, member := found.Msg.GetRolesInTeam()[userID]; !member {
				slog.Warn("user not a member of the shop's team yet: run `migrate team-roles` first", "username", username, "team", row.TeamName, "shop", code)
				return nil
			}

			slog.Info("grant shop access", "username", username, "shop", code, "team", row.TeamName)

			// Idempotent: a grant already there is a no-op. The first grant on a shop becomes its primary CS.
			_, err = shopServiceClient.ShopUserAdd(ctx, connect.NewRequest(&sellingv1.ShopUserAddRequest{
				TeamId: teamID,
				ShopId: shopID,
				UserId: userID,
			}))
			if err != nil {
				refusal, ok := san_refusal.Of[*sellingv1.SellingServiceError](err)
				if ok && (refusal.GetGrantNotMember() != nil || refusal.GetGrantSuspended() != nil) {
					slog.Warn("user cannot be granted the shop", "username", username, "shop", code, "err", err)
					return nil
				}

				return fmt.Errorf("granting %s shop %s: %w", username, code, err)
			}

			return change.Ack(db)
		})
	}
}
