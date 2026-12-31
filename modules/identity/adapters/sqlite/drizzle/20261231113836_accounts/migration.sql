CREATE TABLE `identity_credential` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_identity_credential_user_id_identity_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `identity_user`(`id`)
);
--> statement-breakpoint
CREATE TABLE `identity_invite` (
	`id` text PRIMARY KEY,
	`invited_by` text,
	`purpose` text NOT NULL,
	`token_hash` text NOT NULL,
	`for_person_id` text,
	`expires_at` text NOT NULL,
	`accepted_at` text,
	`withdrawn_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_identity_invite_invited_by_identity_person_id_fk` FOREIGN KEY (`invited_by`) REFERENCES `identity_person`(`id`),
	CONSTRAINT `fk_identity_invite_for_person_id_identity_person_id_fk` FOREIGN KEY (`for_person_id`) REFERENCES `identity_person`(`id`)
);
--> statement-breakpoint
CREATE TABLE `identity_session` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`last_used_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_identity_session_user_id_identity_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `identity_user`(`id`)
);
--> statement-breakpoint
CREATE TABLE `identity_user` (
	`id` text PRIMARY KEY,
	`locale` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `identity_credential_by_user` ON `identity_credential` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `identity_invite_by_token` ON `identity_invite` (`token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `identity_session_by_token` ON `identity_session` (`token_hash`);--> statement-breakpoint
CREATE INDEX `identity_session_by_user` ON `identity_session` (`user_id`);