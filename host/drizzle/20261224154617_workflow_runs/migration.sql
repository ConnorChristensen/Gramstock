CREATE TABLE `host_workflow_run` (
	`id` text PRIMARY KEY,
	`kind` text NOT NULL,
	`subject_id` text NOT NULL,
	`input` text NOT NULL,
	`steps_done` text NOT NULL,
	`status` text NOT NULL,
	`attempts` integer NOT NULL,
	`last_error` text,
	`next_attempt_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `host_workflow_run_subject` ON `host_workflow_run` (`kind`,`subject_id`);