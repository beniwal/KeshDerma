ALTER TABLE `enquiries` ADD `kind` text DEFAULT 'callback' NOT NULL;--> statement-breakpoint
ALTER TABLE `enquiries` ADD `previous_treatment` text;--> statement-breakpoint
ALTER TABLE `enquiries` ADD `intake_photos` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `enquiries` ADD `followup_alerted_at` text;--> statement-breakpoint
CREATE INDEX `enquiries_appointment_idx` ON `enquiries` (`appointment_id`);