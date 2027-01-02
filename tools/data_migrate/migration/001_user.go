package migration

import (
	"context"
	"fmt"
	"log/slog"
	"regexp"
	"slices"
	"strings"

	"connectrpc.com/connect"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/user_v1"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/urfave/cli/v3"
	"gorm.io/gorm"
)

// User is a row of the old system's public.users.
type User struct {
	ID          uint `gorm:"primarykey"`
	Name        string
	Username    string
	Password    string
	Email       string
	PhoneNumber string
}

// Compile the regex once at the package level for better performance
var nonAlphanumericRegex = regexp.MustCompile(`[^a-z0-9_]+`)

// newUsername is an old username as the new system holds it: lowercased, and every character a new username
// may not hold dropped. Shared by the users and the team roles migrations, so both find the same person.
func newUsername(old string) string {
	// Replace disallowed characters with an empty string (or another character like "_")
	return nonAlphanumericRegex.ReplaceAllString(strings.ToLower(old), "")
}

// usersTable is the old system's users table. A var only so a test can point it at a scratch copy.
var usersTable = "public.users"

// setAsideUsernames is the pre-pass, run before anything is created: every old username whose new username
// cannot be given to that one person alone, with why. Two or more old accounts whose new usernames are the same
// are ALL set aside — creating one would let `team-roles` give the others' roles to that account — and so is a
// new username outside the new rule's 3 to 100 characters. They are never created; renamed in the old system,
// the next run takes them.
func setAsideUsernames(olds []string) map[string]string {
	byNew := map[string][]string{}

	for _, old := range olds {
		username := newUsername(old)
		byNew[username] = append(byNew[username], old)
	}

	setAside := map[string]string{}

	for username, group := range byNew {
		switch {
		case len(group) > 1:
			slices.Sort(group)

			for _, old := range group {
				setAside[old] = fmt.Sprintf("%q is the new username of %s", username, strings.Join(group, ", "))
			}
		case len(username) < 3 || len(username) > 100:
			setAside[group[0]] = fmt.Sprintf("its new username %q is not 3 to 100 characters", username)
		}
	}

	return setAside
}

// readSetAside reads every old username and returns those setAsideUsernames sets aside.
func readSetAside(ctx context.Context, db *gorm.DB) (map[string]string, error) {
	var olds []string

	err := db.WithContext(ctx).Table(usersTable).Pluck("username", &olds).Error
	if err != nil {
		return nil, fmt.Errorf("reading the old usernames: %w", err)
	}

	return setAsideUsernames(olds), nil
}

// usersQuery is what `migrate users` tracks: only the columns it copies, so a change elsewhere in the old row — a
// login stamping last_created — is not a change here. Named apart from the table, which an earlier run may have
// tracked whole. A var only so a test can point it at a scratch copy.
var usersQuery = san_table_mirroring.TrackedQuery{
	Name:            "public.migrate_users",
	Query:           `select id, username, name, email, phone_number from users`,
	IdentifierField: []string{"id"},
}

// sameAccount reports whether the new system's account named username is this old user — same name — so a create
// refused as taken is an account an earlier run made, not someone else's.
func sameAccount(ctx context.Context, userServiceClient userv1connect.UserServiceClient, username, name string) (bool, error) {
	found, err := userServiceClient.SearchUser(ctx, connect.NewRequest(&userv1.SearchUserRequest{Q: username, Limit: 20}))
	if err != nil {
		return false, fmt.Errorf("finding %s: %w", username, err)
	}

	for _, user := range found.Msg.GetUsers() {
		if user.GetUsername() == username {
			return strings.TrimSpace(user.GetName()) == strings.TrimSpace(name), nil
		}
	}

	return false, nil
}

// DefaultPassword is the password every migrated user starts with (seed_config.default_password).
type DefaultPassword string

// UserMigrationAction is `data_migrate migrate users`.
type UserMigrationAction cli.ActionFunc

func NewUserMigrationAction(
	migrationDB *database.MigrationDatabase,
	userServiceClient userv1connect.UserServiceClient,
	defaultPassword DefaultPassword,
) UserMigrationAction {
	db := migrationDB.Old()

	// ctx arrives logged in as root: `migrate`'s Before (RootLogin) did it.
	return func(ctx context.Context, c *cli.Command) error {
		// Every new username first, before anything is created.
		setAside, err := readSetAside(ctx, db)
		if err != nil {
			return err
		}

		query := usersQuery

		err = san_table_mirroring.TrackWithQuery(ctx, db, &query, func(ctx context.Context, change san_table_mirroring.Change[*User]) error {
			var err error

			// A user the old system deleted: there is nothing left to read, and the new account stays.
			if change.Change == san_table_mirroring.ChangeTypeDeleted {
				slog.Info("user removed from the old system, the new account is kept", "key", change.Key)
				return change.Ack(db)
			}

			pwd, err := user_v1.HashPassword(string(defaultPassword))
			if err != nil {
				return err
			}

			if change.Data.Username == "adminsuper" {
				slog.Info("skipping adminsuper")
				return nil
			}

			// Not acked: renamed in the old system, the next run creates it.
			if why, ok := setAside[change.Data.Username]; ok {
				slog.Warn("username set aside, not created", "username", change.Data.Username, "why", why)
				return nil
			}

			slog.Info("create user", "username", newUsername(change.Data.Username), "old_username", change.Data.Username)
			_, err = userServiceClient.CreateUser(ctx, &connect.Request[userv1.CreateUserRequest]{
				Msg: &userv1.CreateUserRequest{
					Username:    newUsername(change.Data.Username),
					Password:    pwd,
					Name:        change.Data.Name,
					Email:       change.Data.Email,
					PhoneNumber: change.Data.PhoneNumber,
				},
			})

			if err != nil {
				refusal, ok := san_refusal.Of[*userv1.UserServiceError](err)
				if !ok {
					return err
				}

				if refusal.GetEmailTaken() != nil {
					slog.Info("account already exists", "email", change.Data.Email)
					return change.Ack(db)
				}

				if refusal.GetPhoneTaken() != nil {
					slog.Info("phone already exists", "email", change.Data.PhoneNumber)
					return change.Ack(db)
				}

				if refusal.GetAccountTaken() != nil {
					username := newUsername(change.Data.Username)

					// Edited in the old system after it was migrated: the account is there, and the edit is not copied.
					if change.Change == san_table_mirroring.ChangeTypeModified {
						slog.Info("already migrated, the edit is not copied", "username", username)
						return change.Ack(db)
					}

					// New to this tracking but already an account: an earlier run made it when it is the same person.
					same, err := sameAccount(ctx, userServiceClient, username, change.Data.Name)
					if err != nil {
						return err
					}

					if same {
						slog.Info("already migrated", "username", username)
						return change.Ack(db)
					}

					// Not acked: another person holds this username in the new system.
					slog.Warn("username held by another account in the new system, not created", "username", username, "name", change.Data.Name)
					return nil
				}

				return err
			}

			return change.Ack(db)
		})
		return err
	}
}
