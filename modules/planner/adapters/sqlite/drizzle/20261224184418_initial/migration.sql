CREATE TABLE `planner_dish` (
	`id` text PRIMARY KEY,
	`entry_id` text NOT NULL,
	`recipe_id` text NOT NULL,
	`extra_g` integer NOT NULL,
	`cook_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_planner_dish_entry_id_planner_entry_id_fk` FOREIGN KEY (`entry_id`) REFERENCES `planner_entry`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `planner_entry` (
	`id` text PRIMARY KEY,
	`date` text NOT NULL,
	`slot_id` text NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`batch_dish_id` text,
	`food_id` text,
	`done_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_planner_entry_slot_id_planner_slot_id_fk` FOREIGN KEY (`slot_id`) REFERENCES `planner_slot`(`id`)
);
--> statement-breakpoint
CREATE TABLE `planner_event` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`data` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `planner_household_settings` (
	`id` integer PRIMARY KEY,
	`week_start` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `planner_person_settings` (
	`person_id` text PRIMARY KEY,
	`default_portion_g` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `planner_portion` (
	`entry_id` text NOT NULL,
	`person_id` text NOT NULL,
	`dish_id` text,
	`grams` integer NOT NULL,
	`origin` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `planner_portion_pk` PRIMARY KEY(`entry_id`, `person_id`),
	CONSTRAINT `fk_planner_portion_entry_id_planner_entry_id_fk` FOREIGN KEY (`entry_id`) REFERENCES `planner_entry`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `planner_slot` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `planner_dish_by_entry` ON `planner_dish` (`entry_id`);--> statement-breakpoint
CREATE INDEX `planner_entry_by_date` ON `planner_entry` (`date`);--> statement-breakpoint
CREATE INDEX `planner_entry_by_batch` ON `planner_entry` (`batch_dish_id`);--> statement-breakpoint
CREATE INDEX `planner_event_by_time` ON `planner_event` (`occurred_at`);