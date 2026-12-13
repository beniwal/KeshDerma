-- The four "one live …" rules. MySQL 8 would take these as functional unique indexes, but MariaDB
-- has none, so each expression is a hidden (INVISIBLE) virtual column with a unique index. The
-- expression is null when the rule doesn't apply, and nulls never clash. Drizzle doesn't know these
-- columns (they are not in schema.ts), so the app never reads or writes them, and SELECT * skips them.

-- One invoice per payment and one credit note per refund, even if a webhook is replayed.
ALTER TABLE `invoices`
	ADD COLUMN `live_invoice_payment_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin
		AS (case when `kind` = 'invoice' then `payment_id` end) VIRTUAL INVISIBLE,
	ADD COLUMN `live_credit_note_refund_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin
		AS (case when `kind` = 'credit_note' then `refund_id` end) VIRTUAL INVISIBLE,
	ADD CONSTRAINT `invoices_one_per_payment` UNIQUE(`live_invoice_payment_id`),
	ADD CONSTRAINT `invoices_one_per_refund` UNIQUE(`live_credit_note_refund_id`);
--> statement-breakpoint
-- One live session per app install, and a push token belongs to one live session.
ALTER TABLE `app_sessions`
	ADD COLUMN `live_install_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
		AS (case when `revoked_at` is null then `install_id` end) VIRTUAL INVISIBLE,
	ADD COLUMN `live_push_token` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
		AS (case when `revoked_at` is null then `push_token` end) VIRTUAL INVISIBLE,
	ADD CONSTRAINT `app_sessions_install_live` UNIQUE(`app`, `live_install_id`),
	ADD CONSTRAINT `app_sessions_push_token_live` UNIQUE(`live_push_token`);
