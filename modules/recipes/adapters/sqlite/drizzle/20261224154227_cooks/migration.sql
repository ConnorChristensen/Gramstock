CREATE TABLE `recipes_cook` (
	`id` text PRIMARY KEY NOT NULL,
	`recipe_id` text NOT NULL,
	`cooked_at` text NOT NULL,
	`person_id` text,
	`batch_g` integer NOT NULL,
	`undone_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_recipes_cook_recipe_id_recipes_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes_recipe`(`id`)
);
--> statement-breakpoint
CREATE INDEX `recipes_cook_by_recipe` ON `recipes_cook` (`recipe_id`);