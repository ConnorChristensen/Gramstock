ALTER TABLE `planner_entry` ADD `eaten_id` text;--> statement-breakpoint
CREATE INDEX `planner_dish_by_cook` ON `planner_dish` (`cook_id`);