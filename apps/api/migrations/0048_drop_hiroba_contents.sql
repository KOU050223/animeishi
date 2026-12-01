DROP TABLE `articles`;--> statement-breakpoint
DROP TABLE `event_participations`;--> statement-breakpoint
DROP TABLE `events`;--> statement-breakpoint
DROP TABLE `election_candidates`;--> statement-breakpoint
DROP TABLE `election_votes`;--> statement-breakpoint
DROP TABLE `elections`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_exchange_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner_id` text NOT NULL,
	`friend_id` text NOT NULL,
	`source` text,
	`met_at` integer NOT NULL,
	`place_name` text,
	`event_name` text,
	`card_snapshot_key` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`friend_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_exchange_records`("id", "owner_id", "friend_id", "source", "met_at", "place_name", "event_name", "card_snapshot_key", "created_at", "updated_at") SELECT "id", "owner_id", "friend_id", "source", "met_at", "place_name", "event_name", "card_snapshot_key", "created_at", "updated_at" FROM `exchange_records`;--> statement-breakpoint
DROP TABLE `exchange_records`;--> statement-breakpoint
ALTER TABLE `__new_exchange_records` RENAME TO `exchange_records`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `exchange_records_owner_friend_idx` ON `exchange_records` (`owner_id`,`friend_id`);--> statement-breakpoint
CREATE INDEX `exchange_records_owner_idx` ON `exchange_records` (`owner_id`);