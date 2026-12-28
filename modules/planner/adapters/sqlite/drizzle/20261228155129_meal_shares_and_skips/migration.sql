CREATE TABLE `planner_skip` (
	`date` text NOT NULL,
	`slot_id` text NOT NULL,
	`person_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `planner_skip_pk` PRIMARY KEY(`date`, `slot_id`, `person_id`),
	CONSTRAINT `fk_planner_skip_slot_id_planner_slot_id_fk` FOREIGN KEY (`slot_id`) REFERENCES `planner_slot`(`id`)
);
--> statement-breakpoint
CREATE TABLE `planner_slot_share` (
	`person_id` text NOT NULL,
	`slot_id` text NOT NULL,
	`percent` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `planner_slot_share_pk` PRIMARY KEY(`person_id`, `slot_id`),
	CONSTRAINT `fk_planner_slot_share_slot_id_planner_slot_id_fk` FOREIGN KEY (`slot_id`) REFERENCES `planner_slot`(`id`)
);
