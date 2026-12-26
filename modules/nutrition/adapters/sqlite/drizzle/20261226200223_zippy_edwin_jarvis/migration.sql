CREATE TABLE `nutrition_event` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`data` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `nutrition_food` (
	`food_id` text PRIMARY KEY,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `nutrition_food_value` (
	`food_id` text NOT NULL,
	`nutrient_code` text NOT NULL,
	`per_100` integer NOT NULL,
	`source` text NOT NULL,
	`is_estimate` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `nutrition_food_value_pk` PRIMARY KEY(`food_id`, `nutrient_code`),
	CONSTRAINT `fk_nutrition_food_value_food_id_nutrition_food_food_id_fk` FOREIGN KEY (`food_id`) REFERENCES `nutrition_food`(`food_id`)
);
--> statement-breakpoint
CREATE TABLE `nutrition_person_settings` (
	`person_id` text PRIMARY KEY,
	`tracking` integer NOT NULL,
	`tracking_since` text,
	`energy_unit` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `nutrition_event_by_time` ON `nutrition_event` (`occurred_at`);