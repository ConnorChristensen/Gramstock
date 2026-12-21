CREATE TABLE `host_module` (
	`module` text PRIMARY KEY NOT NULL,
	`contract_version` text NOT NULL,
	`schema_version` integer NOT NULL,
	`base_url` text,
	`installed_at` text NOT NULL
);
