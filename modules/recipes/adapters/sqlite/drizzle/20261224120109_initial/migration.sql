CREATE TABLE `recipes_event` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`data` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `recipes_ingredient` (
	`id` text PRIMARY KEY NOT NULL,
	`recipe_id` text NOT NULL,
	`step_id` text NOT NULL,
	`position` integer NOT NULL,
	`food_id` text NOT NULL,
	`amount` integer NOT NULL,
	`optional` integer NOT NULL,
	`note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_recipes_ingredient_recipe_id_recipes_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes_recipe`(`id`),
	CONSTRAINT `fk_recipes_ingredient_step_id_recipes_step_id_fk` FOREIGN KEY (`step_id`) REFERENCES `recipes_step`(`id`)
);
--> statement-breakpoint
CREATE TABLE `recipes_recipe` (
	`id` text PRIMARY KEY NOT NULL,
	`output_food_id` text NOT NULL,
	`name` text NOT NULL,
	`no_cooking` integer NOT NULL,
	`finished_weight_g` integer,
	`finished_weight_set_at` text,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `recipes_step` (
	`id` text PRIMARY KEY NOT NULL,
	`recipe_id` text NOT NULL,
	`position` integer NOT NULL,
	`text` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_recipes_step_recipe_id_recipes_recipe_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes_recipe`(`id`)
);
--> statement-breakpoint
CREATE INDEX `recipes_event_by_time` ON `recipes_event` (`occurred_at`);--> statement-breakpoint
CREATE INDEX `recipes_ingredient_by_recipe` ON `recipes_ingredient` (`recipe_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `recipes_recipe_by_output` ON `recipes_recipe` (`output_food_id`);--> statement-breakpoint
CREATE INDEX `recipes_step_by_recipe` ON `recipes_step` (`recipe_id`);