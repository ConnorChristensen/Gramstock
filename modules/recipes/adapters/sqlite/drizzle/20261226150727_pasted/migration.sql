ALTER TABLE `recipes_recipe` ADD `original_ingredients` text;--> statement-breakpoint
ALTER TABLE `recipes_recipe` ADD `original_steps` text;--> statement-breakpoint
ALTER TABLE `recipes_recipe` ADD `unconverted` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `recipes_step` ADD `original_text` text;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_recipes_ingredient` (
	`id` text PRIMARY KEY NOT NULL,
	`recipe_id` text NOT NULL,
	`step_id` text NOT NULL,
	`position` integer NOT NULL,
	`food_id` text,
	`amount` integer,
	`optional` integer NOT NULL,
	`note` text,
	`original_text` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_recipes_ingredient_recipe_id_recipes_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes_recipe`(`id`),
	CONSTRAINT `fk_recipes_ingredient_step_id_recipes_step_id_fk` FOREIGN KEY (`step_id`) REFERENCES `recipes_step`(`id`)
);
--> statement-breakpoint
INSERT INTO `__new_recipes_ingredient`(`id`, `recipe_id`, `step_id`, `position`, `food_id`, `amount`, `optional`, `note`, `created_at`, `updated_at`) SELECT `id`, `recipe_id`, `step_id`, `position`, `food_id`, `amount`, `optional`, `note`, `created_at`, `updated_at` FROM `recipes_ingredient`;--> statement-breakpoint
DROP TABLE `recipes_ingredient`;--> statement-breakpoint
ALTER TABLE `__new_recipes_ingredient` RENAME TO `recipes_ingredient`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `recipes_ingredient_by_recipe` ON `recipes_ingredient` (`recipe_id`);