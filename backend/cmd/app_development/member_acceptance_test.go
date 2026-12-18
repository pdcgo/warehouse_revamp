package main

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
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1/userv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_caches"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_verification"
	selling_service "github.com/pdcgo/warehouse_revamp/backend/services/selling_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	team_service "github.com/pdcgo/warehouse_revamp/backend/services/team_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
	user_service "github.com/pdcgo/warehouse_revamp/backend/services/user_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/user_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/user_v1"
)

// THE MEMBER PAGE'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/user/member.md, one test per id
// (TestMemberAcceptance_<id>_…), one subtest per role the given names.
//
// Every WHEN and every read-back is called as the app serves it: user_service's, team_service's and selling's
// registers behind the validator and the REAL access interceptor, on one server, wired as wire_gen.go wires them for
// these RPCs — the role resolver reads user_team_roles (a cache in front of it, as Redis is in the app, so a role
// change has to invalidate it to show), user_service reaches team_service over the server with the caller's bearer
// (team types for a grant, team names for the switcher), selling's shop grant checks membership through the same
// resolver (NewRoleReader). So a role's run proves the request_policy lets it in as well as the answer.
//
// A then is read where a person reads it:
//   - *listed in My Team User* — the Users page's list, UserList with the membership slice, as the caller;
//   - *Membership History* — TeamMemberLogList filtered to the person, as the caller;
//   - *in <person>'s team switcher* — TeamAccessList as that person, signed in (TeamContext's load);
//   - *offered when giving access to Shop 1* — the shop's grant picker (UserSelect scoped to the team: UserList with
//     exclude_suspended, its first 20), then the grant itself (ShopUserAdd) going through;
//   - *signs in with the password set* — Login;
//   - *phone saved as* — the number on the person's Users-page row, in its stored international form;
//   - *gets the Admin's menus, Users included* — the role TeamAccessList hands the menu builder (nav.ts draws the
//     menus from it), and the Users page's list answering the person where it refused them before the change;
//   - *found / no one found* — the Add Member popup's search (SearchUser in the team being added to).

// THE SEED (the file's ## seed): Selling 1 (owner, admin, CS; Shop 1), Warehouse 1 (owner, admin, staff), and
// User 1 — an account in no team, username user1. Team codes are suffixed so no other test's rows ever collide.
const (
	maSelling1   uint64 = 9_472_001
	maWarehouse1 uint64 = 9_472_002

	maPassword = "rahasia472" // every seeded account's, so a then can sign one in
)

var (
	maSellingManagers   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}
	maWarehouseManagers = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN}
	maEveryManager      = append(append([]role_basev1.Role{}, maSellingManagers...), maWarehouseManagers...)
)

// maTeamOf is the seed team a role is held in: a selling role in Selling 1, a warehouse role in Warehouse 1.
func maTeamOf(role role_basev1.Role) uint64 {
	switch role {
	case role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS:
		return maSelling1
	default:
		return maWarehouse1
	}
}

// maTeamName is the seed team's name, as the switcher shows it.
func maTeamName(team uint64) string {
	if team == maSelling1 {
		return "Selling 1"
	}

	return "Warehouse 1"
}

// maFloorRole is the role below Admin in the team a role is held in — Customer Service, or Staff.
func maFloorRole(role role_basev1.Role) role_basev1.Role {
	if maTeamOf(role) == maSelling1 {
		return role_basev1.Role_ROLE_SELLING_CS
	}

	return role_basev1.Role_ROLE_WAREHOUSE_STAFF
}

// maAdminRole is the Admin role of the team a role is held in.
func maAdminRole(role role_basev1.Role) role_basev1.Role {
	if maTeamOf(role) == maSelling1 {
		return role_basev1.Role_ROLE_SELLING_ADMIN
	}

	return role_basev1.Role_ROLE_WAREHOUSE_ADMIN
}

// maUser1 is User 1's facts in the given's case. Every field's zero value is the seed's: no email, no phone, active.
type maUser1 struct {
	email     string
	phone     string // stored form, e.g. "+6281377001234"
	suspended bool
}

// maCaller is the given's actor: the seed person holding `role` in its team.
type maCaller struct {
	name   string
	role   role_basev1.Role
	team   uint64
	person uint64
}

// maWorld is one run: the seed in its own database, the app's handler chain on a server, and the seed's ids.
type maWorld struct {
	db     *gorm.DB
	signer *san_auth.Signer

	auth  userv1connect.AuthServiceClient
	users userv1connect.UserServiceClient
	shops sellingv1connect.ShopServiceClient

	members map[role_basev1.Role]uint64 // the seed's members, one person per role
	user1   uint64
	shop1   uint64
}

func maSeed(t *testing.T, user1 maUser1) *maWorld {
	t.Helper()

	db := san_testdb.DB(t)

	signer := san_auth.NewSigner("member-acceptance-test", time.Hour)
	resolver := access_interceptors.NewDBRoleResolver(db, san_caches.NewMemoryCacheManager())
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, resolver))

	mux := http.NewServeMux()
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	// As wire_gen.go wires them, for these RPCs: user_service's team client is team_service on the same server (the
	// app's InternalBaseURL is itself), selling's role reader the access resolver.
	teamClient := teamv1connect.NewTeamServiceClient(server.Client(), server.URL)
	auth := user_v1.NewAuthService(db, signer, resolver, san_verification.NewMockOtpVerification())
	users := user_v1.NewService(db, signer, resolver, teamClient, nil, san_caches.NewMemoryCacheManager(), event_source.EmptySender)
	agents := user_v1.NewAgentService(db, nil, resolver)
	teams := team_v1.NewService(db, nil, nil)
	selling := selling_v1.NewService(db, nil, nil, nil, nil, NewRoleReader(resolver), nil, nil, nil, nil, nil)

	user_service.NewRegister(mux, auth, users, agents, chain)()
	team_service.NewRegister(mux, teams, chain)()
	selling_service.NewRegister(mux, selling, selling_v1.NewAnalytic(db, nil), chain)()

	w := &maWorld{
		db:      db,
		signer:  signer,
		auth:    userv1connect.NewAuthServiceClient(server.Client(), server.URL),
		users:   userv1connect.NewUserServiceClient(server.Client(), server.URL),
		shops:   sellingv1connect.NewShopServiceClient(server.Client(), server.URL),
		members: map[role_basev1.Role]uint64{},
	}

	for _, team := range []team_service_models.Team{
		{ID: maSelling1, Type: "selling", Name: "Selling 1", TeamCode: "SL472M"},
		{ID: maWarehouse1, Type: "warehouse", Name: "Warehouse 1", TeamCode: "WH472M"},
	} {
		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("seed %s: %v", team.Name, err)
		}
	}

	for _, role := range []role_basev1.Role{
		role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS,
		role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF,
	} {
		name := strings.ToLower(strings.ReplaceAll(strings.TrimPrefix(role.String(), "ROLE_"), "_", ""))
		person := w.account(t, user_service_models.User{Username: "ma472" + name, Name: role.String()})
		w.join(t, maTeamOf(role), person, role)
		w.members[role] = person
	}

	w.user1 = w.account(t, user_service_models.User{
		Username:    "user1",
		Name:        "User 1",
		Email:       user1.email,
		PhoneNumber: user1.phone,
		IsSuspended: user1.suspended,
	})

	shop := selling_service_models.Shop{TeamID: maSelling1, Name: "Shop 1", ShopCode: "SHOP1-472", Marketplace: "shopee"}

	err := db.Create(&shop).Error
	if err != nil {
		t.Fatalf("seed Shop 1: %v", err)
	}

	w.shop1 = shop.ID

	return w
}

// account inserts an account whose password is maPassword.
func (w *maWorld) account(t *testing.T, user user_service_models.User) uint64 {
	t.Helper()

	hash, err := bcrypt.GenerateFromPassword([]byte(maPassword), bcrypt.MinCost)
	if err != nil {
		t.Fatalf("hash: %v", err)
	}

	user.Password = string(hash)

	err = w.db.Create(&user).Error
	if err != nil {
		t.Fatalf("seed %s: %v", user.Username, err)
	}

	return user.ID
}

// join gives a person a role in a team, as the given's case has it.
func (w *maWorld) join(t *testing.T, team, person uint64, role role_basev1.Role) {
	t.Helper()

	err := w.db.Create(&user_service_models.UserTeamRole{TeamID: team, UserID: person, Role: int32(role)}).Error
	if err != nil {
		t.Fatalf("seed membership: %v", err)
	}
}

// caller is the seed person holding `role`, as the given's actor.
func (w *maWorld) caller(role role_basev1.Role) maCaller {
	return maCaller{name: role.String(), role: role, team: maTeamOf(role), person: w.members[role]}
}

// maForEach runs one subtest per role, each on its own seed.
func maForEach(t *testing.T, roles []role_basev1.Role, user1 maUser1, run func(t *testing.T, w *maWorld, by maCaller)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			w := maSeed(t, user1)
			run(t, w, w.caller(role))
		})
	}
}

// maAs is a request carrying the person's bearer, as the app's client sends it.
func maAs[T any](t *testing.T, w *maWorld, person uint64, msg *T) *connect.Request[T] {
	t.Helper()

	token, err := w.signer.Sign(&role_basev1.Identity{
		IdentityId:   person,
		Username:     fmt.Sprintf("seed-%d", person),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return maWith(token, msg)
}

// maWith is a request carrying a token a sign-in handed out.
func maWith[T any](token string, msg *T) *connect.Request[T] {
	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	return req
}

func maPage(limit uint32) *commonv1.CommonPagination {
	return &commonv1.CommonPagination{Page: 1, Limit: limit}
}

// ── the WHENs ──────────────────────────────────────────────────────────────────────────────────────────────────

// search is the Add Member popup's search: SearchUser in the team the person is being added to.
func (w *maWorld) search(t *testing.T, by maCaller, q string) (*userv1.SearchUserResponse, error) {
	t.Helper()

	res, err := w.users.SearchUser(context.Background(), maAs(t, w, by.person, &userv1.SearchUserRequest{
		Q:      q,
		Limit:  10,
		TeamId: by.team,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg, nil
}

// pick is the popup's search for the given's `search:`, which must find exactly User 1 — the id the add then sends.
func (w *maWorld) pick(t *testing.T, by maCaller, q string) uint64 {
	t.Helper()

	res, err := w.search(t, by, q)
	if err != nil {
		t.Fatalf("%s's search %q: %v", by.name, q, err)
	}

	if len(res.GetUsers()) != 1 || res.GetUsers()[0].GetId() != w.user1 {
		t.Fatalf("%s's search %q found %v, want User 1 (%d) alone — the given's case", by.name, q, res.GetUsers(), w.user1)
	}

	return res.GetUsers()[0].GetId()
}

// add is TeamUserUpdate's add — the popup's Add Member (and Change Role) — as the caller, in the caller's team.
func (w *maWorld) add(t *testing.T, by maCaller, person uint64, role role_basev1.Role) error {
	t.Helper()

	_, err := w.users.TeamUserUpdate(context.Background(), maAs(t, w, by.person, &userv1.TeamUserUpdateRequest{
		TeamId: by.team,
		Action: &userv1.TeamUserUpdateRequest_Add{Add: &userv1.AddTeamUser{UserId: person, Role: role}},
	}))

	return err
}

// maNewUser is the popup's Create New User form.
type maNewUser struct {
	username, name, phone, email string
	role                         role_basev1.Role
}

// create is CreateUser — the popup's Create New User — as the caller, into the caller's team.
func (w *maWorld) create(t *testing.T, by maCaller, u maNewUser) (*userv1.User, error) {
	t.Helper()

	res, err := w.users.CreateUser(context.Background(), maAs(t, w, by.person, &userv1.CreateUserRequest{
		TeamId:      by.team,
		Username:    u.username,
		Password:    maPassword,
		Name:        u.name,
		Email:       u.email,
		PhoneNumber: u.phone,
		Role:        u.role,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetUser(), nil
}

// ── the reads a then is checked on ─────────────────────────────────────────────────────────────────────────────

// maRow is one person on the Users page.
type maRow struct {
	user *userv1.User
	role role_basev1.Role
}

// listed is the Users page's list (My Team User) of the caller's team, as the caller reads it, by person.
func (w *maWorld) listed(t *testing.T, by maCaller) map[uint64]maRow {
	t.Helper()

	res, err := w.users.UserList(context.Background(), maAs(t, w, by.person, &userv1.UserListRequest{
		TeamId: by.team,
		DataRequest: []userv1.UserListDataType{
			userv1.UserListDataType_USER_LIST_DATA_TYPE_USER,
			userv1.UserListDataType_USER_LIST_DATA_TYPE_MEMBERSHIP,
		},
		Page: maPage(200),
	}))
	if err != nil {
		t.Fatalf("%s's UserList: %v", by.name, err)
	}

	out := map[uint64]maRow{}

	for _, item := range res.Msg.GetItems() {
		for id, user := range item.GetUser().GetMapData() {
			row := out[id]
			row.user = user
			out[id] = row
		}

		for id, membership := range item.GetMembership().GetMapData() {
			row := out[id]
			row.role = membership.GetRole()
			out[id] = row
		}
	}

	return out
}

// offered is Shop 1's grant picker as the caller opens it — UserSelect scoped to the team, exclude_suspended, its
// first 20 — and whether the grant of `person` then goes through (ShopUserAdd). Both must hold for "offered".
func (w *maWorld) offered(t *testing.T, by maCaller, person uint64) (bool, error) {
	t.Helper()

	res, err := w.users.UserList(context.Background(), maAs(t, w, by.person, &userv1.UserListRequest{
		TeamId:      by.team,
		Filter:      &userv1.UserListFilter{ExcludeSuspended: true},
		DataRequest: []userv1.UserListDataType{userv1.UserListDataType_USER_LIST_DATA_TYPE_USER},
		Page:        maPage(20),
	}))
	if err != nil {
		t.Fatalf("%s's grant picker (UserList): %v", by.name, err)
	}

	inPicker := false

	for _, id := range res.Msg.GetIds() {
		if id == person {
			inPicker = true
		}
	}

	_, err = w.shops.ShopUserAdd(context.Background(), maAs(t, w, by.person, &sellingv1.ShopUserAddRequest{
		TeamId: maSelling1,
		ShopId: w.shop1,
		UserId: person,
	}))

	return inPicker, err
}

// history is the team's Membership History of one person, newest first, as the caller reads it.
func (w *maWorld) history(t *testing.T, by maCaller, person uint64) []*userv1.TeamMemberLogEntry {
	t.Helper()

	res, err := w.users.TeamMemberLogList(context.Background(), maAs(t, w, by.person, &userv1.TeamMemberLogListRequest{
		TeamId:      by.team,
		Filter:      &userv1.TeamMemberLogListFilter{UserId: person},
		DataRequest: []userv1.TeamMemberLogDataType{userv1.TeamMemberLogDataType_TEAM_MEMBER_LOG_DATA_TYPE_ENTRY},
		Page:        maPage(50),
	}))
	if err != nil {
		t.Fatalf("%s's TeamMemberLogList: %v", by.name, err)
	}

	entries := map[uint64]*userv1.TeamMemberLogEntry{}

	for _, item := range res.Msg.GetItems() {
		for id, entry := range item.GetEntry().GetMapData() {
			entries[id] = entry
		}
	}

	out := make([]*userv1.TeamMemberLogEntry, 0, len(res.Msg.GetIds()))
	for _, id := range res.Msg.GetIds() {
		out = append(out, entries[id])
	}

	return out
}

// thenHistoryShows — "Membership History shows the add / the change": the newest entry of the person is the caller
// moving them from `before` to `after`.
func (w *maWorld) thenHistoryShows(
	t *testing.T,
	by maCaller,
	person uint64,
	action userv1.TeamMemberLogAction,
	before, after role_basev1.Role,
) {
	t.Helper()

	entries := w.history(t, by, person)
	if len(entries) == 0 {
		t.Errorf("then: Membership History shows %v of %d — it holds nothing for them", action, person)

		return
	}

	e := entries[0]
	if e.GetAction() != action || e.GetActorUserId() != by.person || e.GetUserId() != person ||
		e.GetRoleBefore() != before || e.GetRoleAfter() != after {
		t.Errorf("then: Membership History's newest row = %v by %d of %d, %v → %v; want %v by %s (%d) of %d, %v → %v",
			e.GetAction(), e.GetActorUserId(), e.GetUserId(), e.GetRoleBefore(), e.GetRoleAfter(),
			action, by.name, by.person, person, before, after)
	}
}

// signIn is Login, as the sign-in page sends it — its token, and the signed-in person's id.
func (w *maWorld) signIn(username string) (string, uint64, error) {
	res, err := w.auth.Login(context.Background(), connect.NewRequest(&userv1.LoginRequest{
		Username: username,
		Password: maPassword,
	}))
	if err != nil {
		return "", 0, err
	}

	return res.Msg.GetToken(), res.Msg.GetIdentity().GetIdentityId(), nil
}

// switcher is the team switcher of whoever holds `token` — TeamAccessList, as TeamContext loads it — by team.
func (w *maWorld) switcher(t *testing.T, token string) map[uint64]*userv1.TeamAccessItem {
	t.Helper()

	res, err := w.users.TeamAccessList(context.Background(), maWith(token, &userv1.TeamAccessListRequest{
		DataRequest: []userv1.TeamAccessDataType{userv1.TeamAccessDataType_TEAM_ACCESS_DATA_TYPE_TEAM_ACCESS},
		Page:        maPage(200),
	}))
	if err != nil {
		t.Fatalf("TeamAccessList: %v", err)
	}

	out := map[uint64]*userv1.TeamAccessItem{}

	for _, item := range res.Msg.GetItems() {
		for id, access := range item.GetTeamAccess().GetMapData() {
			out[id] = access
		}
	}

	return out
}

// thenInSwitcher — "<team> in <person>'s team switcher".
func (w *maWorld) thenInSwitcher(t *testing.T, token, who string, team uint64, role role_basev1.Role) {
	t.Helper()

	access, found := w.switcher(t, token)[team]
	if !found {
		t.Errorf("then: %s in %s's team switcher — it is not there", maTeamName(team), who)

		return
	}

	if access.GetTeamName() != maTeamName(team) || access.GetRole() != role {
		t.Errorf("then: %s in %s's team switcher — it reads %q as %v, want %q as %v",
			maTeamName(team), who, access.GetTeamName(), access.GetRole(), maTeamName(team), role)
	}
}

// thenListedAs — "<person> listed in My Team User as <role>".
func (w *maWorld) thenListedAs(t *testing.T, by maCaller, person uint64, name string, role role_basev1.Role) {
	t.Helper()

	row, found := w.listed(t, by)[person]
	if !found || row.user == nil {
		t.Errorf("then: %s listed in My Team User as %v — not listed", name, role)

		return
	}

	if row.user.GetName() != name || row.role != role {
		t.Errorf("then: %s listed in My Team User as %v — listed as %q, %v", name, role, row.user.GetName(), row.role)
	}
}

// thenOffered — "<person> offered when giving access to Shop 1".
func (w *maWorld) thenOffered(t *testing.T, by maCaller, person uint64, name string) {
	t.Helper()

	inPicker, err := w.offered(t, by, person)
	if !inPicker {
		t.Errorf("then: %s offered when giving access to Shop 1 — not in the grant picker", name)
	}

	if err != nil {
		t.Errorf("then: %s offered when giving access to Shop 1 — the grant is refused: %v", name, err)
	}
}

// thenSignsIn — "<person> signs in with the password set".
func (w *maWorld) thenSignsIn(t *testing.T, username string, person uint64) string {
	t.Helper()

	token, id, err := w.signIn(username)
	if err != nil {
		t.Errorf("then: %s signs in with the password set — refused: %v", username, err)

		return ""
	}

	if id != person {
		t.Errorf("then: %s signs in with the password set — signed in as %d, want %d", username, id, person)
	}

	return token
}

// thenPhoneSaved — "phone saved as +62 812 3456 7890": the number on the person's row, in the one form it is stored
// in (a-phone-is-saved-in-international-form) — the then's spaces are how the screen groups the digits.
func (w *maWorld) thenPhoneSaved(t *testing.T, by maCaller, person uint64, shown string) {
	t.Helper()

	want := strings.ReplaceAll(shown, " ", "")

	row := w.listed(t, by)[person]
	if row.user.GetPhoneNumber() != want {
		t.Errorf("then: phone saved as %s — saved as %q, want %q", shown, row.user.GetPhoneNumber(), want)
	}
}

// thenRefused — "refused: <code>".
func thenRefused(t *testing.T, err error, code connect.Code) {
	t.Helper()

	if err == nil {
		t.Errorf("then: refused: %v — it went through", code)

		return
	}

	if connect.CodeOf(err) != code {
		t.Errorf("then: refused: %v — refused as %v: %v", code, connect.CodeOf(err), err)
	}
}

// ── add member ─────────────────────────────────────────────────────────────────────────────────────────────────

// 2 — `selling:owner` `selling:admin` add User 1 (an account, not in the team; search user1) as Customer Service.
func TestMemberAcceptance_2_SellingAddsAPersonAsCustomerService(t *testing.T) {
	maForEach(t, maSellingManagers, maUser1{}, func(t *testing.T, w *maWorld, by maCaller) {
		cs := role_basev1.Role_ROLE_SELLING_CS

		err := w.add(t, by, w.pick(t, by, "user1"), cs)
		if err != nil {
			t.Fatalf("%s's TeamUserUpdate add User 1 as %v: %v", by.name, cs, err)
		}

		w.thenListedAs(t, by, w.user1, "User 1", cs)
		w.thenHistoryShows(t, by, w.user1, userv1.TeamMemberLogAction_TEAM_MEMBER_LOG_ACTION_ADD, role_basev1.Role_ROLE_UNSPECIFIED, cs)

		token, _, err := w.signIn("user1")
		if err != nil {
			t.Fatalf("User 1 signs in: %v", err)
		}

		w.thenInSwitcher(t, token, "User 1", maSelling1, cs)
		w.thenOffered(t, by, w.user1, "User 1")
	})
}

// 3 — `warehouse:owner` `warehouse:admin` add User 1 (an account, not in the team; search user1) as Staff.
func TestMemberAcceptance_3_WarehouseAddsAPersonAsStaff(t *testing.T) {
	maForEach(t, maWarehouseManagers, maUser1{}, func(t *testing.T, w *maWorld, by maCaller) {
		staff := role_basev1.Role_ROLE_WAREHOUSE_STAFF

		err := w.add(t, by, w.pick(t, by, "user1"), staff)
		if err != nil {
			t.Fatalf("%s's TeamUserUpdate add User 1 as %v: %v", by.name, staff, err)
		}

		w.thenListedAs(t, by, w.user1, "User 1", staff)
		w.thenHistoryShows(t, by, w.user1, userv1.TeamMemberLogAction_TEAM_MEMBER_LOG_ACTION_ADD, role_basev1.Role_ROLE_UNSPECIFIED, staff)

		token, _, err := w.signIn("user1")
		if err != nil {
			t.Fatalf("User 1 signs in: %v", err)
		}

		w.thenInSwitcher(t, token, "User 1", maWarehouse1, staff)
	})
}

// maCreateUser2 is the case of 6 and 7: nobody matches search user2, so the popup creates User 2 (phone typed
// 0812 3456 7890) as `role`.
func maCreateUser2(t *testing.T, w *maWorld, by maCaller, role role_basev1.Role) uint64 {
	t.Helper()

	found, err := w.search(t, by, "user2")
	if err != nil || len(found.GetUsers()) != 0 {
		t.Fatalf("%s's search user2 = %v, %v — the given's case is that nobody matches", by.name, found.GetUsers(), err)
	}

	user, err := w.create(t, by, maNewUser{username: "user2", name: "User 2", phone: "0812 3456 7890", role: role})
	if err != nil {
		t.Fatalf("%s's CreateUser User 2 as %v: %v", by.name, role, err)
	}

	return user.GetId()
}

// 6 — `selling:owner` `selling:admin` create User 2 (nobody matches search user2) as Customer Service.
func TestMemberAcceptance_6_SellingCreatesAPersonAsCustomerService(t *testing.T) {
	maForEach(t, maSellingManagers, maUser1{}, func(t *testing.T, w *maWorld, by maCaller) {
		cs := role_basev1.Role_ROLE_SELLING_CS
		user2 := maCreateUser2(t, w, by, cs)

		token := w.thenSignsIn(t, "user2", user2)
		w.thenHistoryShows(t, by, user2, userv1.TeamMemberLogAction_TEAM_MEMBER_LOG_ACTION_ADD, role_basev1.Role_ROLE_UNSPECIFIED, cs)

		if token != "" {
			w.thenInSwitcher(t, token, "User 2", maSelling1, cs)
		}

		w.thenOffered(t, by, user2, "User 2")
		w.thenPhoneSaved(t, by, user2, "+62 812 3456 7890")
	})
}

// 7 — `warehouse:owner` `warehouse:admin` create User 2 (nobody matches search user2) as Staff.
func TestMemberAcceptance_7_WarehouseCreatesAPersonAsStaff(t *testing.T) {
	maForEach(t, maWarehouseManagers, maUser1{}, func(t *testing.T, w *maWorld, by maCaller) {
		staff := role_basev1.Role_ROLE_WAREHOUSE_STAFF
		user2 := maCreateUser2(t, w, by, staff)

		token := w.thenSignsIn(t, "user2", user2)
		w.thenHistoryShows(t, by, user2, userv1.TeamMemberLogAction_TEAM_MEMBER_LOG_ACTION_ADD, role_basev1.Role_ROLE_UNSPECIFIED, staff)

		if token != "" {
			w.thenInSwitcher(t, token, "User 2", maWarehouse1, staff)
		}

		w.thenPhoneSaved(t, by, user2, "+62 812 3456 7890")
	})
}

// maCreateUser3 is the case of 10–13: nobody matches search user3, and the popup's Create New User sends User 3 with
// a phone or an email that is already User 1's.
func maCreateUser3(t *testing.T, w *maWorld, by maCaller, u maNewUser) error {
	t.Helper()

	found, err := w.search(t, by, "user3")
	if err != nil || len(found.GetUsers()) != 0 {
		t.Fatalf("%s's search user3 = %v, %v — the given's case is that nobody matches", by.name, found.GetUsers(), err)
	}

	u.username = "user3"
	u.name = "User 3"
	u.role = maFloorRole(by.role)

	_, err = w.create(t, by, u)

	return err
}

// 10 — `selling:owner` `selling:admin` create User 3 with phone 0812 3456 7890, User 1's (+62 812 3456 7890).
func TestMemberAcceptance_10_SellingCreateRefusedOnAnotherAccountsPhone(t *testing.T) {
	maForEach(t, maSellingManagers, maUser1{phone: "+6281234567890"}, func(t *testing.T, w *maWorld, by maCaller) {
		thenRefused(t, maCreateUser3(t, w, by, maNewUser{phone: "0812 3456 7890"}), connect.CodeAlreadyExists)
	})
}

// 11 — `warehouse:owner` `warehouse:admin` create User 3 with phone 0812 3456 7890, User 1's (+62 812 3456 7890).
func TestMemberAcceptance_11_WarehouseCreateRefusedOnAnotherAccountsPhone(t *testing.T) {
	maForEach(t, maWarehouseManagers, maUser1{phone: "+6281234567890"}, func(t *testing.T, w *maWorld, by maCaller) {
		thenRefused(t, maCreateUser3(t, w, by, maNewUser{phone: "0812 3456 7890"}), connect.CodeAlreadyExists)
	})
}

// 12 — `selling:owner` `selling:admin` create User 3 with email user1@mail.com, User 1's.
func TestMemberAcceptance_12_SellingCreateRefusedOnAnotherAccountsEmail(t *testing.T) {
	maForEach(t, maSellingManagers, maUser1{email: "user1@mail.com"}, func(t *testing.T, w *maWorld, by maCaller) {
		thenRefused(t, maCreateUser3(t, w, by, maNewUser{email: "user1@mail.com"}), connect.CodeAlreadyExists)
	})
}

// 13 — `warehouse:owner` `warehouse:admin` create User 3 with email user1@mail.com, User 1's.
func TestMemberAcceptance_13_WarehouseCreateRefusedOnAnotherAccountsEmail(t *testing.T) {
	maForEach(t, maWarehouseManagers, maUser1{email: "user1@mail.com"}, func(t *testing.T, w *maWorld, by maCaller) {
		thenRefused(t, maCreateUser3(t, w, by, maNewUser{email: "user1@mail.com"}), connect.CodeAlreadyExists)
	})
}

// ── change role ────────────────────────────────────────────────────────────────────────────────────────────────

// maChangeToAdmin is the case of 16 and 17: User 1 is in the caller's team as the floor role, signed in, and the
// Users page is closed to them; the popup's search user1 finds them already in as that role; the owner makes them
// Admin. It returns User 1's sign-in token, taken BEFORE the change, so the then reads a session that saw the old role.
func maChangeToAdmin(t *testing.T, w *maWorld, by maCaller) string {
	t.Helper()

	floor := maFloorRole(by.role)
	w.join(t, by.team, w.user1, floor)

	token, _, err := w.signIn("user1")
	if err != nil {
		t.Fatalf("User 1 signs in: %v", err)
	}

	_, err = w.users.UserList(context.Background(), maWith(token, maUsersPage(by.team)))
	if connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Fatalf("User 1's Users page as %v = %v, want refused — the case's role has no Users menu", floor, err)
	}

	found, err := w.search(t, by, "user1")
	if err != nil || len(found.GetUsers()) != 1 || found.GetRolesInTeam()[w.user1] != floor {
		t.Fatalf("%s's search user1 = %v (roles %v), %v — the given's case is User 1 in the team as %v",
			by.name, found.GetUsers(), found.GetRolesInTeam(), err, floor)
	}

	err = w.add(t, by, w.user1, maAdminRole(by.role))
	if err != nil {
		t.Fatalf("%s's TeamUserUpdate User 1 %v → admin: %v", by.name, floor, err)
	}

	return token
}

// maUsersPage is the Users page's first read of a team.
func maUsersPage(team uint64) *userv1.UserListRequest {
	return &userv1.UserListRequest{
		TeamId:      team,
		DataRequest: []userv1.UserListDataType{userv1.UserListDataType_USER_LIST_DATA_TYPE_USER},
		Page:        maPage(20),
	}
}

// thenAdminsMenus — "User 1 gets the Admin's menus in <team>, Users included": the switcher hands the menu builder
// the Admin role in that team (nav.ts draws every menu from it), and the Users page now answers the session that it
// refused before the change.
func (w *maWorld) thenAdminsMenus(t *testing.T, token string, team uint64, admin role_basev1.Role) {
	t.Helper()

	access := w.switcher(t, token)[team]
	if access.GetRole() != admin {
		t.Errorf("then: User 1 gets the Admin's menus in %s — the switcher says %v, want %v", maTeamName(team), access.GetRole(), admin)
	}

	_, err := w.users.UserList(context.Background(), maWith(token, maUsersPage(team)))
	if err != nil {
		t.Errorf("then: User 1 gets the Admin's menus in %s, Users included — the Users page refuses them: %v", maTeamName(team), err)
	}
}

// 16 — `selling:owner` changes User 1 (in the team as Customer Service, search user1) to Admin.
func TestMemberAcceptance_16_SellingOwnerMakesACustomerServiceAdmin(t *testing.T) {
	maForEach(t, []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER}, maUser1{}, func(t *testing.T, w *maWorld, by maCaller) {
		token := maChangeToAdmin(t, w, by)

		w.thenHistoryShows(t, by, w.user1, userv1.TeamMemberLogAction_TEAM_MEMBER_LOG_ACTION_CHANGE_ROLE,
			role_basev1.Role_ROLE_SELLING_CS, role_basev1.Role_ROLE_SELLING_ADMIN)
		w.thenAdminsMenus(t, token, maSelling1, role_basev1.Role_ROLE_SELLING_ADMIN)
	})
}

// 17 — `warehouse:owner` changes User 1 (in the team as Staff, search user1) to Admin.
func TestMemberAcceptance_17_WarehouseOwnerMakesAStaffAdmin(t *testing.T) {
	maForEach(t, []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER}, maUser1{}, func(t *testing.T, w *maWorld, by maCaller) {
		token := maChangeToAdmin(t, w, by)

		w.thenHistoryShows(t, by, w.user1, userv1.TeamMemberLogAction_TEAM_MEMBER_LOG_ACTION_CHANGE_ROLE,
			role_basev1.Role_ROLE_WAREHOUSE_STAFF, role_basev1.Role_ROLE_WAREHOUSE_ADMIN)
		w.thenAdminsMenus(t, token, maWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN)
	})
}

// ── find a person ──────────────────────────────────────────────────────────────────────────────────────────────

// maFindCase is User 1 in the find-a-person givens: email user1@mail.com, phone +62 813 7700 1234, not in the team.
var maFindCase = maUser1{email: "user1@mail.com", phone: "+6281377001234"}

// thenFound — "User 1 found".
func (w *maWorld) thenFound(t *testing.T, by maCaller, q string) *userv1.PublicUser {
	t.Helper()

	res, err := w.search(t, by, q)
	if err != nil {
		t.Errorf("then: User 1 found — %s's search %q is refused: %v", by.name, q, err)

		return nil
	}

	for _, user := range res.GetUsers() {
		if user.GetId() == w.user1 {
			return user
		}
	}

	t.Errorf("then: User 1 found — %s's search %q found %v", by.name, q, res.GetUsers())

	return nil
}

// thenNoOneFound — "no one found".
func (w *maWorld) thenNoOneFound(t *testing.T, by maCaller, q string) {
	t.Helper()

	res, err := w.search(t, by, q)
	if err != nil {
		t.Errorf("then: no one found — %s's search %q is refused: %v", by.name, q, err)

		return
	}

	if len(res.GetUsers()) != 0 {
		t.Errorf("then: no one found — %s's search %q found %v", by.name, q, res.GetUsers())
	}
}

// 21 — the four managers search `user1`.
func TestMemberAcceptance_21_SearchByUsernameShowsNameUsernameAndPhoneEnding(t *testing.T) {
	maForEach(t, maEveryManager, maFindCase, func(t *testing.T, w *maWorld, by maCaller) {
		user := w.thenFound(t, by, "user1")
		if user == nil {
			return
		}

		if user.GetName() != "User 1" || user.GetUsername() != "user1" || user.GetPhoneLast4() != "1234" {
			t.Errorf("then: User 1 found, showing name, username and phone ending 1234 — shows %q, %q, ending %q",
				user.GetName(), user.GetUsername(), user.GetPhoneLast4())
		}
	})
}

// 23 — the four managers search `user` (part of a username).
func TestMemberAcceptance_23_SearchByPartOfAUsernameFindsNoOne(t *testing.T) {
	maForEach(t, maEveryManager, maFindCase, func(t *testing.T, w *maWorld, by maCaller) {
		w.thenNoOneFound(t, by, "user")
	})
}

// 25 — the four managers search `0813 7700 1234` (User 1's phone, written the local way).
func TestMemberAcceptance_25_SearchByPhoneFindsThePerson(t *testing.T) {
	maForEach(t, maEveryManager, maFindCase, func(t *testing.T, w *maWorld, by maCaller) {
		w.thenFound(t, by, "0813 7700 1234")
	})
}

// 26 — the four managers search `USER1@MAIL.COM` (User 1's email, in capitals).
func TestMemberAcceptance_26_SearchByEmailInCapitalsFindsThePerson(t *testing.T) {
	maForEach(t, maEveryManager, maFindCase, func(t *testing.T, w *maWorld, by maCaller) {
		w.thenFound(t, by, "USER1@MAIL.COM")
	})
}

// 27 — the four managers search `user1`, User 1 suspended.
func TestMemberAcceptance_27_SearchNeverFindsASuspendedPerson(t *testing.T) {
	suspended := maFindCase
	suspended.suspended = true

	maForEach(t, maEveryManager, suspended, func(t *testing.T, w *maWorld, by maCaller) {
		w.thenNoOneFound(t, by, "user1")
	})
}

// 28 (`root:administrator` searches `user`) is proven by user_v1's TestSearchUser_RootMatchesAnyPart, its then marked
// by #471 — no test here.

// ── who gives which role ───────────────────────────────────────────────────────────────────────────────────────

// 33 — the four managers add User 1 (an account, not in the team) as their own role.
func TestMemberAcceptance_33_NobodyGivesTheirOwnRole(t *testing.T) {
	maForEach(t, maEveryManager, maUser1{}, func(t *testing.T, w *maWorld, by maCaller) {
		thenRefused(t, w.add(t, by, w.user1, by.role), connect.CodePermissionDenied)
	})
}

// 34 — `selling:admin` `warehouse:admin` change User 1 (in the team as Admin) to Customer Service or Staff.
func TestMemberAcceptance_34_AnAdminNeverChangesAnotherAdmin(t *testing.T) {
	admins := []role_basev1.Role{role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_ADMIN}

	maForEach(t, admins, maUser1{}, func(t *testing.T, w *maWorld, by maCaller) {
		w.join(t, by.team, w.user1, by.role)

		thenRefused(t, w.add(t, by, w.user1, maFloorRole(by.role)), connect.CodePermissionDenied)
	})
}

// 35 — the four managers add User 1 (an account, not in the team, suspended) as Customer Service or Staff.
func TestMemberAcceptance_35_ASuspendedPersonIsNeverAdded(t *testing.T) {
	maForEach(t, maEveryManager, maUser1{suspended: true}, func(t *testing.T, w *maWorld, by maCaller) {
		thenRefused(t, w.add(t, by, w.user1, maFloorRole(by.role)), connect.CodeFailedPrecondition)
	})
}
