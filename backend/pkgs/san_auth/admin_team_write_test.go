package san_auth

import (
	"context"
	"strings"
	"testing"

	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protodesc"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/descriptorpb"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// THE ADMIN TEAM'S SUPPLIER WRITE IS NO OVERRIDE (the-admin-team-manages-every-teams-suppliers, Q2 B — no mark): it holds
// no role in the selling team, as Root's bypass does, but IsOverride — Root's alone — answers false for it.
func TestIsOverride_TheAdminTeamsSupplierWriteIsNone(t *testing.T) {
	ctx := WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: 1})
	ctx = WithScope(ctx, 7)
	ctx = WithCallerRole(ctx, role_basev1.Role_ROLE_UNSPECIFIED)

	if !IsOverride(ctx) {
		t.Fatal("the same call without the mark must read as Root's override — the case below proves nothing otherwise")
	}

	marked := WithAdminTeamWrite(ctx)

	if !IsAdminTeamWrite(marked) {
		t.Fatal("IsAdminTeamWrite lost its mark")
	}

	if IsOverride(marked) {
		t.Fatal("the admin team's supplier write read as Root's override")
	}

	if IsAdminTeamWrite(ctx) {
		t.Fatal("an unmarked call read as the admin team's write")
	}
}

// A SERVER STREAM carries the mark as it carries the monitor mark: filled into its StreamScope when its one request is
// authorized, read back in the handler's body.
func TestStreamScope_CarriesTheAdminTeamWrite(t *testing.T) {
	handlerCtx, holder := WithStreamScope(context.Background())

	if IsAdminTeamWrite(handlerCtx) {
		t.Fatal("an unfilled holder answered true")
	}

	authorized := WithAdminTeamWrite(WithCallerRole(WithScope(handlerCtx, 7), role_basev1.Role_ROLE_UNSPECIFIED))
	holder.Fill(authorized)

	if !IsAdminTeamWrite(handlerCtx) {
		t.Fatal("the stream's handler ctx did not read the mark the authorization set")
	}

	if IsMonitor(handlerCtx) {
		t.Fatal("the admin team's write read as a monitor")
	}
}

// admin_team_manages_selling lets the admin team into a SELLING team's scope — a message with no scope field has none,
// so the startup check refuses it there, and passes it on a scoped one.
func TestValidateDescriptors_TheAdminTeamFlagNeedsAScope(t *testing.T) {
	policy := func() *descriptorpb.MessageOptions {
		opts := &descriptorpb.MessageOptions{}
		proto.SetExtension(opts, role_basev1.E_RequestPolicy, &role_basev1.RequestPolicy{
			Roles:                   []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER},
			AdminTeamManagesSelling: true,
		})

		return opts
	}

	scope := &descriptorpb.FieldOptions{}
	proto.SetExtension(scope, role_basev1.E_UseScope, true)

	teamID := func(opts *descriptorpb.FieldOptions) []*descriptorpb.FieldDescriptorProto {
		return []*descriptorpb.FieldDescriptorProto{{
			Name:     proto.String("team_id"),
			Number:   proto.Int32(1),
			Label:    descriptorpb.FieldDescriptorProto_LABEL_OPTIONAL.Enum(),
			Type:     descriptorpb.FieldDescriptorProto_TYPE_UINT64.Enum(),
			JsonName: proto.String("teamId"),
			Options:  opts,
		}}
	}

	file, err := protodesc.NewFile(&descriptorpb.FileDescriptorProto{
		Name:       proto.String("san_auth_test/admin_team_flag.proto"),
		Package:    proto.String("san_auth_test"),
		Syntax:     proto.String("proto3"),
		Dependency: []string{role_basev1.File_warehouse_role_base_v1_role_proto.Path()},
		MessageType: []*descriptorpb.DescriptorProto{
			{Name: proto.String("Unscoped"), Options: policy(), Field: teamID(nil)},
			{Name: proto.String("Scoped"), Options: policy(), Field: teamID(scope)},
		},
	}, protoregistry.GlobalFiles)
	if err != nil {
		t.Fatalf("building the test descriptors: %v", err)
	}

	unscoped := file.Messages().ByName("Unscoped")
	if !PolicyOf(unscoped).GetAdminTeamManagesSelling() {
		t.Fatal("the test descriptor lost its flag — the refusal below would prove nothing")
	}

	err = validateMessage(unscoped)
	if err == nil || !strings.Contains(err.Error(), "admin_team_manages_selling") {
		t.Fatalf("the flag on an unscoped message = %v, want a refusal naming it", err)
	}

	err = validateMessage(file.Messages().ByName("Scoped"))
	if err != nil {
		t.Fatalf("the flag on a scoped message = %v, want it accepted", err)
	}
}
