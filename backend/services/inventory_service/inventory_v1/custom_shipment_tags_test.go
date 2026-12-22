package inventory_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/descriptorpb"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// CUSTOM SHIPMENT TAGS (backlog #192 — custom-shipments-have-their-own-tag-list and its ⚠ rows): the custom shipments'
// OWN list, apart from the restocks', orders' and products'; one list for every team, a name unique within it; a custom
// tag made and put on by either side of the parcel (its owning selling team, the warehouse it ships from or, inbound,
// comes to), every role but a monitor, in every status; system tags, rename and delete for Root / the Administrator
// only; another team's parcel is NotFound; the custom-shipment list filters by tag, ANY of the picked, in one scope.
//
// On rsStocked: Melati (team 2) and Sinar (team 3) ship from Gudang 5 (wtA); Gudang 6 (wtB) ships none of the parcels
// made through the RPCs.

const ctRoot uint64 = 901 // Root / the Administrator

var (
	ctSystem = inventoryv1.CustomShipmentTagType_CUSTOM_SHIPMENT_TAG_TYPE_SYSTEM
	ctCustom = inventoryv1.CustomShipmentTagType_CUSTOM_SHIPMENT_TAG_TYPE_CUSTOM
)

func ctCreate(svc *inventory_v1.Service, user, team uint64, name string) (*inventoryv1.CustomShipmentTagCreateResponse, error) {
	res, err := svc.CustomShipmentTagCreate(ctxUser(user), connect.NewRequest(&inventoryv1.CustomShipmentTagCreateRequest{
		TeamId: team, Name: name,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg, nil
}

func ctSystemCreate(svc *inventory_v1.Service, name string) (*inventoryv1.CustomShipmentTagSystemCreateResponse, error) {
	res, err := svc.CustomShipmentTagSystemCreate(ctxUser(ctRoot), connect.NewRequest(&inventoryv1.CustomShipmentTagSystemCreateRequest{
		Name: name,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg, nil
}

func ctAdd(svc *inventory_v1.Service, user, team, parcel, tag uint64) ([]*inventoryv1.CustomShipmentTag, error) {
	res, err := svc.CustomShipmentTagAdd(ctxUser(user), connect.NewRequest(&inventoryv1.CustomShipmentTagAddRequest{
		TeamId: team, CustomShipmentId: parcel, TagId: tag,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetTags(), nil
}

func ctRemove(svc *inventory_v1.Service, user, team, parcel, tag uint64) ([]*inventoryv1.CustomShipmentTag, error) {
	res, err := svc.CustomShipmentTagRemove(ctxUser(user), connect.NewRequest(&inventoryv1.CustomShipmentTagRemoveRequest{
		TeamId: team, CustomShipmentId: parcel, TagId: tag,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetTags(), nil
}

func ctSystemSet(svc *inventory_v1.Service, team, parcel, tag uint64, on bool) ([]*inventoryv1.CustomShipmentTag, error) {
	if on {
		res, err := svc.CustomShipmentSystemTagAdd(ctxUser(ctRoot), connect.NewRequest(&inventoryv1.CustomShipmentSystemTagAddRequest{
			TeamId: team, CustomShipmentId: parcel, TagId: tag,
		}))
		if err != nil {
			return nil, err
		}

		return res.Msg.GetTags(), nil
	}

	res, err := svc.CustomShipmentSystemTagRemove(ctxUser(ctRoot), connect.NewRequest(&inventoryv1.CustomShipmentSystemTagRemoveRequest{
		TeamId: team, CustomShipmentId: parcel, TagId: tag,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetTags(), nil
}

// ctSample is csSample paid from an account rsStocked's service knows (the inbound parcel needs that service).
func ctSample(key string, lines ...*inventoryv1.CustomShipmentLine) *inventoryv1.CustomShipmentCreateRequest {
	req := csSample(key, lines...)
	req.FinanceAccountId = accountOperational

	return req
}

// ctSeed writes a custom-shipment tag of `kind` ("system" / "custom") straight into the table and returns its id.
func ctSeed(t *testing.T, db *gorm.DB, name, kind string) uint64 {
	t.Helper()

	tag := models.CustomShipmentTag{Name: name, Type: kind}

	err := db.Create(&tag).Error
	if err != nil {
		t.Fatalf("seed custom shipment tag %q: %v", name, err)
	}

	return tag.ID
}

// ctOn puts a tag on a parcel straight in the table.
func ctOn(t *testing.T, db *gorm.DB, parcel, tag uint64) {
	t.Helper()

	err := db.Create(&models.CustomShipmentTagLink{CustomShipmentID: parcel, TagID: tag}).Error
	if err != nil {
		t.Fatalf("tag %d on parcel %d: %v", tag, parcel, err)
	}
}

// ctNamesCalled counts the custom-shipment tags named `name`, any case — more than one is a twin.
func ctNamesCalled(t *testing.T, db *gorm.DB, name string) int64 {
	t.Helper()

	var n int64

	err := db.
		Model(&models.CustomShipmentTag{}).
		Where("lower(name) = lower(?)", name).
		Count(&n).
		Error
	if err != nil {
		t.Fatal(err)
	}

	return n
}

// ctLinks is how many tags the parcel carries, read from the table.
func ctLinks(t *testing.T, db *gorm.DB, parcel uint64) int64 {
	t.Helper()

	var n int64

	err := db.
		Model(&models.CustomShipmentTagLink{}).
		Where("custom_shipment_id = ?", parcel).
		Count(&n).
		Error
	if err != nil {
		t.Fatal(err)
	}

	return n
}

func ctNames(tags []*inventoryv1.CustomShipmentTag) []string {
	out := make([]string, 0, len(tags))
	for _, tag := range tags {
		out = append(out, tag.GetName())
	}

	return out
}

// ctSetStatus puts a parcel straight into `status` — tagging reads no status, so every one is reached directly.
func ctSetStatus(t *testing.T, db *gorm.DB, parcel uint64, status models.CustomShipmentStatus) {
	t.Helper()

	err := db.Exec(`UPDATE custom_shipments SET status = ? WHERE id = ?`, status, parcel).Error
	if err != nil {
		t.Fatalf("parcel %d to %s: %v", parcel, status, err)
	}
}

// ctDetailTags is the parcel's tags as `team` reads them on its parcel page.
func (f *csFixture) ctDetailTags(t *testing.T, team, parcel uint64) []string {
	t.Helper()

	cs, err := f.detail(team, parcel)
	if err != nil {
		t.Fatalf("detail(team %d, parcel %d): %v", team, parcel, err)
	}

	return ctNames(cs.GetTags())
}

// ctRowTags is the parcel's tags on `team`'s list row (direction asked so a warehouse reads its incoming parcels too).
func (f *csFixture) ctRowTags(t *testing.T, team, parcel uint64, direction inventoryv1.CustomShipmentDirection) []string {
	t.Helper()

	for _, row := range f.listAs(t, team, &inventoryv1.CustomShipmentListFilter{Direction: direction}, 1, 200).GetCustomShipments() {
		if row.GetId() == parcel {
			return ctNames(row.GetTags())
		}
	}

	t.Fatalf("team %d's list holds no parcel %d", team, parcel)

	return nil
}

// ── Making a tag ─────────────────────────────────────────────────────────────────────────────────────────────────

// A NEW NAME IS A NEW CUSTOM TAG, kept trimmed with its spaces folded and its case as typed, with who made it. The same
// name again — another case, other spaces, from the WAREHOUSE or another selling team (one list for every team) —
// answers that tag: created false, the same id, no twin.
func TestCustomShipmentTagCreate_OneNameIsOneTag(t *testing.T) {
	f := rsStocked(t)

	made, err := ctCreate(f.svc, wtSeller, otMelati, "  Kirim   Ulang ")
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	if !made.GetCreated() || made.GetTag().GetName() != "Kirim Ulang" || made.GetTag().GetType() != ctCustom || made.GetTag().GetId() == 0 {
		t.Fatalf("made = %v, want a new custom tag named \"Kirim Ulang\"", made)
	}

	var row models.CustomShipmentTag

	err = f.db.First(&row, made.GetTag().GetId()).Error
	if err != nil {
		t.Fatal(err)
	}

	if row.CreatedByUserID != wtSeller || row.CreatedByIsOverride || row.AppTask != "" {
		t.Fatalf("the tag reads made by %d (override %v, app task %q), want %d", row.CreatedByUserID, row.CreatedByIsOverride, row.AppTask, wtSeller)
	}

	for _, again := range []struct {
		user, team uint64
		name       string
	}{
		{wtSeller, otMelati, "kirim ulang"},
		{wtSeller, otMelati, "KIRIM\tULANG"},
		{wtStaffA, wtA, " kIrIm  ulang"},
		{wtSeller, otSinar, "Kirim Ulang"},
	} {
		got, err := ctCreate(f.svc, again.user, again.team, again.name)
		if err != nil {
			t.Fatalf("create %q: %v", again.name, err)
		}

		if got.GetCreated() || got.GetTag().GetId() != made.GetTag().GetId() || got.GetTag().GetName() != "Kirim Ulang" {
			t.Fatalf("create %q by team %d = %v, want the existing tag %d, not created", again.name, again.team, got, made.GetTag().GetId())
		}
	}

	if n := ctNamesCalled(t, f.db, "Kirim Ulang"); n != 1 {
		t.Fatalf("%d custom shipment tags named \"Kirim Ulang\", want 1 — a twin was made", n)
	}
}

// THE CUSTOM SHIPMENTS' LIST IS ITS OWN (custom-shipments-have-their-own-tag-list): a name the RESTOCKS' list carries —
// the app's *Barang kurang*, seeded by 00055 — is free here: making it makes a new CUSTOM custom-shipment tag, and the
// custom shipments' list never shows a restock tag.
func TestCustomShipmentTagCreate_ARestockTagsNameIsFree(t *testing.T) {
	f := rsStocked(t)

	var restockTags int64

	err := f.db.Raw(`SELECT count(*) FROM tags WHERE lower(name) IN ('barang kurang', 'barang rusak')`).Scan(&restockTags).Error
	if err != nil || restockTags != 2 {
		t.Fatalf("the restocks' list carries %d of its problem tags (%v), want 2 — the fixture moved", restockTags, err)
	}

	made, err := ctCreate(f.svc, wtSeller, otMelati, "Barang kurang")
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	if !made.GetCreated() || made.GetTag().GetType() != ctCustom {
		t.Fatalf("create \"Barang kurang\" = %v, want a NEW custom tag — the restocks' list is another list", made)
	}

	list, err := f.svc.CustomShipmentTagList(ctxUser(wtSeller), connect.NewRequest(&inventoryv1.CustomShipmentTagListRequest{
		TeamId: otMelati, Page: &commonv1.CommonPagination{Page: 1, Limit: 200},
	}))
	if err != nil {
		t.Fatal(err)
	}

	if names := ctNames(list.Msg.GetTags()); slices.Contains(names, "Barang rusak") || !slices.Equal(names, []string{"Barang kurang"}) {
		t.Fatalf("the custom shipments' list = %v — want its own \"Barang kurang\" alone, never the restocks' tags", names)
	}
}

// A NAME OF ONLY SPACES is no name: InvalidArgument, nothing written.
func TestCustomShipmentTagCreate_SpacesAreNoName(t *testing.T) {
	f := rsStocked(t)

	for _, name := range []string{"   ", "\t \n"} {
		_, err := ctCreate(f.svc, wtSeller, otMelati, name)
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Fatalf("create %q: err = %v, want InvalidArgument", name, err)
		}
		wantCase(t, err, "custom_shipment_tag_name_empty")

		_, err = ctSystemCreate(f.svc, name)
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Fatalf("system create %q: err = %v, want InvalidArgument", name, err)
		}
		wantCase(t, err, "custom_shipment_tag_name_empty")
	}

	var n int64

	f.db.Model(&models.CustomShipmentTag{}).Count(&n)

	if n != 0 {
		t.Fatalf("%d tags written for no name", n)
	}
}

// AN ADMIN'S SYSTEM TAG: a new name makes a SYSTEM tag; a taken name — custom or system, any case — answers that tag,
// its type unchanged. A team's custom create of a system tag's name answers the system tag, never a custom twin.
func TestCustomShipmentTagSystemCreate_MakesASystemTagOrAnswersTheTakenName(t *testing.T) {
	f := rsStocked(t)

	made, err := ctSystemCreate(f.svc, " Audit  Admin ")
	if err != nil {
		t.Fatalf("system create: %v", err)
	}

	if !made.GetCreated() || made.GetTag().GetName() != "Audit Admin" || made.GetTag().GetType() != ctSystem {
		t.Fatalf("made = %v, want a new system tag \"Audit Admin\"", made)
	}

	vip := ctSeed(t, f.db, "VIP", "custom")

	got, err := ctSystemCreate(f.svc, "vip")
	if err != nil || got.GetCreated() || got.GetTag().GetId() != vip || got.GetTag().GetType() != ctCustom {
		t.Fatalf("system create \"vip\" = %v, %v — want the custom tag %d unchanged", got, err, vip)
	}

	team, err := ctCreate(f.svc, wtStaffA, wtA, "AUDIT ADMIN")
	if err != nil || team.GetCreated() || team.GetTag().GetId() != made.GetTag().GetId() || team.GetTag().GetType() != ctSystem {
		t.Fatalf("a team's create of the system tag's name = %v, %v — want the system tag %d", team, err, made.GetTag().GetId())
	}
}

// ROOT FROM OUTSIDE THE TEAM is stamped as the override on the tag it makes and on the link it puts on
// (an-override-is-stamped-in-every-service); Root as a member is not.
func TestCustomShipmentTags_AnOverrideIsStamped(t *testing.T) {
	f := rsStocked(t)

	for i, c := range []struct {
		role     role_basev1.Role
		name     string
		override bool
	}{
		{role_basev1.Role_ROLE_UNSPECIFIED, "Dari Luar", true},
		{role_basev1.Role_ROLE_ROOT, "Sebagai Anggota", false},
	} {
		ctx := ctxAs(ctRoot, otMelati, c.role)

		res, err := f.svc.CustomShipmentTagCreate(ctx, connect.NewRequest(&inventoryv1.CustomShipmentTagCreateRequest{
			TeamId: otMelati, Name: c.name,
		}))
		if err != nil {
			t.Fatalf("create as %v: %v", c.role, err)
		}

		var row models.CustomShipmentTag

		err = f.db.First(&row, res.Msg.GetTag().GetId()).Error
		if err != nil {
			t.Fatal(err)
		}

		if row.CreatedByUserID != ctRoot || row.CreatedByIsOverride != c.override {
			t.Fatalf("case %d: made by %d (override %v), want %d (%v)", i, row.CreatedByUserID, row.CreatedByIsOverride, ctRoot, c.override)
		}

		parcel := f.mustCreate(t, ctSample(fmt.Sprintf("ov-%d", i), csProduct(wtKaosPolos, 1))).GetId()

		_, err = f.svc.CustomShipmentTagAdd(ctx, connect.NewRequest(&inventoryv1.CustomShipmentTagAddRequest{
			TeamId: otMelati, CustomShipmentId: parcel, TagId: row.ID,
		}))
		if err != nil {
			t.Fatalf("add as %v: %v", c.role, err)
		}

		var link models.CustomShipmentTagLink

		err = f.db.Where("custom_shipment_id = ? AND tag_id = ?", parcel, row.ID).Take(&link).Error
		if err != nil {
			t.Fatal(err)
		}

		if link.AddedByUserID != ctRoot || link.AddedByIsOverride != c.override {
			t.Fatalf("case %d: put on by %d (override %v), want %d (%v)", i, link.AddedByUserID, link.AddedByIsOverride, ctRoot, c.override)
		}
	}
}

// ── Who may call what — the proto's ACL, and the interceptor reading it ──────────────────────────────────────────

// ctPolicy is a request message's policy, whether it has a team scope and whether its RPC is marked a read.
func ctPolicy(t *testing.T, message, method string) (roles []role_basev1.Role, scoped, read bool) {
	t.Helper()

	desc, err := protoregistry.GlobalFiles.FindDescriptorByName(protoreflect.FullName("warehouse.inventory.v1." + message))
	if err != nil {
		t.Fatal(err)
	}

	md := desc.(protoreflect.MessageDescriptor)

	policy := san_auth.PolicyOf(md)
	if policy == nil {
		t.Fatalf("%s has no policy", message)
	}

	scoped = md.Fields().ByName("team_id") != nil

	rpc, err := protoregistry.GlobalFiles.FindDescriptorByName(protoreflect.FullName("warehouse.inventory.v1.CustomShipmentService." + method))
	if err != nil {
		t.Fatal(err)
	}

	opts, _ := rpc.(protoreflect.MethodDescriptor).Options().(*descriptorpb.MethodOptions)

	return policy.GetRoles(), scoped, opts.GetIdempotencyLevel() == descriptorpb.MethodOptions_NO_SIDE_EFFECTS
}

// WHO MAY CALL EACH TAG RPC (the ACL is the proto's — the ⚠ row *who sees and tags*):
//
//   - the list: every role CustomShipmentList / Detail already allow, a READ (the admin team's monitor sees the chips and
//     the filter too);
//   - a custom tag made, put on, taken off: Root, the Administrator, the selling team's Owner / Admin / CS and the
//     warehouse's Owner / Admin / Staff — a WRITE, so a monitor never reaches it;
//   - the admins' acts (a system tag made, put on, taken off; rename; delete; the counting list): Root / the
//     Administrator only — and the ones naming no parcel carry no team scope, so no team role could be read into them.
func TestCustomShipmentTags_Policy(t *testing.T) {
	for _, c := range []struct {
		message, method string
		roles           []role_basev1.Role
		scoped, read    bool
	}{
		{"CustomShipmentTagListRequest", "CustomShipmentTagList", everyTaggingRole, true, true},
		{"CustomShipmentTagManageListRequest", "CustomShipmentTagManageList", adminsOnly, false, true},
		{"CustomShipmentTagCreateRequest", "CustomShipmentTagCreate", everyTaggingRole, true, false},
		{"CustomShipmentTagSystemCreateRequest", "CustomShipmentTagSystemCreate", adminsOnly, false, false},
		{"CustomShipmentTagRenameRequest", "CustomShipmentTagRename", adminsOnly, false, false},
		{"CustomShipmentTagDeleteRequest", "CustomShipmentTagDelete", adminsOnly, false, false},
		{"CustomShipmentTagAddRequest", "CustomShipmentTagAdd", everyTaggingRole, true, false},
		{"CustomShipmentTagRemoveRequest", "CustomShipmentTagRemove", everyTaggingRole, true, false},
		{"CustomShipmentSystemTagAddRequest", "CustomShipmentSystemTagAdd", adminsOnly, true, false},
		{"CustomShipmentSystemTagRemoveRequest", "CustomShipmentSystemTagRemove", adminsOnly, true, false},
	} {
		roles, scoped, read := ctPolicy(t, c.message, c.method)

		if !slices.Equal(roles, c.roles) {
			t.Errorf("%s roles = %v, want %v", c.message, roles, c.roles)
		}

		if scoped != c.scoped {
			t.Errorf("%s has a team scope: %v, want %v", c.message, scoped, c.scoped)
		}

		if read != c.read {
			t.Errorf("%s is marked a read: %v, want %v", c.message, read, c.read)
		}
	}

	// The tag RPCs reach exactly the roles that read a parcel — "every role the List / Detail policies already allow".
	for _, read := range [][2]string{{"CustomShipmentListRequest", "CustomShipmentList"}, {"CustomShipmentDetailRequest", "CustomShipmentDetail"}} {
		roles, _, _ := ctPolicy(t, read[0], read[1])
		if !slices.Equal(roles, everyTaggingRole) {
			t.Errorf("%s's roles %v are not the tag RPCs' %v — the parcel's readers and taggers drifted", read[0], roles, everyTaggingRole)
		}
	}
}

// ctAccess is user_service's answer for the interceptor test: a member's role per team, and Root / the Administrator in
// the root team (the bypass) for any team asked.
type ctAccess struct {
	roles map[[2]uint64]access_interceptors.Access
	roots map[uint64]role_basev1.Role
}

func (a ctAccess) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := a.roles[[2]uint64{user, team}]

	if root, ok := a.roots[user]; ok {
		access.RootRole = root
		if team == san_auth.RootTeamID {
			access.Role = root
		}
	}

	return access, nil
}

func (ctAccess) Invalidate(context.Context, uint64) error { return nil }

// MOUNTED AS THE APP MOUNTS IT — inventory's register behind the validator and the access interceptor, the admin team's
// monitoring switched on — every role on each side tags the parcel; the admin team's monitor reads the list but is
// refused every write; a member of another team is NotFound on the parcel; the team's roles are refused the admins'
// acts; Root and the Administrator in the root team act on either side through the bypass, and the root team itself is
// neither side of the parcel.
func TestCustomShipmentTags_ThroughTheInterceptor(t *testing.T) {
	f := rsStocked(t)
	parcel := f.mustCreate(t, ctSample("int-1", csProduct(wtKaosPolos, 1))).GetId()
	inbound := f.inbound(t, f.restock, "int-in").GetId()
	vip := ctSeed(t, f.db, "VIP", "custom")
	audit := ctSeed(t, f.db, "Audit Admin", "system")

	const (
		sOwner, sAdmin, sCS          uint64 = 71, 72, 73
		wOwner, wAdmin, wStaff       uint64 = 74, 75, 76
		monitor, sinarOwner, wbStaff uint64 = 77, 78, 79
		root, administrator          uint64 = 80, 81
	)

	access := ctAccess{
		roles: map[[2]uint64]access_interceptors.Access{
			{sOwner, otMelati}:    {Role: role_basev1.Role_ROLE_SELLING_OWNER},
			{sAdmin, otMelati}:    {Role: role_basev1.Role_ROLE_SELLING_ADMIN},
			{sCS, otMelati}:       {Role: role_basev1.Role_ROLE_SELLING_CS},
			{wOwner, wtA}:         {Role: role_basev1.Role_ROLE_WAREHOUSE_OWNER},
			{wAdmin, wtA}:         {Role: role_basev1.Role_ROLE_WAREHOUSE_ADMIN},
			{wStaff, wtA}:         {Role: role_basev1.Role_ROLE_WAREHOUSE_STAFF},
			{monitor, otMelati}:   {AdminTeamRole: role_basev1.Role_ROLE_ADMIN_OWNER},
			{monitor, wtA}:        {AdminTeamRole: role_basev1.Role_ROLE_ADMIN_OWNER},
			{sinarOwner, otSinar}: {Role: role_basev1.Role_ROLE_SELLING_OWNER},
			{wbStaff, wtB}:        {Role: role_basev1.Role_ROLE_WAREHOUSE_STAFF},
		},
		roots: map[uint64]role_basev1.Role{root: role_basev1.Role_ROLE_ROOT, administrator: role_basev1.Role_ROLE_ADMINISTRATOR},
	}

	signer := san_auth.NewSigner("custom-shipment-tags-test", time.Hour)
	chain := connect.WithInterceptors(
		validate.NewInterceptor(),
		access_interceptors.NewInterceptor(signer, access, access_interceptors.WithTeamKinds(everyTeamMonitorable{})),
	)

	mux := http.NewServeMux()
	san_grpc.Register(mux, inventory_service.NewRegister(mux, f.svc, chain))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	client := inventoryv1connect.NewCustomShipmentServiceClient(server.Client(), server.URL)

	signed := func(user uint64, req interface{ Header() http.Header }) {
		t.Helper()

		token, err := signer.Sign(&role_basev1.Identity{
			IdentityId:   user,
			Username:     fmt.Sprintf("u%d", user),
			IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
		}, time.Now())
		if err != nil {
			t.Fatal(err)
		}

		req.Header().Set("Authorization", "Bearer "+token)
	}

	add := func(user, team, id, tag uint64) error {
		req := connect.NewRequest(&inventoryv1.CustomShipmentTagAddRequest{TeamId: team, CustomShipmentId: id, TagId: tag})
		signed(user, req)

		_, err := client.CustomShipmentTagAdd(context.Background(), req)

		return err
	}

	remove := func(user, team, id, tag uint64) error {
		req := connect.NewRequest(&inventoryv1.CustomShipmentTagRemoveRequest{TeamId: team, CustomShipmentId: id, TagId: tag})
		signed(user, req)

		_, err := client.CustomShipmentTagRemove(context.Background(), req)

		return err
	}

	create := func(user, team uint64, name string) error {
		req := connect.NewRequest(&inventoryv1.CustomShipmentTagCreateRequest{TeamId: team, Name: name})
		signed(user, req)

		_, err := client.CustomShipmentTagCreate(context.Background(), req)

		return err
	}

	list := func(user, team uint64) error {
		req := connect.NewRequest(&inventoryv1.CustomShipmentTagListRequest{TeamId: team, Page: &commonv1.CommonPagination{Page: 1, Limit: 20}})
		signed(user, req)

		_, err := client.CustomShipmentTagList(context.Background(), req)

		return err
	}

	systemAdd := func(user, team, id, tag uint64) error {
		req := connect.NewRequest(&inventoryv1.CustomShipmentSystemTagAddRequest{TeamId: team, CustomShipmentId: id, TagId: tag})
		signed(user, req)

		_, err := client.CustomShipmentSystemTagAdd(context.Background(), req)

		return err
	}

	admins := func(user uint64) []error {
		manage := connect.NewRequest(&inventoryv1.CustomShipmentTagManageListRequest{Page: &commonv1.CommonPagination{Page: 1, Limit: 20}})
		signed(user, manage)
		_, manageErr := client.CustomShipmentTagManageList(context.Background(), manage)

		sys := connect.NewRequest(&inventoryv1.CustomShipmentTagSystemCreateRequest{Name: fmt.Sprintf("Sistem %d", user)})
		signed(user, sys)
		_, sysErr := client.CustomShipmentTagSystemCreate(context.Background(), sys)

		rename := connect.NewRequest(&inventoryv1.CustomShipmentTagRenameRequest{TagId: audit, Name: fmt.Sprintf("Audit %d", user)})
		signed(user, rename)
		_, renameErr := client.CustomShipmentTagRename(context.Background(), rename)

		return []error{manageErr, sysErr, renameErr}
	}

	// Every role on each side: makes a custom tag, puts it on, takes it off — the outbound parcel; the warehouse its
	// inbound parcel too.
	for _, c := range []struct {
		user, team uint64
		parcels    []uint64
	}{
		{sOwner, otMelati, []uint64{parcel, inbound}},
		{sAdmin, otMelati, []uint64{parcel}},
		{sCS, otMelati, []uint64{parcel}},
		{wOwner, wtA, []uint64{parcel, inbound}},
		{wAdmin, wtA, []uint64{parcel}},
		{wStaff, wtA, []uint64{parcel, inbound}},
	} {
		err := create(c.user, c.team, fmt.Sprintf("Buatan %d", c.user))
		if err != nil {
			t.Fatalf("user %d's create on team %d: %v", c.user, c.team, err)
		}

		for _, id := range c.parcels {
			err := add(c.user, c.team, id, vip)
			if err != nil {
				t.Fatalf("user %d's add on team %d, parcel %d: %v", c.user, c.team, id, err)
			}

			err = remove(c.user, c.team, id, vip)
			if err != nil {
				t.Fatalf("user %d's remove on team %d, parcel %d: %v", c.user, c.team, id, err)
			}
		}

		for i, err := range admins(c.user) {
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Fatalf("user %d's admin act %d: %v, want PermissionDenied", c.user, i, err)
			}
		}

		err = systemAdd(c.user, c.team, parcel, audit)
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Fatalf("user %d's system tag add: %v, want PermissionDenied", c.user, err)
		}
	}

	// The admin team's monitor reads the list on both sides and is refused every write.
	for _, team := range []uint64{otMelati, wtA} {
		err := list(monitor, team)
		if err != nil {
			t.Fatalf("the monitor reading the list in team %d: %v", team, err)
		}

		for i, err := range []error{create(monitor, team, "Monitor"), add(monitor, team, parcel, vip), remove(monitor, team, parcel, vip)} {
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Fatalf("the monitor's write %d in team %d: %v, want PermissionDenied", i, team, err)
			}
		}
	}

	// Another team's member reaches the RPC on its own team, and the parcel is NotFound.
	for _, c := range []struct{ user, team uint64 }{{sinarOwner, otSinar}, {wbStaff, wtB}} {
		for _, err := range []error{add(c.user, c.team, parcel, vip), remove(c.user, c.team, parcel, vip)} {
			if connect.CodeOf(err) != connect.CodeNotFound {
				t.Fatalf("team %d's tag on another team's parcel: %v, want NotFound", c.team, err)
			}
			wantCase(t, err, "custom_shipment_not_found")
		}
	}

	// A team role asking for a parcel in a team it holds no role in is refused by the scope.
	err := add(sOwner, wtA, parcel, vip)
	if connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Fatalf("the selling Owner naming the warehouse: %v, want PermissionDenied", err)
	}

	// Root and the Administrator act on either side through the root-team bypass; the root team is neither side.
	for _, user := range []uint64{root, administrator} {
		for _, team := range []uint64{otMelati, wtA} {
			err := add(user, team, parcel, vip)
			if err != nil {
				t.Fatalf("admin %d's add naming team %d: %v", user, team, err)
			}

			err = systemAdd(user, team, parcel, audit)
			if err != nil {
				t.Fatalf("admin %d's system tag add naming team %d: %v", user, team, err)
			}
		}

		err := add(user, san_auth.RootTeamID, parcel, vip)
		if connect.CodeOf(err) != connect.CodeNotFound {
			t.Fatalf("admin %d's add naming the root team: %v, want NotFound", user, err)
		}
		wantCase(t, err, "custom_shipment_not_found")

		for i, err := range admins(user) {
			if err != nil {
				t.Fatalf("admin %d's admin act %d: %v", user, i, err)
			}
		}
	}
}

// ── Putting a tag on and taking it off ───────────────────────────────────────────────────────────────────────────

// BOTH SIDES, EVERY STATUS, OUTBOUND AND INBOUND: the selling team and the parcel's warehouse each put a custom tag on and
// take it off — a sample and a reship in each outbound status, a supplier's reshipping in each inbound one; the answer is
// the parcel's tags after, and both sides read the same set on their parcel page and their list row. Already on / not on
// is no change.
func TestCustomShipmentTagAdd_BothSidesEveryStatusOutboundAndInbound(t *testing.T) {
	f := rsStocked(t)

	vip := ctSeed(t, f.db, "VIP", "custom")
	ulang := ctSeed(t, f.db, "Kemasan Ulang", "custom")

	outbound := []models.CustomShipmentStatus{
		models.CustomShipmentRequested, models.CustomShipmentPicked, models.CustomShipmentHandedOver, models.CustomShipmentCancelled,
	}
	inbound := []models.CustomShipmentStatus{
		models.CustomShipmentOnTheWay, models.CustomShipmentArrived, models.CustomShipmentReceived, models.CustomShipmentLost,
	}

	type parcelCase struct {
		name      string
		id        uint64
		status    models.CustomShipmentStatus
		direction inventoryv1.CustomShipmentDirection
	}

	var cases []parcelCase

	for i, status := range outbound {
		sample := f.mustCreate(t, ctSample(fmt.Sprintf("both-s-%d", i), csProduct(wtKaosPolos, 1))).GetId()
		// Widget has 3 broken units and Gadget 2: two reships of one unit each.
		line := f.line[csWidget]
		if i%2 == 1 {
			line = f.line[csGadget]
		}

		reship := f.mustCreate(t, f.csReship(fmt.Sprintf("both-r-%d", i), csRestockLine(line, 1))).GetId()
		cases = append(cases,
			parcelCase{"sample", sample, status, inventoryv1.CustomShipmentDirection_CUSTOM_SHIPMENT_DIRECTION_OUTBOUND},
			parcelCase{"reship", reship, status, inventoryv1.CustomShipmentDirection_CUSTOM_SHIPMENT_DIRECTION_OUTBOUND},
		)
	}

	for i, status := range inbound {
		in := f.inbound(t, f.restock, fmt.Sprintf("both-in-%d", i)).GetId()
		cases = append(cases, parcelCase{"inbound", in, status, inventoryv1.CustomShipmentDirection_CUSTOM_SHIPMENT_DIRECTION_INBOUND})
	}

	for _, c := range cases {
		ctSetStatus(t, f.db, c.id, c.status)

		got, err := ctAdd(f.svc, wtSeller, otMelati, c.id, vip)
		if err != nil || !slices.Equal(ctNames(got), []string{"VIP"}) {
			t.Fatalf("%s %s: the seller's add = %v, %v — want [VIP]", c.name, c.status, ctNames(got), err)
		}

		got, err = ctAdd(f.svc, wtStaffA, wtA, c.id, ulang)
		if err != nil || !slices.Equal(ctNames(got), []string{"Kemasan Ulang", "VIP"}) {
			t.Fatalf("%s %s: the warehouse's add = %v, %v — want [Kemasan Ulang VIP]", c.name, c.status, ctNames(got), err)
		}

		// Already on: no change, no error, no second row.
		_, err = ctAdd(f.svc, wtSeller, otMelati, c.id, ulang)
		if err != nil || ctLinks(t, f.db, c.id) != 2 {
			t.Fatalf("%s %s: adding a tag already on = %v, %d links — want no change", c.name, c.status, err, ctLinks(t, f.db, c.id))
		}

		for _, team := range []uint64{otMelati, wtA, san_auth.RootTeamID} {
			if names := f.ctDetailTags(t, team, c.id); !slices.Equal(names, []string{"Kemasan Ulang", "VIP"}) {
				t.Fatalf("%s %s: team %d reads %v on its parcel page — want the one set [Kemasan Ulang VIP]", c.name, c.status, team, names)
			}

			if names := f.ctRowTags(t, team, c.id, c.direction); !slices.Equal(names, []string{"Kemasan Ulang", "VIP"}) {
				t.Fatalf("%s %s: team %d reads %v on its list row — want [Kemasan Ulang VIP]", c.name, c.status, team, names)
			}
		}

		// Either side takes off what the other put on (one set).
		got, err = ctRemove(f.svc, wtStaffA, wtA, c.id, vip)
		if err != nil || !slices.Equal(ctNames(got), []string{"Kemasan Ulang"}) {
			t.Fatalf("%s %s: the warehouse's remove of the seller's tag = %v, %v", c.name, c.status, ctNames(got), err)
		}

		got, err = ctRemove(f.svc, wtSeller, otMelati, c.id, ulang)
		if err != nil || len(got) != 0 {
			t.Fatalf("%s %s: the seller's remove of the warehouse's tag = %v, %v", c.name, c.status, ctNames(got), err)
		}

		// Not on: no change.
		_, err = ctRemove(f.svc, wtSeller, otMelati, c.id, ulang)
		if err != nil || ctLinks(t, f.db, c.id) != 0 {
			t.Fatalf("%s %s: removing a tag not on = %v, %d links", c.name, c.status, err, ctLinks(t, f.db, c.id))
		}
	}
}

// ANOTHER TEAM'S PARCEL IS NotFound — another seller, a warehouse that is not the parcel's, the root team (neither side)
// and a team that does not exist — for the team's and the admins' RPCs alike, outbound and inbound. Nothing is written.
func TestCustomShipmentTagAdd_AnotherTeamsParcelIsNotFound(t *testing.T) {
	f := rsStocked(t)

	parcels := []uint64{
		f.mustCreate(t, ctSample("nf-1", csProduct(wtKaosPolos, 1))).GetId(),
		f.inbound(t, f.restock, "nf-in").GetId(),
	}
	vip := ctSeed(t, f.db, "VIP", "custom")
	audit := ctSeed(t, f.db, "Audit Admin", "system")

	for _, parcel := range parcels {
		for _, team := range []uint64{otSinar, wtB, san_auth.RootTeamID, wtOther} {
			_, err := ctAdd(f.svc, wtSeller, team, parcel, vip)
			if connect.CodeOf(err) != connect.CodeNotFound {
				t.Fatalf("parcel %d, team %d's add: err = %v, want NotFound", parcel, team, err)
			}
			wantCase(t, err, "custom_shipment_not_found")

			_, err = ctRemove(f.svc, wtSeller, team, parcel, vip)
			if connect.CodeOf(err) != connect.CodeNotFound {
				t.Fatalf("parcel %d, team %d's remove: err = %v, want NotFound", parcel, team, err)
			}
			wantCase(t, err, "custom_shipment_not_found")

			_, err = ctSystemSet(f.svc, team, parcel, audit, true)
			if connect.CodeOf(err) != connect.CodeNotFound {
				t.Fatalf("parcel %d, an admin's system tag add naming team %d: err = %v, want NotFound", parcel, team, err)
			}
			wantCase(t, err, "custom_shipment_not_found")
		}

		if n := ctLinks(t, f.db, parcel); n != 0 {
			t.Fatalf("%d tags written onto parcel %d by another team", n, parcel)
		}
	}

	// An unknown parcel and an unknown tag read NotFound too.
	_, err := ctAdd(f.svc, wtSeller, otMelati, parcels[0]+1_000_000, vip)
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("an unknown parcel: err = %v, want NotFound", err)
	}
	wantCase(t, err, "custom_shipment_not_found")

	_, err = ctAdd(f.svc, wtSeller, otMelati, parcels[0], vip+1_000_000)
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("an unknown tag: err = %v, want NotFound", err)
	}
	wantCase(t, err, "custom_shipment_tag_not_found")
}

// A SYSTEM TAG IS THE ADMINS': the team's add / remove refuses it (PermissionDenied), whoever calls — the seller, the
// warehouse, or root through the team's RPC; the admins' RPCs put it on and take it off from either side, in any status,
// and refuse a custom tag (InvalidArgument). A user's remove never takes a system tag off. System first on every read.
func TestCustomShipmentSystemTag_IsTheAdmins(t *testing.T) {
	f := rsStocked(t)

	parcel := f.mustCreate(t, ctSample("sys-1", csProduct(wtKaosPolos, 1))).GetId()
	ctSetStatus(t, f.db, parcel, models.CustomShipmentHandedOver)

	audit := ctSeed(t, f.db, "Audit Admin", "system")
	vip := ctSeed(t, f.db, "VIP", "custom")

	for _, c := range []struct{ user, team uint64 }{{wtSeller, otMelati}, {wtStaffA, wtA}, {ctRoot, otMelati}} {
		_, err := ctAdd(f.svc, c.user, c.team, parcel, audit)
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Fatalf("user %d's add of a system tag: err = %v, want PermissionDenied", c.user, err)
		}
	}

	for _, team := range []uint64{otMelati, wtA} {
		got, err := ctSystemSet(f.svc, team, parcel, audit, true)
		if err != nil || !slices.Equal(ctNames(got), []string{"Audit Admin"}) {
			t.Fatalf("the admin's system tag on from team %d: %v, %v", team, ctNames(got), err)
		}

		_, err = ctRemove(f.svc, wtSeller, otMelati, parcel, audit)
		if connect.CodeOf(err) != connect.CodePermissionDenied || ctLinks(t, f.db, parcel) != 1 {
			t.Fatalf("a user's remove of a system tag: err = %v, %d links — want PermissionDenied, the tag kept", err, ctLinks(t, f.db, parcel))
		}

		_, err = ctSystemSet(f.svc, team, parcel, audit, false)
		if err != nil || ctLinks(t, f.db, parcel) != 0 {
			t.Fatalf("the admin's system tag off from team %d: %v, %d links", team, err, ctLinks(t, f.db, parcel))
		}
	}

	_, err := ctSystemSet(f.svc, otMelati, parcel, vip, true)
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("the admins' RPC with a custom tag: err = %v, want InvalidArgument", err)
	}
	wantCase(t, err, "custom_shipment_tag_not_system")

	// System first, then by name, on every read.
	ctOn(t, f.db, parcel, vip)
	ctOn(t, f.db, parcel, audit)

	if names := f.ctDetailTags(t, otMelati, parcel); !slices.Equal(names, []string{"Audit Admin", "VIP"}) {
		t.Fatalf("the parcel's tags read %v, want the system's first: [Audit Admin VIP]", names)
	}

	if names := f.ctRowTags(t, wtA, parcel, inventoryv1.CustomShipmentDirection_CUSTOM_SHIPMENT_DIRECTION_UNSPECIFIED); !slices.Equal(names, []string{"Audit Admin", "VIP"}) {
		t.Fatalf("the warehouse's row reads %v, want the system's first: [Audit Admin VIP]", names)
	}
}

// AN APP'S OWN TAG IS LOCKED FOR EVERYONE (as the restocks' and the products' lists keep `app_task`; no app tag exists
// yet, so one is written straight in): the team's RPCs refuse it as a system tag, and the admins' put-on, take-off,
// rename and delete answer FailedPrecondition — nothing moves.
func TestCustomShipmentTag_AnAppsTagIsLockedForEveryone(t *testing.T) {
	f := rsStocked(t)

	parcel := f.mustCreate(t, ctSample("app-1", csProduct(wtKaosPolos, 1))).GetId()

	tag := models.CustomShipmentTag{Name: "Paket Otomatis", Type: "system", AppTask: "custom_shipment.test"}

	err := f.db.Create(&tag).Error
	if err != nil {
		t.Fatal(err)
	}

	_, err = ctAdd(f.svc, wtSeller, otMelati, parcel, tag.ID)
	if connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Fatalf("the team's add of the app's tag: %v, want PermissionDenied", err)
	}

	_, err = ctSystemSet(f.svc, otMelati, parcel, tag.ID, true)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("the admin's add of the app's tag: %v, want FailedPrecondition", err)
	}
	wantCase(t, err, "custom_shipment_tag_app_owned")

	ctOn(t, f.db, parcel, tag.ID)

	_, err = ctSystemSet(f.svc, otMelati, parcel, tag.ID, false)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition || ctLinks(t, f.db, parcel) != 1 {
		t.Fatalf("the admin's take-off of the app's tag: %v, %d links — want FailedPrecondition, kept", err, ctLinks(t, f.db, parcel))
	}
	wantCase(t, err, "custom_shipment_tag_app_owned")

	_, err = f.svc.CustomShipmentTagRename(ctxUser(ctRoot), connect.NewRequest(&inventoryv1.CustomShipmentTagRenameRequest{TagId: tag.ID, Name: "Lain"}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("renaming the app's tag: %v, want FailedPrecondition", err)
	}
	wantCase(t, err, "custom_shipment_tag_app_owned")

	_, err = f.svc.CustomShipmentTagDelete(ctxUser(ctRoot), connect.NewRequest(&inventoryv1.CustomShipmentTagDeleteRequest{TagId: tag.ID}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition || ctNamesCalled(t, f.db, "Paket Otomatis") != 1 {
		t.Fatalf("deleting the app's tag: %v — want FailedPrecondition, the tag kept", err)
	}
	wantCase(t, err, "custom_shipment_tag_app_owned")

	cs, err := f.detail(otMelati, parcel)
	if err != nil || len(cs.GetTags()) != 1 || cs.GetTags()[0].GetAppTask() != "custom_shipment.test" {
		t.Fatalf("the parcel reads %v (%v), want the app's tag with its task", cs.GetTags(), err)
	}
}

// ── The admins' list, rename and delete ──────────────────────────────────────────────────────────────────────────

// RENAME, the admins': a custom or a system tag; every parcel carrying it reads the new name at once. A name ANOTHER tag
// carries, any case, is AlreadyExists; a change of case alone renames; an unknown tag is NotFound.
func TestCustomShipmentTagRename(t *testing.T) {
	f := rsStocked(t)

	parcel := f.mustCreate(t, ctSample("rn-1", csProduct(wtKaosPolos, 1))).GetId()
	vip := ctSeed(t, f.db, "VIP", "custom")
	audit := ctSeed(t, f.db, "Audit Admin", "system")
	ctOn(t, f.db, parcel, vip)

	rename := func(tagID uint64, name string) (*inventoryv1.CustomShipmentTag, error) {
		res, err := f.svc.CustomShipmentTagRename(ctxUser(ctRoot), connect.NewRequest(&inventoryv1.CustomShipmentTagRenameRequest{
			TagId: tagID, Name: name,
		}))
		if err != nil {
			return nil, err
		}

		return res.Msg.GetTag(), nil
	}

	got, err := rename(vip, "  VIP   Gold ")
	if err != nil || got.GetName() != "VIP Gold" || got.GetType() != ctCustom {
		t.Fatalf("rename = %v, %v — want \"VIP Gold\"", got, err)
	}

	if names := f.ctDetailTags(t, wtA, parcel); !slices.Equal(names, []string{"VIP Gold"}) {
		t.Fatalf("the parcel reads %v after the rename", names)
	}

	_, err = rename(vip, "audit ADMIN")
	if connect.CodeOf(err) != connect.CodeAlreadyExists {
		t.Fatalf("rename to another tag's name: err = %v, want AlreadyExists", err)
	}
	wantCase(t, err, "custom_shipment_tag_name_taken")

	got, err = rename(audit, "AUDIT admin")
	if err != nil || got.GetName() != "AUDIT admin" || got.GetType() != ctSystem {
		t.Fatalf("a change of case alone = %v, %v — want it renamed, still system", got, err)
	}

	_, err = rename(vip+1_000_000, "Apa Saja")
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("an unknown tag: err = %v, want NotFound", err)
	}
	wantCase(t, err, "custom_shipment_tag_not_found")

	_, err = rename(vip, "   ")
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Fatalf("a name of spaces: err = %v, want InvalidArgument", err)
	}
	wantCase(t, err, "custom_shipment_tag_name_empty")
}

// DELETE, the admins': the tag leaves the list AND comes off every parcel that carries it — every team's, outbound and
// inbound — and says how many; the admins' list counted them before. A second delete is NotFound.
func TestCustomShipmentTagDelete_ComesOffEveryParcel(t *testing.T) {
	f := rsStocked(t)

	a := f.mustCreate(t, ctSample("del-a", csProduct(wtKaosPolos, 1))).GetId()

	sinar := ctSample("del-b", csProduct(wtKaosMerah, 1))
	sinar.TeamId = otSinar
	b := f.mustCreate(t, sinar).GetId()

	c := f.inbound(t, f.restock, "del-c").GetId()

	ulang := ctSeed(t, f.db, "Kemasan Ulang", "custom")
	vip := ctSeed(t, f.db, "VIP", "custom")
	ctOn(t, f.db, a, ulang)
	ctOn(t, f.db, b, ulang)
	ctOn(t, f.db, c, ulang)
	ctOn(t, f.db, c, vip)

	manage, err := f.svc.CustomShipmentTagManageList(ctxUser(ctRoot), connect.NewRequest(&inventoryv1.CustomShipmentTagManageListRequest{
		Page: &commonv1.CommonPagination{Page: 1, Limit: 200},
	}))
	if err != nil {
		t.Fatal(err)
	}

	counts := map[uint64]uint64{}
	for _, tag := range manage.Msg.GetTags() {
		counts[tag.GetId()] = tag.GetCustomShipmentCount()
	}

	if counts[ulang] != 3 || counts[vip] != 1 {
		t.Fatalf("the manage list counts %v, want Kemasan Ulang 3 (two teams' parcels and an inbound one) and VIP 1", counts)
	}

	// The team's list carries no count.
	list, err := f.svc.CustomShipmentTagList(ctxUser(wtSeller), connect.NewRequest(&inventoryv1.CustomShipmentTagListRequest{
		TeamId: otMelati, Page: &commonv1.CommonPagination{Page: 1, Limit: 200},
	}))
	if err != nil {
		t.Fatal(err)
	}

	for _, tag := range list.Msg.GetTags() {
		if tag.GetCustomShipmentCount() != 0 {
			t.Fatalf("the team's list carries a count on %q: %d", tag.GetName(), tag.GetCustomShipmentCount())
		}
	}

	res, err := f.svc.CustomShipmentTagDelete(ctxUser(ctRoot), connect.NewRequest(&inventoryv1.CustomShipmentTagDeleteRequest{TagId: ulang}))
	if err != nil || res.Msg.GetCustomShipmentCount() != 3 {
		t.Fatalf("delete = %v, %v — want it off 3 parcels", res, err)
	}

	if ctLinks(t, f.db, a) != 0 || ctLinks(t, f.db, b) != 0 || ctLinks(t, f.db, c) != 1 || ctNamesCalled(t, f.db, "Kemasan Ulang") != 0 {
		t.Fatalf("after the delete: a %d, b %d, c %d links; %d tags named — want 0, 0, 1 and none",
			ctLinks(t, f.db, a), ctLinks(t, f.db, b), ctLinks(t, f.db, c), ctNamesCalled(t, f.db, "Kemasan Ulang"))
	}

	_, err = f.svc.CustomShipmentTagDelete(ctxUser(ctRoot), connect.NewRequest(&inventoryv1.CustomShipmentTagDeleteRequest{TagId: ulang}))
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("a second delete: err = %v, want NotFound", err)
	}
	wantCase(t, err, "custom_shipment_tag_not_found")
}

// THE CUSTOM SHIPMENTS' LIST: every team's tags, the system's first then by name (any case), paged, narrowed by `q` (any
// case, spaces folded, a typed % is text).
func TestCustomShipmentTagList_EveryTeamsSystemFirstPagedAndSearched(t *testing.T) {
	f := rsStocked(t)

	ctSeed(t, f.db, "pre-order", "custom")
	ctSeed(t, f.db, "VIP", "custom")
	ctSeed(t, f.db, "Audit Admin", "system")
	ctSeed(t, f.db, "Bonus Stiker", "custom")
	ctSeed(t, f.db, "Promo 50%", "custom")

	list := func(team uint64, q string, page, limit uint32) *inventoryv1.CustomShipmentTagListResponse {
		res, err := f.svc.CustomShipmentTagList(ctxUser(wtSeller), connect.NewRequest(&inventoryv1.CustomShipmentTagListRequest{
			TeamId: team, Q: q, Page: &commonv1.CommonPagination{Page: page, Limit: limit},
		}))
		if err != nil {
			t.Fatal(err)
		}

		return res.Msg
	}

	want := []string{"Audit Admin", "Bonus Stiker", "pre-order", "Promo 50%", "VIP"}

	for _, team := range []uint64{otMelati, wtA, otSinar} {
		if got := ctNames(list(team, "", 1, 200).GetTags()); !slices.Equal(got, want) {
			t.Fatalf("team %d reads %v, want %v", team, got, want)
		}
	}

	page2 := list(otMelati, "", 2, 2)
	if got := ctNames(page2.GetTags()); !slices.Equal(got, []string{"pre-order", "Promo 50%"}) ||
		page2.GetPageInfo().GetTotalItems() != 5 || page2.GetPageInfo().GetTotalPage() != 3 {
		t.Fatalf("page 2 of 2 = %v (%v)", got, page2.GetPageInfo())
	}

	for q, w := range map[string][]string{
		"  BONUS   stik ": {"Bonus Stiker"},
		"o":               {"Bonus Stiker", "pre-order", "Promo 50%"},
		"%":               {"Promo 50%"},
		"zzz":             {},
	} {
		if got := ctNames(list(otMelati, q, 1, 200).GetTags()); !slices.Equal(got, w) {
			t.Fatalf("q %q reads %v, want %v", q, got, w)
		}
	}
}

// ── The filter: one scope for the rows and the tab counts ────────────────────────────────────────────────────────

// ctFilterFixture is rsStocked plus parcels on both selling teams, from Gudang 5 and 6, in several statuses — samples
// written straight to the table, a reship and an inbound parcel through the RPCs — and tags on some of them.
type ctFilterFixture struct {
	*csFixture

	vip, ulang, audit, unused uint64
	tagsOn                    map[uint64][]uint64 // parcel → its tag ids
}

func ctFiltered(t *testing.T) *ctFilterFixture {
	t.Helper()

	f := &ctFilterFixture{csFixture: rsStocked(t), tagsOn: map[uint64][]uint64{}}

	f.vip = ctSeed(t, f.db, "VIP", "custom")
	f.ulang = ctSeed(t, f.db, "Kemasan Ulang", "custom")
	f.audit = ctSeed(t, f.db, "Audit Admin", "system")
	f.unused = ctSeed(t, f.db, "Pre-order", "custom")

	statuses := []models.CustomShipmentStatus{
		models.CustomShipmentRequested, models.CustomShipmentPicked, models.CustomShipmentHandedOver, models.CustomShipmentCancelled,
	}

	var parcels []uint64

	for i := range 22 {
		team, house := otMelati, wtA
		if i%3 == 2 {
			team = otSinar
		}

		if i%4 == 1 {
			house = wtB
		}

		row := models.CustomShipment{
			TeamID: team, WarehouseID: house, Kind: models.CustomShipmentSample, Status: statuses[i%len(statuses)],
			RecipientName: fmt.Sprintf("Penerima %d", i), RecipientPhone: "0815", RecipientAddress: "Jl. Uji",
			ShipmentChannelID: csCourier, Payer: models.CustomShipmentPayerTeam, FinanceAccountID: wtAccount,
			ShippingCost: 9000, Total: 5000, IdempotencyKey: fmt.Sprintf("flt-%d", i), CreatedByUserID: wtSeller,
		}

		err := f.db.Create(&row).Error
		if err != nil {
			t.Fatalf("parcel %d: %v", i, err)
		}

		parcels = append(parcels, row.ID)
	}

	parcels = append(parcels,
		f.mustCreate(t, f.csReship("flt-r", csRestockLine(f.line[csWidget], 1))).GetId(),
		f.inbound(t, f.restock, "flt-in").GetId(),
	)

	for i, parcel := range parcels {
		var on []uint64

		if i%2 == 0 {
			on = append(on, f.vip)
		}

		if i%3 == 0 {
			on = append(on, f.ulang) // with VIP on every sixth: a parcel carrying two of the picked
		}

		if i%5 == 4 {
			on = append(on, f.audit)
		}

		for _, tag := range on {
			ctOn(t, f.db, parcel, tag)
		}

		f.tagsOn[parcel] = on
	}

	return f
}

// carriesAny is whether the parcel carries ANY of `tags`.
func (f *ctFilterFixture) carriesAny(parcel uint64, tags []uint64) bool {
	return slices.ContainsFunc(f.tagsOn[parcel], func(id uint64) bool { return slices.Contains(tags, id) })
}

// everyPage is the ids a team reads under `filter` over every page of 4, and the total the first page said.
func (f *ctFilterFixture) everyPage(t *testing.T, team uint64, filter *inventoryv1.CustomShipmentListFilter) ([]uint64, uint64) {
	t.Helper()

	var ids []uint64

	first := f.listAs(t, team, filter, 1, 4)
	total := first.GetPageInfo().GetTotalItems()

	for page := uint32(1); page <= first.GetPageInfo().GetTotalPage(); page++ {
		res := f.listAs(t, team, filter, page, 4)
		if res.GetPageInfo().GetTotalItems() != total {
			t.Fatalf("team %d, page %d: total %d, page 1 said %d", team, page, res.GetPageInfo().GetTotalItems(), total)
		}

		ids = append(ids, listIDs(res)...)
	}

	return ids, total
}

// THE ANY-OF FILTER NARROWS INSIDE THE ONE SCOPE (the ⚠ row *the lists*: the rows and the tab counts alike): for each
// reader (the root team, both sellers, both warehouses — and a warehouse's incoming list) and each pick (one tag, two
// tags, a tag on no parcel, every tag), the rows over every page are exactly the parcels the reader lists unfiltered that
// carry ANY of the picked — a parcel carrying two of them listed once — the total says so, and each status tab counts its
// own share. The warehouse's narrowed rows still carry no seller money, and every row carries its tags, the system's
// first.
func TestCustomShipmentTagFilter_TheRowsAndTheTabCountsAgree(t *testing.T) {
	f := ctFiltered(t)

	inbound := inventoryv1.CustomShipmentDirection_CUSTOM_SHIPMENT_DIRECTION_INBOUND

	readers := []struct {
		team      uint64
		direction inventoryv1.CustomShipmentDirection
	}{
		{san_auth.RootTeamID, 0}, {otMelati, 0}, {otSinar, 0}, {wtA, 0}, {wtB, 0}, {wtA, inbound},
	}
	picks := [][]uint64{{f.vip}, {f.vip, f.ulang}, {f.audit, f.ulang}, {f.unused}, {f.vip, f.ulang, f.audit, f.unused}}
	tabs := []inventoryv1.CustomShipmentStatus{
		inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_REQUESTED,
		inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_PICKED,
		inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_HANDED_OVER,
		inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_CANCELLED,
		inventoryv1.CustomShipmentStatus_CUSTOM_SHIPMENT_STATUS_ON_THE_WAY,
	}

	checked := 0

	for _, r := range readers {
		all, _ := f.everyPage(t, r.team, &inventoryv1.CustomShipmentListFilter{Direction: r.direction})

		for _, tags := range picks {
			var want []uint64

			for _, id := range all {
				if f.carriesAny(id, tags) {
					want = append(want, id)
				}
			}

			got, total := f.everyPage(t, r.team, &inventoryv1.CustomShipmentListFilter{Direction: r.direction, TagIds: tags})

			if !slices.Equal(got, want) || total != uint64(len(want)) {
				t.Fatalf("team %d (%v), tags %v: the list reads %v (total %d), want %v", r.team, r.direction, tags, got, total, want)
			}

			// The tab counts: each status under the same pick counts its own share, and the shares add up to the rows.
			var census uint64

			for _, tab := range tabs {
				_, n := f.everyPage(t, r.team, &inventoryv1.CustomShipmentListFilter{Direction: r.direction, TagIds: tags, Status: tab})
				census += n
			}

			if census != total {
				t.Fatalf("team %d (%v), tags %v: the tabs count %d, the rows %d", r.team, r.direction, tags, census, total)
			}

			checked += len(want)
		}
	}

	if checked < 40 {
		t.Fatalf("only %d rows were checked — the fixture no longer exercises the filter", checked)
	}

	// The warehouse's narrowed rows: no seller money in the data it receives, and each row's tags, the system's first.
	res := f.listAs(t, wtA, &inventoryv1.CustomShipmentListFilter{TagIds: []uint64{f.audit, f.vip}}, 1, 50)
	if len(res.GetCustomShipments()) == 0 {
		t.Fatal("the warehouse's narrowed list is empty — the fixture moved")
	}

	for _, row := range res.GetCustomShipments() {
		// Only the ongkir of a parcel the warehouse itself pays for (the-warehouse-sees-the-ongkir-it-paid).
		set := moneySet(row.ProtoReflect(), "")
		paysIt := row.GetPayer() == inventoryv1.CustomShipmentPayer_CUSTOM_SHIPMENT_PAYER_WAREHOUSE && slices.Equal(set, []string{"shipping_cost"})

		if len(set) != 0 && !paysIt {
			t.Fatalf("the warehouse's tagged row %d carries seller money: %v", row.GetId(), set)
		}

		names := ctNames(row.GetTags())
		if len(names) != len(f.tagsOn[row.GetId()]) {
			t.Fatalf("row %d carries %v, the parcel %d tags", row.GetId(), names, len(f.tagsOn[row.GetId()]))
		}

		if slices.Contains(f.tagsOn[row.GetId()], f.audit) && names[0] != "Audit Admin" {
			t.Fatalf("row %d carries %v, want the system tag first", row.GetId(), names)
		}
	}

	// No pick reads every parcel, untagged ones included.
	if _, total := f.everyPage(t, otMelati, &inventoryv1.CustomShipmentListFilter{}); total < 14 {
		t.Fatalf("Melati reads %d parcels unfiltered, want all of its own", total)
	}
}
