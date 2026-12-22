package main

import (
	"context"
	"fmt"
	"io"
	"os"

	"cloud.google.com/go/pubsub/v2"
	"github.com/urfave/cli/v3"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
)

// The Pub/Sub provisioning commands.
//
// These are a DEVELOPER'S TOOL (setup-functions-are-a-developer-tool). No service checks its topics or
// subscriptions at startup (services-do-not-verify-setup-at-boot), so nothing exists until somebody
// runs this — which is the trade: a service needs no admin permissions in production, and a route
// whose subscription nobody created receives nothing and says nothing.
//
// It lives in `san` rather than in the server for the same reason `migrate` does: it acts on real
// infrastructure, at a moment a person chooses (HARD RULE 3b).
//
//	go run ./tools/san pubsub ensure --project warehouse-dev --emulator
//	go run ./tools/san pubsub redrive --project warehouse-dev --topic order-placed --emulator
//	go run ./tools/san pubsub --project warehouse-dev --emulator releases list
//	go run ./tools/san pubsub --project warehouse-e2e-w1 --emulator drop-backlog   (pubsub_backlog.go — emulator only)
func pubsubCommand() *cli.Command {
	return &cli.Command{
		Name:  "pubsub",
		Usage: "create and update the event topics and subscriptions",
		Flags: []cli.Flag{
			&cli.StringFlag{
				Name:     "project",
				Usage:    "the GCP project id (or any stable id, against the emulator)",
				Required: true,
			},
			&cli.BoolFlag{
				Name:  "emulator",
				Usage: "talk to the local emulator (PUBSUB_EMULATOR_HOST, default localhost:8085)",
			},
		},
		Commands: []*cli.Command{
			pubsubEnsureCommand(),
			pubsubRedriveCommand(),
			pubsubReleasesCommand(),
			pubsubDropBacklogCommand(),
		},
	}
}

// pubsubEnsureCommand is the one-command path for a fresh broker.
//
// It ENSURES rather than creates: run it as often as you like. What is missing is created with every
// safe default built in, what may change is updated, and what Pub/Sub cannot change is REFUSED by name
// — never deleted (setup-ensures-safe-defaults-never-deletes).
func pubsubEnsureCommand() *cli.Command {
	return &cli.Command{
		Name:  "ensure",
		Usage: "make every declared topic and subscription exist, with the safe defaults",
		Flags: []cli.Flag{
			&cli.StringFlag{
				Name: "push-base-url",
				Usage: "base URL for PUSH subscriptions, e.g. https://api.example.com. " +
					"Omit for pull subscriptions",
			},
			&cli.IntFlag{
				Name: "project-number",
				Usage: "the numeric project id, which names the Pub/Sub service agent the dead-letter " +
					"grants go to. Omit against the emulator, which has no IAM",
			},
			&cli.BoolFlag{
				Name:  "topics-only",
				Usage: "create the topics, their DLQs and the triage subscriptions, and stop there",
			},
		},
		Action: func(ctx context.Context, cmd *cli.Command) error {
			project := cmd.String("project")

			client, err := pubsubClient(ctx, cmd, project)
			if err != nil {
				return err
			}

			defer func() { _ = client.Close() }()

			return ensureEvents(ctx, os.Stdout, client, eventSetup{
				project:       project,
				pushBaseURL:   cmd.String("push-base-url"),
				projectNumber: int64(cmd.Int("project-number")),
				topicsOnly:    cmd.Bool("topics-only"),
			})
		},
	}
}

// eventSetup is what `pubsub ensure` is asked to make. The zero value past the project is the
// emulator's: pull subscriptions, no IAM, topics and subscriptions both.
type eventSetup struct {
	project       string
	pushBaseURL   string
	projectNumber int64
	topicsOnly    bool
}

// ensureEvents is `pubsub ensure` — shared with `dev run` and `dev setup`, so the dev stack cannot make
// a different set of topics from the one the command makes.
func ensureEvents(ctx context.Context, out io.Writer, client *pubsub.Client, setup eventSetup) error {
	topics, err := event_source.DeclaredTopics()
	if err != nil {
		return err
	}

	fmt.Fprintf(out, "project %s — %d topics declared by the proto:\n", setup.project, len(topics))

	for _, topic := range topics {
		fmt.Fprintf(out, "  %s  (+ %s.dlq, %s.dlq.triage)\n", topic, topic, topic)
	}

	err = event_source.InitializeTopic(ctx, client, event_source.TopicOptions{ProjectID: setup.project})
	if err != nil {
		return err
	}

	fmt.Fprintln(out, "topics ensured")

	if setup.topicsOnly {
		return nil
	}

	subs := declaredSubscriptions()

	err = event_source.InitializeSubscriber(ctx, client, subs, event_source.SubscriberOptions{
		ProjectID:     setup.project,
		PushBaseURL:   setup.pushBaseURL,
		ProjectNumber: setup.projectNumber,
	})
	if err != nil {
		return err
	}

	for _, sub := range subs {
		fmt.Fprintf(out, "  %s on %s\n", sub.ID, sub.Topic)
	}

	fmt.Fprintln(out, "subscriptions ensured")

	// Reported, never deleted. One is usually a consumer somebody else owns, or a rename
	// mid-flight — and deleting it would discard everything undelivered on it, silently.
	extra, err := event_source.UndeclaredSubscriptions(ctx, client, subs, setup.project)
	if err != nil {
		return err
	}

	for _, name := range extra {
		fmt.Fprintf(out, "⚠ not declared here, left alone: %s\n", name)
	}

	return nil
}

// pubsubRedriveCommand brings dead-lettered events back.
//
// ⚠ RUN IT ONCE THE CAUSE IS FIXED, never on a schedule: a message that still fails would loop back
// into the DLQ and out again forever. It is safe to run twice — every consumer claims on event_id, so
// anything that did get through is a duplicate the second time.
func pubsubRedriveCommand() *cli.Command {
	return &cli.Command{
		Name:  "redrive",
		Usage: "re-publish every message sitting in <topic>.dlq back to <topic>",
		Flags: []cli.Flag{
			&cli.StringFlag{
				Name:     "topic",
				Usage:    "the SOURCE topic, not the .dlq",
				Required: true,
			},
		},
		Action: func(ctx context.Context, cmd *cli.Command) error {
			project := cmd.String("project")
			topic := cmd.String("topic")

			client, err := pubsubClient(ctx, cmd, project)
			if err != nil {
				return err
			}

			defer func() { _ = client.Close() }()

			fmt.Printf("redriving %s.dlq → %s (stops after 15s of quiet)\n", topic, topic)

			err = event_source.Redrive(ctx, client, topic)
			if err != nil {
				return err
			}

			fmt.Println("redrive finished")

			return nil
		},
	}
}

// declaredSubscriptions is every subscription this repo's services declare.
//
// Listed here rather than discovered, because a service's subscriptions are a DEPLOYMENT decision, not
// a property of its code: the same handler is a push route in one environment and a pull worker in
// another. Each entry mirrors the constants the owning service declares beside its handler.
//
// ⚠ EVERY ONE CARRIES A FILTER on event_type, and that is load-bearing rather than tidy. The envelope's
// oneof is required (the-event-oneof-is-required), so a variant a consumer has not regenerated arrives
// as a RECORDED REJECTION — noise on every message of a new kind. The filter stops it arriving at all,
// and a subscription's filter is IMMUTABLE, so it has to be right the first time.
func declaredSubscriptions() []event_source.Subscription {
	return []event_source.Subscription{
		{
			ID:     "liability-order-placed",
			Topic:  "order-placed",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderPlaced"`,
		},
		{
			ID:     "liability-order-cancelled",
			Topic:  "order-cancelled",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderCancelled"`,
		},
		// settlement_service's order account — mirrors settlement_service.OrderPlacedSubscription and
		// OrderCancelledSubscription (settlement-opens-the-sale-from-the-order-event). The SAME topics as
		// liability's, their OWN subscriptions.
		{
			ID:     "settlement-order-placed",
			Topic:  "order-placed",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderPlaced"`,
		},
		{
			ID:     "settlement-order-cancelled",
			Topic:  "order-cancelled",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderCancelled"`,
		},
		// settlement_service's fold — mirrors settlement_service.FoldSubscription. Its replay SEEKS this
		// subscription, reaching back as far as the topic's 31-day retention.
		{
			ID:     "settlement-fold",
			Topic:  "settlement-log-posted",
			Filter: `attributes.event_type = "warehouse.events.v1.SettlementLogPosted"`,
		},
		// supplier_service's fold — mirrors supplier_service.FoldSubscription. A supplier's figures, folded from the
		// restock's accept (the-report-is-processed-like-settlement); its replay SEEKS this subscription.
		{
			ID:     "supplier-fold",
			Topic:  "restock-accepted",
			Filter: `attributes.event_type = "warehouse.events.v1.RestockAccepted"`,
		},
		// supplier_service's fold, from a received-count correction — mirrors supplier_service.CountCorrectedSubscription
		// (a-received-count-correction-counts-on-its-own-day). The same handler as supplier-fold; the replay seeks both.
		{
			ID:     "supplier-count-corrected",
			Topic:  "restock-received-count-corrected",
			Filter: `attributes.event_type = "warehouse.events.v1.RestockReceivedCountCorrected"`,
		},
		// liability_service's courier charge — mirrors liability_service.RestockAcceptedSubscription. The SAME topic as
		// supplier's fold, its OWN subscription (balance-posts-the-couriers-debt-from-the-event).
		{
			ID:     "liability-restock-accepted",
			Topic:  "restock-accepted",
			Filter: `attributes.event_type = "warehouse.events.v1.RestockAccepted"`,
		},
		// selling_service's shop-access listener — mirrors selling_service.MemberRemovedSubscription
		// (removing-a-member-drops-their-shop-access).
		{
			ID:     "selling-member-removed",
			Topic:  "member-removed",
			Filter: `attributes.event_type = "warehouse.events.v1.MemberRemoved"`,
		},
		// selling_service's order metrics fold — mirrors selling_service.OrderFold*Subscription. One per topic, all to
		// the one fold (a-report-is-fed-by-events-only-for-now); the order-placed and order-cancelled topics are the SAME
		// as liability's and settlement's, each its OWN subscription.
		{
			ID:     "selling-order-fold-placed",
			Topic:  "order-placed",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderPlaced"`,
		},
		{
			ID:     "selling-order-fold-cancelled",
			Topic:  "order-cancelled",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderCancelled"`,
		},
		{
			ID:     "selling-order-fold-moved",
			Topic:  "order-status-changed",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderStatusChanged"`,
		},
		// Return Arrived — the return accept's own event (the-accept-is-the-status-return-completed).
		{
			ID:     "selling-order-fold-return-accepted",
			Topic:  "order-return-accepted",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderReturnAccepted"`,
		},
		// A fix of an order's shop, counted on the day of the fix (an-orders-shop-is-fixed-and-counted-on-the-day) — the
		// same fold; mirrors selling_service.OrderFoldShopChangedSubscription.
		{
			ID:     "selling-order-fold-shop-changed",
			Topic:  "order-shop-changed",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderShopChanged"`,
		},
		// settlement_service moves the fixed order's account to its new shop — mirrors
		// settlement_service.OrderShopChangedSubscription. The SAME topic as selling's fold, its OWN subscription.
		{
			ID:     "settlement-order-shop-changed",
			Topic:  "order-shop-changed",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderShopChanged"`,
		},
		// liability_service's courier charge at a RETURN — mirrors liability_service.OrderReturnAcceptedSubscription. The
		// SAME topic as selling's fold, its OWN subscription (a-return-may-carry-the-couriers-ask).
		{
			ID:     "liability-order-return-accepted",
			Topic:  "order-return-accepted",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderReturnAccepted"`,
		},
		// financial_account_service's withdrawal listener — mirrors financial_account_service.WithdrawalSubscription.
		// The SAME topic as settlement's fold, its OWN subscription: each consumer keeps its own delivery state.
		{
			ID:     "financial-account-withdrawal",
			Topic:  "settlement-log-posted",
			Filter: `attributes.event_type = "warehouse.events.v1.SettlementLogPosted"`,
		},
		// financial_account_service's team-payment listener — mirrors financial_account_service.TeamPaymentSubscription
		// (a-team-payment-posts-on-accept). liability's acceptance, out of the payer's account and into the creditor's.
		{
			ID:     "financial-account-team-payment",
			Topic:  "liability-payment-accepted",
			Filter: `attributes.event_type = "warehouse.events.v1.LiabilityPaymentAccepted"`,
		},
		// financial_account_service's restock-payment listener — mirrors financial_account_service.Restock*Subscription
		// (a-created-restock-tells-the-financial-account, a-restock-names-its-paying-account). One per topic, all three
		// to the one listener: the payment out at create, the difference or the move on an edit, the refund on cancel.
		{
			ID:     "financial-account-restock-created",
			Topic:  "restock-created",
			Filter: `attributes.event_type = "warehouse.events.v1.RestockCreated"`,
		},
		{
			ID:     "financial-account-restock-updated",
			Topic:  "restock-updated",
			Filter: `attributes.event_type = "warehouse.events.v1.RestockUpdated"`,
		},
		{
			ID:     "financial-account-restock-cancelled",
			Topic:  "restock-cancelled",
			Filter: `attributes.event_type = "warehouse.events.v1.RestockCancelled"`,
		},
		// A REFUND resolution's money back into its account (backlog #101) — mirrors
		// financial_account_service.RestockRefundedSubscription, the restock listener's fourth.
		{
			ID:     "financial-account-restock-refunded",
			Topic:  "restock-refunded",
			Filter: `attributes.event_type = "warehouse.events.v1.RestockRefunded"`,
		},
		// financial_account_service's expense-payment listener — mirrors financial_account_service.Expense*Subscription
		// (an-expense-must-name-the-account-that-paid, a-correction-follows-the-expenses-account): the expense out of the
		// account that paid, `ads_expense` or `expense`, and each correction's signed difference on that same account.
		{
			ID:     "financial-account-expense-created",
			Topic:  "expense-created",
			Filter: `attributes.event_type = "warehouse.events.v1.ExpenseCreated"`,
		},
		{
			ID:     "financial-account-expense-adjusted",
			Topic:  "expense-adjusted",
			Filter: `attributes.event_type = "warehouse.events.v1.ExpenseAdjusted"`,
		},
		// expense_service's capital listener — mirrors expense_service.CapitalRecordedSubscription
		// (prive-and-deposit-on-pengeluaran-are-the-accounts-capital): a selling team's Setor / Tarik Modal made on the
		// account page recorded on Biaya as the same one record, Setoran modal / Prive; a warehouse team's dropped.
		{
			ID:     "expense-financial-account-capital-recorded",
			Topic:  "financial-account-capital-recorded",
			Filter: `attributes.event_type = "warehouse.events.v1.FinancialAccountCapitalRecorded"`,
		},
		// liability_service's courier charge at a TRANSFER's door — mirrors
		// liability_service.WarehouseTransferAcceptedSubscription (balance-posts-the-transfers-on-site-debt-from-the-event,
		// a-transfer-charge-is-a-transfer-fee): the selling team owes the receiving warehouse, a `transfer_fee`.
		{
			ID:     "liability-warehouse-transfer-accepted",
			Topic:  "warehouse-transfer-accepted",
			Filter: `attributes.event_type = "warehouse.events.v1.WarehouseTransferAccepted"`,
		},
		// financial_account_service's transfer-shipping listener — mirrors
		// financial_account_service.WarehouseTransfer*Subscription (the-shipping-expense-reaches-the-account-by-event,
		// a-transfers-shipping-posts-as-an-expense): the shipping cost out of the paying account as `expense`, the
		// difference or the move on an edit, the refund on cancel.
		{
			ID:     "financial-account-warehouse-transfer-created",
			Topic:  "warehouse-transfer-created",
			Filter: `attributes.event_type = "warehouse.events.v1.WarehouseTransferCreated"`,
		},
		{
			ID:     "financial-account-warehouse-transfer-updated",
			Topic:  "warehouse-transfer-updated",
			Filter: `attributes.event_type = "warehouse.events.v1.WarehouseTransferUpdated"`,
		},
		{
			ID:     "financial-account-warehouse-transfer-cancelled",
			Topic:  "warehouse-transfer-cancelled",
			Filter: `attributes.event_type = "warehouse.events.v1.WarehouseTransferCancelled"`,
		},
		// financial_account_service's custom-shipment courier listener — mirrors
		// financial_account_service.CustomShipment*Subscription (the-courier-is-paid-by-the-team-or-by-the-warehouse,
		// *Kami bayar*): the team's courier cost out of its account as `expense`, the difference or the move on an edit,
		// the refund on cancel — as a transfer's shipping.
		{
			ID:     "financial-account-custom-shipment-created",
			Topic:  "custom-shipment-created",
			Filter: `attributes.event_type = "warehouse.events.v1.CustomShipmentCreated"`,
		},
		{
			ID:     "financial-account-custom-shipment-cost-updated",
			Topic:  "custom-shipment-cost-updated",
			Filter: `attributes.event_type = "warehouse.events.v1.CustomShipmentCostUpdated"`,
		},
		{
			ID:     "financial-account-custom-shipment-cancelled",
			Topic:  "custom-shipment-cancelled",
			Filter: `attributes.event_type = "warehouse.events.v1.CustomShipmentCancelled"`,
		},
		// liability_service's courier charge at a CUSTOM SHIPMENT's handover — mirrors
		// liability_service.CustomShipmentHandedOverSubscription (*Gudang bayar*): the selling team owes the warehouse it
		// shipped from what it paid the courier, a `custom_shipment_fee`.
		{
			ID:     "liability-custom-shipment-handed-over",
			Topic:  "custom-shipment-handed-over",
			Filter: `attributes.event_type = "warehouse.events.v1.CustomShipmentHandedOver"`,
		},
		// liability_service.CustomShipmentReceivedSubscription (backlog #101): an inbound parcel's courier charge at the door,
		// final at its Terima — the selling team owes the warehouse it came to, a `custom_shipment_fee`.
		{
			ID:     "liability-custom-shipment-received",
			Topic:  "custom-shipment-received",
			Filter: `attributes.event_type = "warehouse.events.v1.CustomShipmentReceived"`,
		},
		// inventory_service's compensation listener — mirrors inventory_service.InventoryTxCancelSubscription
		// (the-compensation-event-is-inventory-tx-cancel, inventory-tx-cancel-is-an-order-event): the take of an order
		// create that failed after it is released by its key. Its only subscriber. Its dead-letter is what catches a
		// cancel that kept meeting a stock count past the retry limit (a-cancel-still-meets-the-count-first).
		{
			ID:     "inventory-tx-cancel",
			Topic:  "inventory-tx-cancel",
			Filter: `attributes.event_type = "warehouse.events.v1.InventoryTxCancel"`,
		},
		// inventory_service's cancelled-order listener — mirrors inventory_service.InventoryOrderCancelledSubscription
		// (inventory-returns-stock-on-order-cancelled): the cancelled order's take released by its key. Its dead-letter
		// catches a release that kept meeting a stock count past the retry limit (a-cancel-still-meets-the-count-first).
		{
			ID:     "inventory-order-cancelled",
			Topic:  "order-cancelled",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderCancelled"`,
		},
		// inventory_service's returns on the way — mirrors inventory_service.InventoryOrderMovedSubscription
		// (analytic-gains-an-assets-category): a move into `return` marks one, `return → lost` ends it, every other move
		// is acknowledged and writes nothing. The SAME topic as selling's fold, its OWN subscription.
		{
			ID:     "inventory-order-moved",
			Topic:  "order-status-changed",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderStatusChanged"`,
		},
		// ...and its end by the accept — mirrors inventory_service.InventoryOrderReturnAcceptedSubscription. The SAME topic
		// as selling's fold and liability's courier charge, its OWN subscription.
		{
			ID:     "inventory-order-return-accepted",
			Topic:  "order-return-accepted",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderReturnAccepted"`,
		},
		// supplier_service's sales fold — mirrors supplier_service.SalesPlacedSubscription and SalesCancelledSubscription
		// (penjualan-is-the-selling-value-on-the-order-day): Penjualan added on the order's day, taken back on the cancel's.
		{
			ID:     "supplier-order-placed",
			Topic:  "order-placed",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderPlaced"`,
		},
		{
			ID:     "supplier-order-cancelled",
			Topic:  "order-cancelled",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderCancelled"`,
		},
		// notification_service's feeds — mirrors notification_service.*Subscription (push_handler.go,
		// the-bell-is-a-teams-notification-feed, its ⚠ topic → team table): ONE per notifying topic, all to the one
		// handler, which writes an item for each team another team's act concerns. The SAME topics as the ledgers' and the
		// folds', each its OWN subscription. The decision's 14 *not notified* topics get none (pubsub_notification_test.go).
		{
			ID:     "notification-restock-created",
			Topic:  "restock-created",
			Filter: `attributes.event_type = "warehouse.events.v1.RestockCreated"`,
		},
		{
			ID:     "notification-restock-cancelled",
			Topic:  "restock-cancelled",
			Filter: `attributes.event_type = "warehouse.events.v1.RestockCancelled"`,
		},
		{
			ID:     "notification-restock-accepted",
			Topic:  "restock-accepted",
			Filter: `attributes.event_type = "warehouse.events.v1.RestockAccepted"`,
		},
		{
			ID:     "notification-restock-received-count-corrected",
			Topic:  "restock-received-count-corrected",
			Filter: `attributes.event_type = "warehouse.events.v1.RestockReceivedCountCorrected"`,
		},
		{
			ID:     "notification-warehouse-transfer-created",
			Topic:  "warehouse-transfer-created",
			Filter: `attributes.event_type = "warehouse.events.v1.WarehouseTransferCreated"`,
		},
		{
			ID:     "notification-warehouse-transfer-cancelled",
			Topic:  "warehouse-transfer-cancelled",
			Filter: `attributes.event_type = "warehouse.events.v1.WarehouseTransferCancelled"`,
		},
		{
			ID:     "notification-warehouse-transfer-accepted",
			Topic:  "warehouse-transfer-accepted",
			Filter: `attributes.event_type = "warehouse.events.v1.WarehouseTransferAccepted"`,
		},
		{
			ID:     "notification-custom-shipment-created",
			Topic:  "custom-shipment-created",
			Filter: `attributes.event_type = "warehouse.events.v1.CustomShipmentCreated"`,
		},
		{
			ID:     "notification-custom-shipment-cancelled",
			Topic:  "custom-shipment-cancelled",
			Filter: `attributes.event_type = "warehouse.events.v1.CustomShipmentCancelled"`,
		},
		{
			ID:     "notification-custom-shipment-handed-over",
			Topic:  "custom-shipment-handed-over",
			Filter: `attributes.event_type = "warehouse.events.v1.CustomShipmentHandedOver"`,
		},
		{
			ID:     "notification-custom-shipment-received",
			Topic:  "custom-shipment-received",
			Filter: `attributes.event_type = "warehouse.events.v1.CustomShipmentReceived"`,
		},
		{
			ID:     "notification-order-return-accepted",
			Topic:  "order-return-accepted",
			Filter: `attributes.event_type = "warehouse.events.v1.OrderReturnAccepted"`,
		},
		{
			ID:     "notification-liability-payment-accepted",
			Topic:  "liability-payment-accepted",
			Filter: `attributes.event_type = "warehouse.events.v1.LiabilityPaymentAccepted"`,
		},
	}
}

// pubsubClient connects to the emulator or to real Pub/Sub.
//
// Against a real project the client uses application default credentials, exactly as the server does —
// there is no separate admin credential to configure, and no service account file to leave lying
// around a laptop.
func pubsubClient(ctx context.Context, cmd *cli.Command, project string) (*pubsub.Client, error) {
	if cmd.Bool("emulator") {
		return event_source.NewPubsubEmulator(ctx, project)
	}

	return pubsub.NewClient(ctx, project)
}
