package notification_v1

import (
	"context"
	"errors"
	"fmt"
	"time"

	"gorm.io/gorm"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_service_models"
)

// PushDataKey is the FCM data key a push's NotificationPush rides under, as protojson.
const PushDataKey = "push"

// pushTimeout bounds one notification's pushes. The push runs AFTER the write committed, inside the event's delivery:
// it never waits longer than this, and it is not cut short when the delivery's request is (a redelivery writes nothing
// and so pushes nothing — this is the item's one chance).
const pushTimeout = 20 * time.Second

// PushTeams is what a push needs from outside this service (the-notifications-are-pushed-through-fcm, *who gets a
// push*): the receiving team's members — memberships are user_service's — and its name now — team_service's. Answered
// in-process at the composition root.
type PushTeams interface {
	// TeamMembers answers the people holding any role in the team, each once.
	TeamMembers(ctx context.Context, teamID uint64) ([]uint64, error)
	// TeamName answers the team's name now; "" for a team that no longer exists.
	TeamName(ctx context.Context, teamID uint64) (string, error)
}

// PushMessage is ONE push to ONE device.
type PushMessage struct {
	DeviceID uint64
	UserID   uint64
	Token    string
	Platform notificationv1.NotificationDevicePlatform
	Push     *notificationv1.NotificationPush
}

// ErrDeadToken is a transport's answer for a token that will never receive again (FCM: unregistered, or a token of
// another Firebase project) — its device is deleted at once (*devices*: a token FCM reports dead is deleted).
var ErrDeadToken = errors.New("the device's token is dead")

// PushTransport delivers pushes: FCM (FcmPushTransport) in a deploy that names its Firebase project, the fake
// (FakePushTransport) in dev and e2e. It answers ONE error per message, in order — nil: sent; wrapping ErrDeadToken: the
// token is dead; anything else: this push failed.
type PushTransport interface {
	Push(ctx context.Context, messages []PushMessage) []error
}

// PushSender is the Sender behind Notify (the-notifications-are-pushed-through-fcm): one written notification goes to
// every device of every member of the receiving team who has push on — a person in several teams hears from each, the
// push naming the team.
type PushSender struct {
	db        *gorm.DB
	teams     PushTeams
	transport PushTransport
}

func NewPushSender(db *gorm.DB, teams PushTeams, transport PushTransport) Sender {
	return &PushSender{db: db, teams: teams, transport: transport}
}

// The push's statements.
const (
	// pushDevicesSQL is the devices the push goes to: the members' tokens, minus every person whose switch is off.
	pushDevicesSQL = `SELECT d.id, d.user_id, d.token, d.platform FROM notification_devices d
		WHERE d.user_id IN ?
		AND NOT EXISTS (SELECT 1 FROM notification_push_settings s WHERE s.user_id = d.user_id AND NOT s.push_on)
		ORDER BY d.id`

	// deadDevicesSQL deletes the devices whose token FCM reported dead.
	deadDevicesSQL = `DELETE FROM notification_devices WHERE id IN ?`
)

// Send pushes one written notification. The members and their devices are read once, when the push starts: a member
// removed while it runs may still get this one push, never a later one. An error — the push service down, a failed
// push — is answered after every push was tried; Notify logs it and the notification stays saved.
func (p *PushSender) Send(ctx context.Context, n *notification_service_models.Notification) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), pushTimeout)
	defer cancel()

	members, err := p.teams.TeamMembers(ctx, n.TeamID)
	if err != nil {
		return fmt.Errorf("reading the team's members: %w", err)
	}

	if len(members) == 0 {
		return nil
	}

	var devices []notification_service_models.NotificationDevice

	err = p.db.
		WithContext(ctx).
		Raw(pushDevicesSQL, members).
		Scan(&devices).
		Error
	if err != nil {
		return fmt.Errorf("reading the members' devices: %w", err)
	}

	if len(devices) == 0 {
		return nil
	}

	teamName, err := p.teams.TeamName(ctx, n.TeamID)
	if err != nil {
		return fmt.Errorf("reading the team's name: %w", err)
	}

	push := pushOf(n, teamName)

	messages := make([]PushMessage, 0, len(devices))
	for i := range devices {
		device := &devices[i]
		messages = append(messages, PushMessage{
			DeviceID: device.ID,
			UserID:   device.UserID,
			Token:    device.Token,
			Platform: notificationv1.NotificationDevicePlatform(device.Platform),
			Push:     push,
		})
	}

	results := p.transport.Push(ctx, messages)

	dead := []uint64{}
	failed := []error{}

	for i, result := range results {
		switch {
		case result == nil:
		case errors.Is(result, ErrDeadToken):
			dead = append(dead, messages[i].DeviceID)
		default:
			failed = append(failed, result)
		}
	}

	if len(dead) > 0 {
		err = p.db.
			WithContext(ctx).
			Exec(deadDevicesSQL, dead).
			Error
		if err != nil {
			failed = append(failed, fmt.Errorf("deleting %d dead devices: %w", len(dead), err))
		}
	}

	if len(failed) > 0 {
		return fmt.Errorf("%d of %d pushes failed: %w", len(failed), len(messages), errors.Join(failed...))
	}

	return nil
}

// pushOf is what every device is sent for one notification: the receiving team, and the item as the list shows it —
// unread.
func pushOf(n *notification_service_models.Notification, teamName string) *notificationv1.NotificationPush {
	return &notificationv1.NotificationPush{
		TeamId:   n.TeamID,
		TeamName: teamName,
		Notification: itemToProto(&itemRow{
			ID:            n.ID,
			Kind:          n.Kind,
			RecordID:      n.RecordID,
			ActorTeamID:   n.ActorTeamID,
			ActorTeamName: n.ActorTeamName,
			OtherTeamID:   n.OtherTeamID,
			OtherTeamName: n.OtherTeamName,
			OccurredAt:    n.OccurredAt,
		}),
	}
}
