package notification_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// NEWEST FIRST and PAGED (HARD RULE 9): by when the act happened, then the newest written; another team's items never
// appear; each item carries what it keeps — kind, record, acting team, a transfer's other warehouse, the time.
func TestNotificationList_NewestFirstAndPaged(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	ids := w.seedA(t, 4) // minutes 10, 20, 30, 40

	// Two acts at the SAME instant: the one written later comes first.
	transfer := w.notify(t, notification_v1.NewNotification{
		EventID: "warehouse-transfer-created:7", TeamID: warehouseA,
		Kind:     notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED,
		RecordID: 7, ActorTeamID: sellingTeam, ActorTeamName: "Toko Melati",
		OtherTeamID: warehouseB, OtherTeamName: "Gudang Bekasi", OccurredAt: at(40),
	})[0]

	// A late event: written last, it happened first — it sorts where it happened.
	late := w.notify(t, restockTo("restock-created:99", warehouseA, 199, at(5)))[0]

	// Another team's item is never listed.
	w.notify(t, restockTo("restock-created:98", warehouseB, 198, at(50)))

	want := []uint64{transfer.ID, ids[3], ids[2], ids[1], ids[0], late.ID}

	var got []uint64

	for page := uint32(1); page <= 3; page++ {
		res := w.list(t, member(ani), page, 2)

		if res.GetPageInfo().GetTotalItems() != 6 || res.GetPageInfo().GetTotalPage() != 3 || res.GetPageInfo().GetCurrentPage() != page {
			t.Fatalf("page %d info %+v, want 6 items over 3 pages", page, res.GetPageInfo())
		}

		if len(res.GetItems()) != 2 {
			t.Fatalf("page %d has %d items, want 2", page, len(res.GetItems()))
		}

		for _, item := range res.GetItems() {
			got = append(got, item.GetId())
		}
	}

	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("listed %v, want %v (newest first)", got, want)
		}
	}

	// Past the end: an empty page, the total still told.
	past := w.list(t, member(ani), 4, 2)
	if len(past.GetItems()) != 0 || past.GetPageInfo().GetTotalItems() != 6 {
		t.Fatalf("page 4: %d items, total %d", len(past.GetItems()), past.GetPageInfo().GetTotalItems())
	}

	first := w.list(t, member(ani), 1, 1).GetItems()[0]
	if first.GetKind() != notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED ||
		first.GetRecordId() != 7 || first.GetActorTeamId() != sellingTeam || first.GetActorTeamName() != "Toko Melati" ||
		first.GetOtherTeamId() != warehouseB || first.GetOtherTeamName() != "Gudang Bekasi" ||
		first.GetOccurredAtUnix() != at(40).Unix() || first.GetRead() {
		t.Fatalf("the newest item %+v", first)
	}

	restock := w.list(t, member(ani), 2, 1).GetItems()[0]
	if restock.GetKind() != notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CREATED || restock.GetRecordId() != 104 ||
		restock.GetOtherTeamId() != 0 || restock.GetOtherTeamName() != "" {
		t.Fatalf("a restock item %+v — no other warehouse", restock)
	}
}

// An empty feed: no items, a total of 0 — never an error.
func TestNotificationList_AnEmptyFeed(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	res := w.list(t, member(ani), 1, 20)
	if len(res.GetItems()) != 0 || res.GetPageInfo().GetTotalItems() != 0 || res.GetPageInfo().GetTotalPage() != 0 {
		t.Fatalf("an empty feed answered %d items, %+v", len(res.GetItems()), res.GetPageInfo())
	}
}

// READ IS PER PERSON (the decision's *who receives it*): one member reading an item does not clear it for another; Tandai
// semua dibaca by one leaves the others' unread.
func TestNotificationList_ReadIsPerPerson(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	ids := w.seedA(t, 3)

	w.markRead(t, member(ani), ids[1])

	aniRead, budiRead := w.readOf(t, member(ani)), w.readOf(t, member(budi))
	if aniRead[ids[0]] || !aniRead[ids[1]] || aniRead[ids[2]] {
		t.Fatalf("ani reads %v, want only %d read", aniRead, ids[1])
	}

	for id, read := range budiRead {
		if read {
			t.Fatalf("budi reads %d as read — ani's read cleared it for him", id)
		}
	}

	w.markAll(t, member(budi))

	for id, read := range w.readOf(t, member(budi)) {
		if !read {
			t.Fatalf("budi's Tandai semua dibaca left %d unread", id)
		}
	}

	if aniRead = w.readOf(t, member(ani)); aniRead[ids[0]] || aniRead[ids[2]] {
		t.Fatalf("budi's mark-all cleared ani's: %v", aniRead)
	}
}

// A NEW MEMBER (the decision's ⚠ *member since*): the team's items from before they joined read as read; one from after
// is unread.
func TestNotificationList_BeforeJoiningReadsAsRead(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	ids := w.seedA(t, 4) // minutes 10, 20, 30, 40 — citra joined at minute 30

	read := w.readOf(t, member(citra))

	want := map[uint64]bool{ids[0]: true, ids[1]: true, ids[2]: false, ids[3]: false}
	for id, wantRead := range want {
		if read[id] != wantRead {
			t.Fatalf("citra reads %v, want %v (joined at minute 30 — an act AT her join is hers)", read, want)
		}
	}
}

// A NON-MEMBER (the decision's ⚠ line): Root acting inside the team and the admin team's monitor read every item as
// read — the same items, in the same order.
func TestNotificationList_ANonMemberReadsEverythingRead(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	ids := w.seedA(t, 3)

	for _, c := range []struct {
		who string
		ctx context.Context
	}{
		{"Root acting inside the warehouse", rootIn(warehouseA)},
		{"the admin team's monitor", monitor(warehouseA)},
	} {
		who := c.who
		res := w.list(t, c.ctx, 1, 20)

		if len(res.GetItems()) != 3 || res.GetPageInfo().GetTotalItems() != 3 || res.GetItems()[0].GetId() != ids[2] {
			t.Fatalf("%s lists %d items (total %d)", who, len(res.GetItems()), res.GetPageInfo().GetTotalItems())
		}

		for _, item := range res.GetItems() {
			if !item.GetRead() {
				t.Fatalf("%s reads %d as unread", who, item.GetId())
			}
		}
	}
}

// A membership read that fails fails the read — never a list that pretends every item is read.
func TestNotificationList_AFailedMembershipReadFails(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))
	w.seedA(t, 1)

	w.members.err = errPushDown

	_, err := w.svc.NotificationList(member(ani), connect.NewRequest(&notificationv1.NotificationListRequest{
		TeamId: warehouseA, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
	}))
	if err == nil {
		t.Fatal("the list answered with the memberships down")
	}

	_, err = w.svc.NotificationList(member(ani), connect.NewRequest(&notificationv1.NotificationListRequest{
		TeamId: warehouseA, Page: &commonv1.CommonPagination{Page: 1, Limit: 20}, UnreadOnly: true,
	}))
	if err == nil {
		t.Fatal("Belum dibaca answered with the memberships down")
	}
}

// listUnread is the Notifikasi page's *Belum dibaca*: one page of the caller's unread alone (`unread_only`).
func (w *world) listUnread(t *testing.T, ctx context.Context, page, limit uint32) *notificationv1.NotificationListResponse {
	t.Helper()

	res, err := w.svc.NotificationList(ctx, connect.NewRequest(&notificationv1.NotificationListRequest{
		TeamId: san_auth.GetScope(ctx), Page: &commonv1.CommonPagination{Page: page, Limit: limit}, UnreadOnly: true,
	}))
	if err != nil {
		t.Fatalf("NotificationList unread_only: %v", err)
	}

	return res.Msg
}

// unreadIDs is every id of a Belum dibaca page — each must be `read: false`.
func unreadIDs(t *testing.T, res *notificationv1.NotificationListResponse) []uint64 {
	t.Helper()

	ids := []uint64{}

	for _, item := range res.GetItems() {
		if item.GetRead() {
			t.Fatalf("Belum dibaca listed %d as read", item.GetId())
		}

		ids = append(ids, item.GetId())
	}

	return ids
}

func sameIDs(got, want []uint64) bool {
	if len(got) != len(want) {
		return false
	}

	for i := range want {
		if got[i] != want[i] {
			return false
		}
	}

	return true
}

// BELUM DIBACA (notifications-open-from-a-menu-item-and-their-page): `unread_only` pages the caller's unread alone —
// newest first, each `read: false`, its total the menu's figure. What they marked one by one, what their Tandai semua
// dibaca covers and what happened before they joined never appear; another member's reads leave theirs whole.
func TestNotificationList_UnreadOnly(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	ids := w.seedA(t, 5) // minutes 10, 20, 30, 40, 50 — citra joined at minute 30

	w.markRead(t, member(ani), ids[1])

	// Ani: every item but the one she marked, newest first, two to a page.
	want := []uint64{ids[4], ids[3], ids[2], ids[0]}

	var got []uint64

	for page := uint32(1); page <= 2; page++ {
		res := w.listUnread(t, member(ani), page, 2)

		if res.GetPageInfo().GetTotalItems() != 4 || res.GetPageInfo().GetTotalPage() != 2 || res.GetPageInfo().GetCurrentPage() != page {
			t.Fatalf("page %d info %+v, want 4 unread over 2 pages", page, res.GetPageInfo())
		}

		got = append(got, unreadIDs(t, res)...)
	}

	if !sameIDs(got, want) {
		t.Fatalf("ani's Belum dibaca %v, want %v (newest first, the marked one gone)", got, want)
	}

	// The page's total and the menu's figure are one number.
	if count := w.unread(t, member(ani)); count != 4 {
		t.Fatalf("ani's unread count %d, Belum dibaca's total 4", count)
	}

	// Budi: ani's read cleared nothing of his.
	if forBudi := unreadIDs(t, w.listUnread(t, member(budi), 1, 20)); !sameIDs(forBudi, []uint64{ids[4], ids[3], ids[2], ids[1], ids[0]}) {
		t.Fatalf("budi's Belum dibaca %v — ani's read reached it", forBudi)
	}

	// Citra: what happened before she joined is read for her — an act AT her join is hers.
	forCitra := w.listUnread(t, member(citra), 1, 20)
	if got := unreadIDs(t, forCitra); !sameIDs(got, []uint64{ids[4], ids[3], ids[2]}) || forCitra.GetPageInfo().GetTotalItems() != 3 {
		t.Fatalf("citra's Belum dibaca %v (total %d), want the three from minute 30 on", got, forCitra.GetPageInfo().GetTotalItems())
	}

	// Ani's Tandai semua dibaca: nothing left — an empty page, a total of 0, never an error.
	w.markAll(t, member(ani))

	empty := w.listUnread(t, member(ani), 1, 20)
	if len(empty.GetItems()) != 0 || empty.GetPageInfo().GetTotalItems() != 0 || empty.GetPageInfo().GetTotalPage() != 0 {
		t.Fatalf("after Tandai semua dibaca: %d items, %+v", len(empty.GetItems()), empty.GetPageInfo())
	}

	// An item numbered past her mark is unread — it alone.
	late := w.notify(t, restockTo("restock-created:60", warehouseA, 160, at(60)))[0]

	if after := unreadIDs(t, w.listUnread(t, member(ani), 1, 20)); !sameIDs(after, []uint64{late.ID}) {
		t.Fatalf("after a new item ani's Belum dibaca %v, want only %d", after, late.ID)
	}

	// Semua still lists every item, each read or unread for her.
	if all := w.list(t, member(ani), 1, 20); all.GetPageInfo().GetTotalItems() != 6 {
		t.Fatalf("Semua lists %d — unread_only must not change it", all.GetPageInfo().GetTotalItems())
	}
}

// A NON-MEMBER has nothing unread (the decision's ⚠ line: every item reads as read for them): Root acting inside the
// team and the admin team's monitor get an empty Belum dibaca, a total of 0.
func TestNotificationList_UnreadOnlyANonMemberHasNone(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	w.seedA(t, 3)

	for _, c := range []struct {
		who string
		ctx context.Context
	}{
		{"Root acting inside the warehouse", rootIn(warehouseA)},
		{"the admin team's monitor", monitor(warehouseA)},
	} {
		res := w.listUnread(t, c.ctx, 1, 20)

		if len(res.GetItems()) != 0 || res.GetPageInfo().GetTotalItems() != 0 || res.GetPageInfo().GetTotalPage() != 0 {
			t.Fatalf("%s: Belum dibaca lists %d items, %+v", c.who, len(res.GetItems()), res.GetPageInfo())
		}
	}
}
