ALTER TABLE `nutrition_cook` ADD `group_missing` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `nutrition_cook` ADD `guessed` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `nutrition_cook_group` ADD `partial` integer DEFAULT false NOT NULL;