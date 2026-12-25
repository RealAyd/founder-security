CREATE TABLE `approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`kind` text NOT NULL,
	`asset_id` text,
	`asset_name` text DEFAULT '' NOT NULL,
	`details` text NOT NULL,
	`status` text DEFAULT 'waiting' NOT NULL,
	`asked_by_id` text NOT NULL,
	`asked_by` text NOT NULL,
	`approver_id` text NOT NULL,
	`approver` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`closed_at` text,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `approvals_business` ON `approvals` (`business_id`,`created_at`);