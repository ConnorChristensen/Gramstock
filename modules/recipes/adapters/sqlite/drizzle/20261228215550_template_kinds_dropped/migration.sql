PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_recipes_template_choice` (
	`part_id` text NOT NULL,
	`food_id` text NOT NULL,
	`row_food_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `recipes_template_choice_pk` PRIMARY KEY(`part_id`, `food_id`),
	CONSTRAINT `fk_recipes_template_choice_part_id_row_food_id_recipes_template_row_part_id_food_id_fk` FOREIGN KEY (`part_id`,`row_food_id`) REFERENCES `recipes_template_row`(`part_id`,`food_id`)
);
--> statement-breakpoint
INSERT INTO `__new_recipes_template_choice`(`part_id`, `food_id`, `row_food_id`, `created_at`, `updated_at`) SELECT `part_id`, `food_id`, `row_food_id`, `created_at`, `updated_at` FROM `recipes_template_choice`;--> statement-breakpoint
DROP TABLE `recipes_template_choice`;--> statement-breakpoint
ALTER TABLE `__new_recipes_template_choice` RENAME TO `recipes_template_choice`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `recipes_template_part` DROP COLUMN `kind`;--> statement-breakpoint
ALTER TABLE `recipes_template_part` DROP COLUMN `category_id`;--> statement-breakpoint
ALTER TABLE `recipes_template_part` DROP COLUMN `amount_each`;