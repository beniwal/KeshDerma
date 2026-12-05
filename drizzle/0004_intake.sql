ALTER TABLE `appointments` ADD `previous_treatment` text;--> statement-breakpoint
ALTER TABLE `appointments` ADD `intake_photos` text DEFAULT '[]' NOT NULL;