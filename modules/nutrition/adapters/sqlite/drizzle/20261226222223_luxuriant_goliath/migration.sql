CREATE TABLE `nutrition_target` (
	`id` text NOT NULL,
	`person_id` text NOT NULL,
	`nutrient_code` text NOT NULL,
	`kind` text NOT NULL,
	`amount` integer,
	`valid_from` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `nutrition_target_pk` PRIMARY KEY(`person_id`, `nutrient_code`, `kind`, `valid_from`)
);
--> statement-breakpoint
ALTER TABLE `nutrition_person_settings` ADD `on_target_percent` integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE `nutrition_person_settings` ADD `close_percent` integer DEFAULT 20 NOT NULL;