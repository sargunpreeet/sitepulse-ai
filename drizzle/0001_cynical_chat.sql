CREATE TABLE `usage` (
	`scope` text PRIMARY KEY NOT NULL,
	`period` integer NOT NULL,
	`requests` integer NOT NULL
);
