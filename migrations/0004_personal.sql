CREATE TABLE `breaches` (
	`name` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`domain` text DEFAULT '' NOT NULL,
	`happened_on` text NOT NULL,
	`added_at` text NOT NULL,
	`people` integer DEFAULT 0 NOT NULL,
	`kinds` text DEFAULT '[]' NOT NULL,
	`source` text NOT NULL,
	`sure` integer DEFAULT false NOT NULL,
	`quiet` integer DEFAULT false NOT NULL,
	`compared` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `personal_emails` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`email` text NOT NULL,
	`checked_at` text,
	`due_at` text NOT NULL,
	`result` text,
	`profile` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `personal_emails_once` ON `personal_emails` (`user_id`,`email`);--> statement-breakpoint
CREATE INDEX `personal_emails_due` ON `personal_emails` (`due_at`);--> statement-breakpoint
CREATE TABLE `personal_leaks` (
	`id` text PRIMARY KEY NOT NULL,
	`email_id` text NOT NULL,
	`breach` text NOT NULL,
	`found_at` text NOT NULL,
	`done_at` text,
	FOREIGN KEY (`email_id`) REFERENCES `personal_emails`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `personal_leaks_once` ON `personal_leaks` (`email_id`,`breach`);--> statement-breakpoint
CREATE TABLE `personal_steps` (
	`user_id` text NOT NULL,
	`step` text NOT NULL,
	`done_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `step`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `assets` ADD `hacked` text;--> statement-breakpoint
ALTER TABLE `users` ADD `personal_news` integer DEFAULT false NOT NULL;