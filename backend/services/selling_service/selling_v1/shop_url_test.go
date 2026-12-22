package selling_v1_test

import (
	"context"
	"strings"
	"testing"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// A SHOP MAY CARRY ITS STOREFRONT'S LINK (a-shop-has-an-optional-url): optional, trimmed, and when given an absolute
// http:// or https:// link with a host, up to 500 characters — anything else InvalidArgument.

const melatiLink = "https://shopee.co.id/melati.official"

func createShopWithLink(svc *selling_v1.Service, code, link string) (*sellingv1.Shop, error) {
	resp, err := svc.ShopCreate(context.Background(), connect.NewRequest(&sellingv1.ShopCreateRequest{
		TeamId: 2, Name: "Melati " + code, ShopCode: code, Marketplace: marketplacev1.Marketplace_MARKETPLACE_SHOPEE,
		Url: link,
	}))
	if err != nil {
		return nil, err
	}

	return resp.Msg.GetShop(), nil
}

func updateShopLink(svc *selling_v1.Service, shopID uint64, req *sellingv1.ShopUpdateRequest) (*sellingv1.Shop, error) {
	req.TeamId = 2
	req.ShopId = shopID

	resp, err := svc.ShopUpdate(context.Background(), connect.NewRequest(req))
	if err != nil {
		return nil, err
	}

	return resp.Msg.GetShop(), nil
}

// Created with a link, the shop keeps it TRIMMED — in the answer and in its row; created without, it has none.
func TestShopCreate_TheLinkIsKeptTrimmed(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	with, err := createShopWithLink(svc, "WITH", "  "+melatiLink+" \n")
	if err != nil {
		t.Fatalf("ShopCreate with a link: %v", err)
	}

	if with.GetUrl() != melatiLink {
		t.Fatalf("answered link = %q, want %q", with.GetUrl(), melatiLink)
	}

	if stored := storedShop(t, db, with.GetId()); stored.URL != melatiLink {
		t.Fatalf("stored link = %q, want %q", stored.URL, melatiLink)
	}

	without, err := createShopWithLink(svc, "WITHOUT", "")
	if err != nil {
		t.Fatalf("ShopCreate without a link: %v", err)
	}

	if without.GetUrl() != "" || storedShop(t, db, without.GetId()).URL != "" {
		t.Fatalf("a shop created with no link has %q", without.GetUrl())
	}

	// Blank is none, too — trimmed to nothing, never refused.
	blank, err := createShopWithLink(svc, "BLANK", "   ")
	if err != nil || blank.GetUrl() != "" {
		t.Fatalf("a blank link: %v, %q — want none", err, blank.GetUrl())
	}
}

// ShopUpdate writes the link only when it is sent: sent sets it, absent leaves it alone, sent empty clears it.
func TestShopUpdate_TheLinkIsWrittenOnlyWhenSent(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := insertShop(t, db, 2, "Melati Official", "MEL-SHP", "shopee")

	got, err := updateShopLink(svc, id, &sellingv1.ShopUpdateRequest{Url: proto.String(" " + melatiLink + " ")})
	if err != nil {
		t.Fatalf("set the link: %v", err)
	}

	if got.GetUrl() != melatiLink || storedShop(t, db, id).URL != melatiLink {
		t.Fatalf("after setting it: answered %q, stored %q", got.GetUrl(), storedShop(t, db, id).URL)
	}

	// Absent — an edit of the name alone keeps the link.
	got, err = updateShopLink(svc, id, &sellingv1.ShopUpdateRequest{Name: proto.String("Melati Official Store")})
	if err != nil {
		t.Fatalf("rename: %v", err)
	}

	if got.GetUrl() != melatiLink || storedShop(t, db, id).URL != melatiLink {
		t.Fatalf("an edit without the link changed it: answered %q, stored %q", got.GetUrl(), storedShop(t, db, id).URL)
	}

	// Sent empty — cleared.
	got, err = updateShopLink(svc, id, &sellingv1.ShopUpdateRequest{Url: proto.String("")})
	if err != nil {
		t.Fatalf("clear the link: %v", err)
	}

	if got.GetUrl() != "" || storedShop(t, db, id).URL != "" {
		t.Fatalf("after clearing it: answered %q, stored %q", got.GetUrl(), storedShop(t, db, id).URL)
	}
}

// A CLOSED shop's link is locked with the rest of it (a-closed-shop-locks-all-but-its-grants): refused, nothing written.
func TestShopUpdate_AClosedShopsLinkIsRefused(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	shop, err := createShopWithLink(svc, "MLT", melatiLink)
	if err != nil {
		t.Fatalf("ShopCreate: %v", err)
	}

	closeShop(t, svc, 2, shop.GetId())

	for _, link := range []string{"https://shopee.co.id/another", ""} {
		_, err = updateShopLink(svc, shop.GetId(), &sellingv1.ShopUpdateRequest{Url: proto.String(link)})
		if connect.CodeOf(err) != connect.CodeFailedPrecondition || !strings.Contains(err.Error(), "reopen the shop first") {
			t.Fatalf("the link %q on a closed shop: %v, want FailedPrecondition, reopen the shop first", link, err)
		}
		wantRefusal(t, err, "shop_closed_for_edit")

		if stored := storedShop(t, db, shop.GetId()); stored.URL != melatiLink {
			t.Fatalf("a refused edit wrote the link: %q", stored.URL)
		}
	}
}

// Anything but an absolute http(s) link with a host, up to 500 characters, is InvalidArgument — on a create (no shop
// made) and on an edit (the stored link unchanged). Exactly 500 characters is still a link.
func TestShopURL_BadLinksAreRefused(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	id := insertShop(t, db, 2, "Melati Official", "MEL-SHP", "shopee")

	_, err := updateShopLink(svc, id, &sellingv1.ShopUpdateRequest{Url: proto.String(melatiLink)})
	if err != nil {
		t.Fatalf("set the link: %v", err)
	}

	long := "https://shopee.co.id/"
	atTheCap := long + strings.Repeat("a", 500-len(long))

	bad := map[string]string{
		"no scheme":   "shopee.co.id/melati.official",
		"ftp":         "ftp://shopee.co.id/melati",
		"javascript":  "javascript:alert(1)",
		"no host":     "https://",
		"no slashes":  "https:shopee.co.id",
		"a port only": "https://:443/melati",
		"bad host":    "https://shopee .co.id/melati",
		"too long":    atTheCap + "a",
	}

	n := 0

	for why, link := range bad {
		n++

		want := "shop_url_not_a_link"
		if why == "too long" {
			want = "shop_url_too_long"
		}

		_, err = createShopWithLink(svc, "BAD-"+strings.Repeat("X", n), link)
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Errorf("create, %s (%q): %v, want InvalidArgument", why, link, err)
		} else {
			wantRefusal(t, err, want)
		}

		var made int64

		err = db.Table("shops").Where("shop_code LIKE ?", "BAD-%").Count(&made).Error
		if err != nil {
			t.Fatalf("count: %v", err)
		}

		if made != 0 {
			t.Fatalf("create, %s: a shop was made", why)
		}

		_, err = updateShopLink(svc, id, &sellingv1.ShopUpdateRequest{Url: proto.String(link)})
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Errorf("update, %s (%q): %v, want InvalidArgument", why, link, err)
		} else {
			wantRefusal(t, err, want)
		}

		if stored := storedShop(t, db, id); stored.URL != melatiLink {
			t.Fatalf("update, %s: the stored link became %q", why, stored.URL)
		}
	}

	good := map[string]string{
		"http":          "http://shopee.co.id/melati",
		"capital HTTPS": "HTTPS://Shopee.co.id/Melati",
		"at the cap":    atTheCap,
	}

	for why, link := range good {
		got, err := updateShopLink(svc, id, &sellingv1.ShopUpdateRequest{Url: proto.String(link)})
		if err != nil || got.GetUrl() != link {
			t.Errorf("%s (%q): %v, answered %q — want it kept", why, link, err, got.GetUrl())
		}
	}
}

// Every read of a shop answers its link — ShopDetail, ShopList's shop slice, ShopAccessCheck — and so does every write's
// answer (they share one converter). ShopByIds answers ShopBasic, the basic fields only, by its own contract.
func TestShopReads_CarryTheLink(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newServiceWithRoles(t, db, fakeRoles{{12, 2}: role_basev1.Role_ROLE_SELLING_OWNER})

	shop, err := createShopWithLink(svc, "MEL-SHP", melatiLink)
	if err != nil {
		t.Fatalf("ShopCreate: %v", err)
	}

	id := shop.GetId()
	none := insertShop(t, db, 2, "Melati Store", "MEL-TOK", "tokopedia")

	detail, err := svc.ShopDetail(context.Background(), connect.NewRequest(&sellingv1.ShopDetailRequest{TeamId: 2, ShopId: id}))
	if err != nil || detail.Msg.GetShop().GetUrl() != melatiLink {
		t.Errorf("ShopDetail: %v, link %q", err, detail.Msg.GetShop().GetUrl())
	}

	list, err := svc.ShopList(context.Background(), connect.NewRequest(&sellingv1.ShopListRequest{
		TeamId: 2,
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("ShopList: %v", err)
	}

	rows := list.Msg.GetItems()[0].GetShop().GetMapData()
	if rows[id].GetUrl() != melatiLink || rows[none].GetUrl() != "" {
		t.Errorf("ShopList links: %q and %q", rows[id].GetUrl(), rows[none].GetUrl())
	}

	check := accessCheck(t, svc, 2, id, 12)
	if check.GetShop().GetUrl() != melatiLink {
		t.Errorf("ShopAccessCheck link = %q", check.GetShop().GetUrl())
	}

	grant(t, svc, 2, id, 12)

	primary, err := svc.ShopUserSetPrimary(context.Background(), connect.NewRequest(&sellingv1.ShopUserSetPrimaryRequest{
		TeamId: 2, ShopId: id, UserId: 12,
	}))
	if err != nil || primary.Msg.GetShop().GetUrl() != melatiLink {
		t.Errorf("ShopUserSetPrimary: %v, link %q", err, primary.Msg.GetShop().GetUrl())
	}

	if closed := closeShop(t, svc, 2, id); closed.GetUrl() != melatiLink {
		t.Errorf("ShopClose answered link %q", closed.GetUrl())
	}

	reopened, err := reopenShop(svc, 2, id)
	if err != nil || reopened.GetUrl() != melatiLink {
		t.Errorf("ShopReopen: %v, link %q", err, reopened.GetUrl())
	}
}

// The contract caps the link at 500 characters before the handler runs — on the create and on the edit.
func TestShopURL_TheContractCapsTheLink(t *testing.T) {
	long := "https://shopee.co.id/"
	atTheCap := long + strings.Repeat("a", 500-len(long))

	create := func(link string) error {
		return protovalidate.Validate(&sellingv1.ShopCreateRequest{
			TeamId: 2, Name: "Melati", ShopCode: "MEL", Marketplace: marketplacev1.Marketplace_MARKETPLACE_SHOPEE, Url: link,
		})
	}

	update := func(link string) error {
		return protovalidate.Validate(&sellingv1.ShopUpdateRequest{TeamId: 2, ShopId: 1, Url: proto.String(link)})
	}

	for name, validate := range map[string]func(string) error{"create": create, "update": update} {
		err := validate(atTheCap)
		if err != nil {
			t.Errorf("%s at 500 characters: %v", name, err)
		}

		err = validate(atTheCap + "a")
		if err == nil {
			t.Errorf("%s at 501 characters passed the contract", name)
		}
	}
}
