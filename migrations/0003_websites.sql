CREATE TABLE `site_problems` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`website_id` text NOT NULL,
	`rule` text NOT NULL,
	`key` text DEFAULT '' NOT NULL,
	`severity` text NOT NULL,
	`place` text DEFAULT '' NOT NULL,
	`more` text DEFAULT '[]' NOT NULL,
	`first_seen_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`fixed_at` text,
	`accepted_at` text,
	`accepted_by` text,
	`accepted_note` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`website_id`) REFERENCES `websites`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `site_problems_once` ON `site_problems` (`website_id`,`rule`,`key`);--> statement-breakpoint
CREATE INDEX `site_problems_business` ON `site_problems` (`business_id`);--> statement-breakpoint
CREATE TABLE `websites` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`host` text NOT NULL,
	`domain` text NOT NULL,
	`borrowed` integer DEFAULT false NOT NULL,
	`code` text NOT NULL,
	`proof` text,
	`proved_at` text,
	`steps` text DEFAULT '{}' NOT NULL,
	`found` text DEFAULT '{}' NOT NULL,
	`addresses` text DEFAULT '[]' NOT NULL,
	`facts` text DEFAULT '{}' NOT NULL,
	`known` text DEFAULT '{}' NOT NULL,
	`leads` text,
	`watch` integer DEFAULT true NOT NULL,
	`due_at` text NOT NULL,
	`emailed_at` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `websites_once` ON `websites` (`business_id`,`host`);--> statement-breakpoint
CREATE INDEX `websites_due` ON `websites` (`watch`,`due_at`);