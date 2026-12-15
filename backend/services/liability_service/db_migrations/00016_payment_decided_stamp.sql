-- +goose Up
-- WHO DECIDED A PAYMENT, AND WHEN — every decision, not only an acceptance (a-payment-opens-in-a-popup: the popup's
-- history names who accepted, rejected or cancelled a payment, and when). The STATUS says which act it was.
--
--   decided_by           the user who decided — the creditor accepting or rejecting, the payer cancelling. 0 while the
--                        payment waits.
--   decided_is_override  that person was Root or the Administrator acting inside a team they hold no role in
--                        (an-override-is-stamped-in-every-service), as recorded_is_override says of the record.
--   decided_at           when; NULL until decided.
--
-- ⚠ `confirmed_by` / `confirmed_is_override` / `confirmed_at` STAY THE ACCEPTANCE'S ALONE: an accept fills both sets, a
-- rejection or a cancellation only these — so "when was it agreed" never counts a refusal as an agreement.
ALTER TABLE liability_payments ADD COLUMN decided_by          BIGINT  NOT NULL DEFAULT 0;
ALTER TABLE liability_payments ADD COLUMN decided_is_override BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE liability_payments ADD COLUMN decided_at          TIMESTAMPTZ;

-- An ACCEPTED payment was always stamped — its acceptance's stamp is its decision's. A payment rejected or cancelled
-- before this column keeps 0 / FALSE / NULL: who and when were never recorded, so they are not guessed (its outcome
-- still shows, without a name). `confirmed` is the mapper's paymentConfirmed (liability_v1/mapper.go).
UPDATE liability_payments
   SET decided_by          = confirmed_by,
       decided_is_override = confirmed_is_override,
       decided_at          = confirmed_at
 WHERE status = 'confirmed';

-- +goose Down
ALTER TABLE liability_payments DROP COLUMN decided_at;
ALTER TABLE liability_payments DROP COLUMN decided_is_override;
ALTER TABLE liability_payments DROP COLUMN decided_by;
