CREATE TABLE `api_idempotency` (
	`subject` text NOT NULL,
	`key` text NOT NULL,
	`request_hash` text NOT NULL,
	`status` integer,
	`response` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	PRIMARY KEY(`subject`, `key`)
);
--> statement-breakpoint
CREATE INDEX `api_idempotency_created_idx` ON `api_idempotency` (`created_at`);--> statement-breakpoint
CREATE TABLE `app_sessions` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`subject_type` text NOT NULL,
	`user_id` text,
	`patient_id` text,
	`aal` text DEFAULT 'aal1' NOT NULL,
	`refresh_hash` text NOT NULL,
	`prev_refresh_hash` text,
	`refreshed_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`app` text NOT NULL,
	`install_id` text NOT NULL,
	`device_name` text,
	`platform` text NOT NULL,
	`app_version` text,
	`push_token` text,
	`push_enabled` integer DEFAULT true NOT NULL,
	`push_prefs` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`last_used_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`expires_at` text NOT NULL,
	`revoked_at` text,
	`revoked_reason` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "app_sessions_subject" CHECK(("app_sessions"."subject_type" = 'staff' and "app_sessions"."user_id" is not null and "app_sessions"."patient_id" is null) or ("app_sessions"."subject_type" = 'patient' and "app_sessions"."patient_id" is not null and "app_sessions"."user_id" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `app_sessions_refresh_hash_unique` ON `app_sessions` (`refresh_hash`);--> statement-breakpoint
CREATE INDEX `app_sessions_user_idx` ON `app_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `app_sessions_patient_idx` ON `app_sessions` (`patient_id`);--> statement-breakpoint
CREATE INDEX `app_sessions_prev_refresh_idx` ON `app_sessions` (`prev_refresh_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `app_sessions_install_live` ON `app_sessions` (`app`,`install_id`) WHERE "app_sessions"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX `app_sessions_push_token_live` ON `app_sessions` (`push_token`) WHERE "app_sessions"."revoked_at" is null;