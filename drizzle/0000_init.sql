CREATE TABLE `api_idempotency` (
	`subject` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`key` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`request_hash` varchar(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`status` int,
	`response` longtext,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `api_idempotency_subject_key_pk` PRIMARY KEY(`subject`,`key`)
);
--> statement-breakpoint
CREATE TABLE `app_sessions` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`subject_type` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`user_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`patient_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`aal` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'aal1',
	`refresh_hash` varchar(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`prev_refresh_hash` varchar(128) CHARACTER SET ascii COLLATE ascii_bin,
	`refreshed_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`app` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`install_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`device_name` text,
	`platform` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`app_version` text,
	`push_token` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin,
	`push_enabled` boolean NOT NULL DEFAULT true,
	`push_prefs` longtext NOT NULL DEFAULT ('{}'),
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`last_used_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`expires_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`revoked_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`revoked_reason` text,
	CONSTRAINT `app_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `app_sessions_refresh_hash_unique` UNIQUE(`refresh_hash`),
	CONSTRAINT `app_sessions_install_live` UNIQUE(`app`,(case when revoked_at is null then install_id end)),
	CONSTRAINT `app_sessions_push_token_live` UNIQUE((case when revoked_at is null then push_token end))
);
--> statement-breakpoint
CREATE TABLE `appointments` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`ref` varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (upper(hex(random_bytes(4)))),
	`doctor_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`service_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`patient_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`mode` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'in_clinic',
	`start_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`end_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`block_end` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`status` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'held',
	`hold_expires_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`source` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'online',
	`payment_mode` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'at_clinic',
	`fee_paise` int NOT NULL DEFAULT 0,
	`concern` text,
	`previous_treatment` text,
	`intake_photos` longtext NOT NULL DEFAULT ('[]'),
	`internal_notes` text,
	`manage_token_hash` varchar(128) CHARACTER SET ascii COLLATE ascii_bin,
	`google_event_id` text,
	`reminder_24h_sent_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`reminder_2h_sent_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`feedback_requested_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`rescheduled_from` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`arrived_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`completed_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`cancelled_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`cancelled_by` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`cancel_reason` text,
	`locale` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'en',
	`created_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `appointments_id` PRIMARY KEY(`id`),
	CONSTRAINT `appointments_ref_unique` UNIQUE(`ref`),
	CONSTRAINT `appointments_manage_token_hash_unique` UNIQUE(`manage_token_hash`),
	CONSTRAINT `appointments_order` CHECK(`appointments`.`end_at` > `appointments`.`start_at` and `appointments`.`block_end` >= `appointments`.`end_at`)
);
--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actor_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`actor_email` text,
	`action` text NOT NULL,
	`entity` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`entity_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin,
	`before` longtext,
	`after` longtext,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `audit_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `auth_tokens` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`user_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`purpose` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`token_hash` varchar(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`expires_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`used_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `auth_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `auth_tokens_token_hash_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `availability_rules` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`doctor_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`weekday` int NOT NULL,
	`start_time` varchar(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`end_time` varchar(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`slot_minutes` int NOT NULL DEFAULT 20,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `availability_rules_id` PRIMARY KEY(`id`),
	CONSTRAINT `availability_rules_order` CHECK(`availability_rules`.`end_time` > `availability_rules`.`start_time`),
	CONSTRAINT `availability_rules_limits` CHECK(`availability_rules`.`weekday` between 0 and 6 and `availability_rules`.`slot_minutes` between 5 and 240)
);
--> statement-breakpoint
CREATE TABLE `blog_categories` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`slug` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`name` longtext NOT NULL,
	`description` longtext,
	`brand` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'both',
	`sort` int NOT NULL DEFAULT 0,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `blog_categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `blog_categories_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `blog_categories_slug` CHECK(regexp_like(`blog_categories`.`slug`, '^[a-z0-9]+(-[a-z0-9]+)*$', 'c'))
);
--> statement-breakpoint
CREATE TABLE `blog_post_categories` (
	`post_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`category_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	CONSTRAINT `blog_post_categories_post_id_category_id_pk` PRIMARY KEY(`post_id`,`category_id`)
);
--> statement-breakpoint
CREATE TABLE `blog_posts` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`slug` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`locale` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`translation_group` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`title` text NOT NULL,
	`excerpt` text,
	`cover_image` text,
	`cover_alt` text,
	`content` longtext,
	`content_html` longtext,
	`content_text` longtext,
	`toc` longtext NOT NULL DEFAULT ('[]'),
	`faqs` longtext NOT NULL DEFAULT ('[]'),
	`reading_minutes` int NOT NULL DEFAULT 1,
	`author_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`reviewed_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`reviewed_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`status` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'draft',
	`published_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`seo_title` text,
	`seo_description` text,
	`seo_keywords` text,
	`tags` longtext NOT NULL DEFAULT ('[]'),
	`created_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `blog_posts_id` PRIMARY KEY(`id`),
	CONSTRAINT `blog_posts_slug_locale` UNIQUE(`slug`,`locale`),
	CONSTRAINT `blog_posts_slug` CHECK(regexp_like(`blog_posts`.`slug`, '^[a-z0-9]+(-[a-z0-9]+)*$', 'c'))
);
--> statement-breakpoint
CREATE TABLE `content_pages` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`type` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`slug` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`locale` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`translation_group` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`brand` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'both',
	`title` text NOT NULL,
	`headline` text,
	`summary` text,
	`body` longtext NOT NULL DEFAULT ('{}'),
	`icon` text,
	`hero_image` text,
	`related_slugs` longtext NOT NULL DEFAULT ('[]'),
	`seo_title` text,
	`seo_description` text,
	`seo_keywords` text,
	`status` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'draft',
	`needs_review` boolean NOT NULL DEFAULT true,
	`reviewed_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`reviewed_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`sort` int NOT NULL DEFAULT 0,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `content_pages_id` PRIMARY KEY(`id`),
	CONSTRAINT `content_pages_type_slug_locale` UNIQUE(`type`,`slug`,`locale`),
	CONSTRAINT `content_pages_slug` CHECK(regexp_like(`content_pages`.`slug`, '^[a-z0-9]+(-[a-z0-9]+)*$', 'c'))
);
--> statement-breakpoint
CREATE TABLE `doctors` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`slug` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`name` longtext NOT NULL,
	`title` longtext,
	`bio` longtext,
	`qualifications` longtext NOT NULL DEFAULT ('[]'),
	`registration_no` text,
	`photo_url` text,
	`years_experience` int,
	`languages` longtext NOT NULL DEFAULT ('["English","Hindi"]'),
	`google_calendar_id` text,
	`buffer_min` int NOT NULL DEFAULT 5,
	`lead_time_min` int NOT NULL DEFAULT 120,
	`horizon_days` int NOT NULL DEFAULT 30,
	`daily_cap` int,
	`active` boolean NOT NULL DEFAULT true,
	`sort` int NOT NULL DEFAULT 0,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `doctors_id` PRIMARY KEY(`id`),
	CONSTRAINT `doctors_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `doctors_booking_limits` CHECK(`doctors`.`buffer_min` >= 0 and `doctors`.`lead_time_min` >= 0 and `doctors`.`horizon_days` between 1 and 180 and (`doctors`.`daily_cap` is null or `doctors`.`daily_cap` > 0))
);
--> statement-breakpoint
CREATE TABLE `document_counters` (
	`series` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`fy` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`last_no` int NOT NULL DEFAULT 0,
	CONSTRAINT `document_counters_series_fy_pk` PRIMARY KEY(`series`,`fy`)
);
--> statement-breakpoint
CREATE TABLE `enquiries` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`kind` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'callback',
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text,
	`concern` text,
	`message` text,
	`previous_treatment` text,
	`intake_photos` longtext NOT NULL DEFAULT ('[]'),
	`followup_alerted_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`preferred_time` text,
	`source_page` text,
	`status` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'new',
	`assigned_to` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`notes` text,
	`appointment_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`consent` boolean NOT NULL DEFAULT false,
	`locale` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'en',
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `enquiries_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `google_review_snapshots` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fetched_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`rating` double,
	`total` int,
	`reviews` longtext NOT NULL DEFAULT ('[]'),
	`place_url` text,
	`error` text,
	CONSTRAINT `google_review_snapshots_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`number` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`series` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`fy` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`seq` int NOT NULL,
	`kind` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'invoice',
	`original_invoice_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`payment_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`refund_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`appointment_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`patient_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`seller` longtext NOT NULL,
	`bill_to` longtext NOT NULL,
	`place_of_supply` text,
	`line_items` longtext NOT NULL,
	`subtotal_paise` int NOT NULL,
	`cgst_paise` int NOT NULL DEFAULT 0,
	`sgst_paise` int NOT NULL DEFAULT 0,
	`igst_paise` int NOT NULL DEFAULT 0,
	`total_paise` int NOT NULL,
	`pdf_path` text,
	`issued_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `invoices_id` PRIMARY KEY(`id`),
	CONSTRAINT `invoices_number_unique` UNIQUE(`number`),
	CONSTRAINT `invoices_series_seq` UNIQUE(`series`,`fy`,`seq`),
	CONSTRAINT `invoices_one_per_payment` UNIQUE((case when kind = 'invoice' then payment_id end)),
	CONSTRAINT `invoices_one_per_refund` UNIQUE((case when kind = 'credit_note' then refund_id end))
);
--> statement-breakpoint
CREATE TABLE `media` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`path` varchar(500) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`url` text NOT NULL,
	`width` int,
	`height` int,
	`alt` longtext NOT NULL DEFAULT ('{}'),
	`caption` longtext NOT NULL DEFAULT ('{}'),
	`album` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'general',
	`in_gallery` boolean NOT NULL DEFAULT false,
	`sort` int NOT NULL DEFAULT 0,
	`created_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `media_id` PRIMARY KEY(`id`),
	CONSTRAINT `media_path_unique` UNIQUE(`path`)
);
--> statement-breakpoint
CREATE TABLE `notification_log` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`channel` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`template` text NOT NULL,
	`recipient` text NOT NULL,
	`appointment_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`payment_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`status` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'queued',
	`provider_message_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin,
	`error` text,
	`payload` longtext NOT NULL DEFAULT ('{}'),
	`attempts` int NOT NULL DEFAULT 0,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `notification_log_id` PRIMARY KEY(`id`),
	CONSTRAINT `notification_log_provider_message_id_unique` UNIQUE(`provider_message_id`)
);
--> statement-breakpoint
CREATE TABLE `otp_challenges` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`phone` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`code_hash` varchar(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`attempts` int NOT NULL DEFAULT 0,
	`expires_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`consumed_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`install_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `otp_challenges_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `patients` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`phone` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`name` text NOT NULL,
	`email` text,
	`notes` text,
	`locale` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'en',
	`deleted_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `patients_id` PRIMARY KEY(`id`),
	CONSTRAINT `patients_phone_unique` UNIQUE(`phone`),
	CONSTRAINT `patients_phone_e164` CHECK(regexp_like(`patients`.`phone`, '^[+][1-9][0-9]{7,14}$', 'c'))
);
--> statement-breakpoint
CREATE TABLE `payment_events` (
	`id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`event` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`payload` longtext NOT NULL,
	`received_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`processed_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`error` text,
	CONSTRAINT `payment_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`appointment_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`patient_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`purpose` varchar(255) NOT NULL DEFAULT 'Consultation',
	`amount_paise` int NOT NULL,
	`currency` varchar(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'INR',
	`status` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'created',
	`method` text,
	`provider` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'razorpay',
	`razorpay_order_id` varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
	`razorpay_payment_id` varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
	`razorpay_payment_link_id` varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
	`payment_link_url` text,
	`refunded_paise` int NOT NULL DEFAULT 0,
	`failure_reason` text,
	`attempts` int NOT NULL DEFAULT 0,
	`paid_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`receipt_sent_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`link_expires_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`created_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `payments_razorpay_order_id_unique` UNIQUE(`razorpay_order_id`),
	CONSTRAINT `payments_razorpay_payment_id_unique` UNIQUE(`razorpay_payment_id`),
	CONSTRAINT `payments_razorpay_payment_link_id_unique` UNIQUE(`razorpay_payment_link_id`),
	CONSTRAINT `payments_amount` CHECK(`payments`.`amount_paise` > 0 and `payments`.`refunded_paise` >= 0)
);
--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`key` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`window_start` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`hits` int NOT NULL DEFAULT 0,
	CONSTRAINT `rate_limits_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `refunds` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`payment_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`amount_paise` int NOT NULL,
	`razorpay_refund_id` varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
	`status` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pending',
	`reason` text,
	`processed_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`notified_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`created_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `refunds_id` PRIMARY KEY(`id`),
	CONSTRAINT `refunds_razorpay_refund_id_unique` UNIQUE(`razorpay_refund_id`),
	CONSTRAINT `refunds_amount` CHECK(`refunds`.`amount_paise` > 0)
);
--> statement-breakpoint
CREATE TABLE `results_cases` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`brand` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`condition_slug` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin,
	`title` longtext NOT NULL,
	`summary` longtext NOT NULL DEFAULT ('{}'),
	`duration_weeks` int,
	`before_private_path` text,
	`after_private_path` text,
	`before_public_url` text,
	`after_public_url` text,
	`consent_on_file` boolean NOT NULL DEFAULT false,
	`consent_date` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`consent_scope` longtext NOT NULL DEFAULT ('[]'),
	`consent_doc_path` text,
	`consent_withdrawn_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`published` boolean NOT NULL DEFAULT false,
	`published_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`sort` int NOT NULL DEFAULT 0,
	`created_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `results_cases_id` PRIMARY KEY(`id`),
	CONSTRAINT `results_duration` CHECK(`results_cases`.`duration_weeks` is null or `results_cases`.`duration_weeks` > 0),
	CONSTRAINT `results_publish_requires_consent` CHECK(not `results_cases`.`published` or (
        `results_cases`.`consent_on_file`
        and `results_cases`.`consent_date` is not null
        and `results_cases`.`consent_doc_path` is not null
        and `results_cases`.`consent_withdrawn_at` is null
        and instr(`results_cases`.`consent_scope`, '"website"') > 0
        and `results_cases`.`before_public_url` is not null
        and `results_cases`.`after_public_url` is not null
      ))
);
--> statement-breakpoint
CREATE TABLE `services` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`slug` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`name` longtext NOT NULL,
	`description` longtext,
	`duration_min` int NOT NULL DEFAULT 20,
	`fee_paise` int NOT NULL DEFAULT 0,
	`modes` longtext NOT NULL DEFAULT ('["in_clinic"]'),
	`payment_options` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'both',
	`sac_code` varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '999312',
	`gst_rate` double NOT NULL DEFAULT 0,
	`brand` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'both',
	`show_online` boolean NOT NULL DEFAULT true,
	`active` boolean NOT NULL DEFAULT true,
	`sort` int NOT NULL DEFAULT 0,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `services_id` PRIMARY KEY(`id`),
	CONSTRAINT `services_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `services_limits` CHECK(`services`.`duration_min` between 5 and 240 and `services`.`fee_paise` >= 0 and `services`.`gst_rate` between 0 and 28)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`value` longtext NOT NULL,
	`updated_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `site_text` (
	`locale` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`key` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`value` longtext NOT NULL,
	`updated_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `site_text_locale_key_pk` PRIMARY KEY(`locale`,`key`)
);
--> statement-breakpoint
CREATE TABLE `staff` (
	`user_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`full_name` text NOT NULL,
	`email` text NOT NULL,
	`role` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`doctor_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `staff_user_id` PRIMARY KEY(`user_id`)
);
--> statement-breakpoint
CREATE TABLE `testimonials` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`patient_name` text NOT NULL,
	`display_name` text NOT NULL,
	`city` text,
	`rating` int,
	`body` text,
	`locale` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'en',
	`youtube_id` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`condition_slug` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin,
	`brand` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'both',
	`source` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'admin',
	`publish_consent` boolean NOT NULL DEFAULT false,
	`status` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pending',
	`featured` boolean NOT NULL DEFAULT false,
	`is_sample` boolean NOT NULL DEFAULT false,
	`patient_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`appointment_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`approved_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`approved_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `testimonials_id` PRIMARY KEY(`id`),
	CONSTRAINT `testimonials_approved_requires_consent` CHECK(`testimonials`.`status` <> 'approved' or `testimonials`.`publish_consent`),
	CONSTRAINT `testimonials_has_content` CHECK(`testimonials`.`body` is not null or `testimonials`.`youtube_id` is not null or `testimonials`.`rating` is not null),
	CONSTRAINT `testimonials_rating` CHECK(`testimonials`.`rating` is null or `testimonials`.`rating` between 1 and 5),
	CONSTRAINT `testimonials_youtube_id` CHECK(`testimonials`.`youtube_id` is null or regexp_like(`testimonials`.`youtube_id`, '^[A-Za-z0-9_-]{11}$', 'c'))
);
--> statement-breakpoint
CREATE TABLE `time_off` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`doctor_id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`starts_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`ends_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
	`reason` text,
	`created_by` varchar(36) CHARACTER SET ascii COLLATE ascii_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `time_off_id` PRIMARY KEY(`id`),
	CONSTRAINT `time_off_order` CHECK(`time_off`.`ends_at` > `time_off`.`starts_at`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` varchar(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (uuid()),
	`email` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`password_hash` text,
	`password_changed_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`totp_secret` text,
	`totp_pending_secret` text,
	`totp_confirmed_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`totp_last_step` int,
	`last_sign_in_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin,
	`created_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	`updated_at` varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (concat(left(date_format(utc_timestamp(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
ALTER TABLE `app_sessions` ADD CONSTRAINT `app_sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `app_sessions` ADD CONSTRAINT `app_sessions_patient_id_patients_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_doctor_id_doctors_id_fk` FOREIGN KEY (`doctor_id`) REFERENCES `doctors`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_service_id_services_id_fk` FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_patient_id_patients_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `audit_log` ADD CONSTRAINT `audit_log_actor_id_users_id_fk` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `auth_tokens` ADD CONSTRAINT `auth_tokens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `availability_rules` ADD CONSTRAINT `availability_rules_doctor_id_doctors_id_fk` FOREIGN KEY (`doctor_id`) REFERENCES `doctors`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `blog_post_categories` ADD CONSTRAINT `blog_post_categories_post_id_blog_posts_id_fk` FOREIGN KEY (`post_id`) REFERENCES `blog_posts`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `blog_post_categories` ADD CONSTRAINT `blog_post_categories_category_id_blog_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `blog_categories`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `blog_posts` ADD CONSTRAINT `blog_posts_author_id_doctors_id_fk` FOREIGN KEY (`author_id`) REFERENCES `doctors`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `blog_posts` ADD CONSTRAINT `blog_posts_reviewed_by_doctors_id_fk` FOREIGN KEY (`reviewed_by`) REFERENCES `doctors`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `blog_posts` ADD CONSTRAINT `blog_posts_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `content_pages` ADD CONSTRAINT `content_pages_reviewed_by_doctors_id_fk` FOREIGN KEY (`reviewed_by`) REFERENCES `doctors`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `enquiries` ADD CONSTRAINT `enquiries_assigned_to_staff_user_id_fk` FOREIGN KEY (`assigned_to`) REFERENCES `staff`(`user_id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `enquiries` ADD CONSTRAINT `enquiries_appointment_id_appointments_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_payment_id_payments_id_fk` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_refund_id_refunds_id_fk` FOREIGN KEY (`refund_id`) REFERENCES `refunds`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_appointment_id_appointments_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_patient_id_patients_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `media` ADD CONSTRAINT `media_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notification_log` ADD CONSTRAINT `notification_log_appointment_id_appointments_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notification_log` ADD CONSTRAINT `notification_log_payment_id_payments_id_fk` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_appointment_id_appointments_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_patient_id_patients_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_payment_id_payments_id_fk` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `results_cases` ADD CONSTRAINT `results_cases_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `settings` ADD CONSTRAINT `settings_updated_by_users_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `site_text` ADD CONSTRAINT `site_text_updated_by_users_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff` ADD CONSTRAINT `staff_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff` ADD CONSTRAINT `staff_doctor_id_doctors_id_fk` FOREIGN KEY (`doctor_id`) REFERENCES `doctors`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `testimonials` ADD CONSTRAINT `testimonials_patient_id_patients_id_fk` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `testimonials` ADD CONSTRAINT `testimonials_appointment_id_appointments_id_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `testimonials` ADD CONSTRAINT `testimonials_approved_by_users_id_fk` FOREIGN KEY (`approved_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `time_off` ADD CONSTRAINT `time_off_doctor_id_doctors_id_fk` FOREIGN KEY (`doctor_id`) REFERENCES `doctors`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `time_off` ADD CONSTRAINT `time_off_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `api_idempotency_created_idx` ON `api_idempotency` (`created_at`);--> statement-breakpoint
CREATE INDEX `app_sessions_user_idx` ON `app_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `app_sessions_patient_idx` ON `app_sessions` (`patient_id`);--> statement-breakpoint
CREATE INDEX `app_sessions_prev_refresh_idx` ON `app_sessions` (`prev_refresh_hash`);--> statement-breakpoint
CREATE INDEX `appointments_start_idx` ON `appointments` (`start_at`);--> statement-breakpoint
CREATE INDEX `appointments_patient_idx` ON `appointments` (`patient_id`);--> statement-breakpoint
CREATE INDEX `appointments_status_idx` ON `appointments` (`status`,`hold_expires_at`);--> statement-breakpoint
CREATE INDEX `appointments_doctor_idx` ON `appointments` (`doctor_id`,`start_at`);--> statement-breakpoint
CREATE INDEX `audit_log_created_idx` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `audit_log_entity_idx` ON `audit_log` (`entity`,`entity_id`);--> statement-breakpoint
CREATE INDEX `availability_rules_doctor_idx` ON `availability_rules` (`doctor_id`,`weekday`);--> statement-breakpoint
CREATE INDEX `blog_posts_published_idx` ON `blog_posts` (`locale`,`status`,`published_at`);--> statement-breakpoint
CREATE INDEX `enquiries_status_idx` ON `enquiries` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `enquiries_appointment_idx` ON `enquiries` (`appointment_id`);--> statement-breakpoint
CREATE INDEX `invoices_payment_idx` ON `invoices` (`payment_id`);--> statement-breakpoint
CREATE INDEX `notification_log_created_idx` ON `notification_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `notification_log_appt_idx` ON `notification_log` (`appointment_id`);--> statement-breakpoint
CREATE INDEX `otp_challenges_phone_idx` ON `otp_challenges` (`phone`,`created_at`);--> statement-breakpoint
CREATE INDEX `payments_appointment_idx` ON `payments` (`appointment_id`);--> statement-breakpoint
CREATE INDEX `payments_created_idx` ON `payments` (`created_at`);--> statement-breakpoint
CREATE INDEX `payments_paid_idx` ON `payments` (`paid_at`);--> statement-breakpoint
CREATE INDEX `payments_status_idx` ON `payments` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `refunds_payment_idx` ON `refunds` (`payment_id`);--> statement-breakpoint
CREATE INDEX `refunds_created_idx` ON `refunds` (`created_at`);--> statement-breakpoint
CREATE INDEX `testimonials_status_idx` ON `testimonials` (`status`,`featured`);--> statement-breakpoint
CREATE INDEX `time_off_range_idx` ON `time_off` (`starts_at`,`ends_at`);