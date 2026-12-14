CREATE TABLE `season_best_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`season_best_id` integer NOT NULL,
	`annict_work_id` integer NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`season_best_id`) REFERENCES `season_bests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`annict_work_id`) REFERENCES `annict_works`(`annict_work_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `season_best_items_best_idx` ON `season_best_items` (`season_best_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `season_best_items_best_work_unique` ON `season_best_items` (`season_best_id`,`annict_work_id`);--> statement-breakpoint
CREATE TABLE `season_bests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`season` text NOT NULL,
	`share_token` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `season_bests_user_season_unique` ON `season_bests` (`user_id`,`season`);--> statement-breakpoint
CREATE UNIQUE INDEX `season_bests_share_token_unique` ON `season_bests` (`share_token`);