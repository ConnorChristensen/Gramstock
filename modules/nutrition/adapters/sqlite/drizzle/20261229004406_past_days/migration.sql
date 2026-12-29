CREATE TABLE `nutrition_household_settings` (
	`id` integer PRIMARY KEY,
	`saving_since` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `nutrition_snapshot_day` (
	`date` text PRIMARY KEY,
	`guideline_version` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `nutrition_snapshot_dish` (
	`id` text PRIMARY KEY,
	`date` text NOT NULL,
	`plan_entry_id` text NOT NULL,
	`label` text NOT NULL,
	`food_id` text NOT NULL,
	`weight_estimated` integer NOT NULL,
	`generic` text NOT NULL,
	`spreads` text NOT NULL,
	`assumed_density` text NOT NULL,
	`excluded_to_taste` text NOT NULL,
	`missing` text NOT NULL,
	`group_missing` text NOT NULL,
	`guessed` text NOT NULL,
	`names` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_nutrition_snapshot_dish_date_nutrition_snapshot_day_date_fk` FOREIGN KEY (`date`) REFERENCES `nutrition_snapshot_day`(`date`)
);
--> statement-breakpoint
CREATE TABLE `nutrition_snapshot_eaten` (
	`dish_id` text NOT NULL,
	`person_id` text NOT NULL,
	`grams` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `nutrition_snapshot_eaten_pk` PRIMARY KEY(`dish_id`, `person_id`),
	CONSTRAINT `fk_nutrition_snapshot_eaten_dish_id_nutrition_snapshot_dish_id_fk` FOREIGN KEY (`dish_id`) REFERENCES `nutrition_snapshot_dish`(`id`)
);
--> statement-breakpoint
CREATE TABLE `nutrition_snapshot_group` (
	`dish_id` text NOT NULL,
	`food_group_id` text NOT NULL,
	`min` integer NOT NULL,
	`avg` integer NOT NULL,
	`max` integer NOT NULL,
	`partial` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `nutrition_snapshot_group_pk` PRIMARY KEY(`dish_id`, `food_group_id`),
	CONSTRAINT `fk_nutrition_snapshot_group_dish_id_nutrition_snapshot_dish_id_fk` FOREIGN KEY (`dish_id`) REFERENCES `nutrition_snapshot_dish`(`id`)
);
--> statement-breakpoint
CREATE TABLE `nutrition_snapshot_person` (
	`date` text NOT NULL,
	`person_id` text NOT NULL,
	`skipped_share` real NOT NULL,
	`skipped_meals` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `nutrition_snapshot_person_pk` PRIMARY KEY(`date`, `person_id`),
	CONSTRAINT `fk_nutrition_snapshot_person_date_nutrition_snapshot_day_date_fk` FOREIGN KEY (`date`) REFERENCES `nutrition_snapshot_day`(`date`)
);
--> statement-breakpoint
CREATE TABLE `nutrition_snapshot_value` (
	`dish_id` text NOT NULL,
	`nutrient_code` text NOT NULL,
	`min` integer NOT NULL,
	`avg` integer NOT NULL,
	`max` integer NOT NULL,
	`partial` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `nutrition_snapshot_value_pk` PRIMARY KEY(`dish_id`, `nutrient_code`),
	CONSTRAINT `fk_nutrition_snapshot_value_dish_id_nutrition_snapshot_dish_id_fk` FOREIGN KEY (`dish_id`) REFERENCES `nutrition_snapshot_dish`(`id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `nutrition_snapshot_dish_by_entry` ON `nutrition_snapshot_dish` (`plan_entry_id`);--> statement-breakpoint
CREATE INDEX `nutrition_snapshot_dish_by_date` ON `nutrition_snapshot_dish` (`date`);