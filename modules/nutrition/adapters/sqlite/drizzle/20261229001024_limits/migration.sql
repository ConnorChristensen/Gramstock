PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_nutrition_target` (
	`id` text PRIMARY KEY,
	`person_id` text NOT NULL,
	`nutrient_code` text,
	`food_group_code` text,
	`kind` text NOT NULL,
	`amount` integer,
	`unit` text DEFAULT 'absolute' NOT NULL,
	`origin` text DEFAULT 'manual' NOT NULL,
	`valid_from` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_nutrition_target`(`id`, `person_id`, `nutrient_code`, `kind`, `amount`, `valid_from`, `created_at`, `updated_at`) SELECT `id`, `person_id`, `nutrient_code`, `kind`, `amount`, `valid_from`, `created_at`, `updated_at` FROM `nutrition_target`;--> statement-breakpoint
DROP TABLE `nutrition_target`;--> statement-breakpoint
ALTER TABLE `__new_nutrition_target` RENAME TO `nutrition_target`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `nutrition_target_by_nutrient` ON `nutrition_target` (`person_id`,`nutrient_code`,`kind`,`valid_from`) WHERE "nutrition_target"."nutrient_code" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `nutrition_target_by_food_group` ON `nutrition_target` (`person_id`,`food_group_code`,`kind`,`valid_from`) WHERE "nutrition_target"."food_group_code" IS NOT NULL;