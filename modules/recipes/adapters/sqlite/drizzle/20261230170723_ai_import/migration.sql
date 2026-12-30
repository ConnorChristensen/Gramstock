ALTER TABLE `recipes_ingredient` ADD `original_amount` real;--> statement-breakpoint
ALTER TABLE `recipes_ingredient` ADD `original_unit` text;--> statement-breakpoint
ALTER TABLE `recipes_recipe` ADD `original_text` text;--> statement-breakpoint
ALTER TABLE `recipes_recipe` ADD `unverified` integer DEFAULT false NOT NULL;