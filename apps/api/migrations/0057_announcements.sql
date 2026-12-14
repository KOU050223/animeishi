CREATE TABLE `announcements` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title_ja` text NOT NULL,
	`body_ja` text NOT NULL,
	`title_en` text,
	`body_en` text,
	`link_url` text,
	`platforms` text DEFAULT 'all' NOT NULL,
	`min_app_version` text,
	`max_app_version` text,
	`starts_at` integer NOT NULL,
	`ends_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `announcements_starts_at_idx` ON `announcements` (`starts_at`);