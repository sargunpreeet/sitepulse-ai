CREATE TABLE `audits` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`url` text NOT NULL,
	`time` integer NOT NULL,
	`data` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `by_user_time` ON `audits` (`owner`,`time`);--> statement-breakpoint
CREATE TABLE `plans` (
	`owner` text PRIMARY KEY NOT NULL,
	`items` text NOT NULL
);
