CREATE TABLE `meishi_cards` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`document` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `meishi_cards_user_updated_idx` ON `meishi_cards` (`user_id`,`updated_at`);--> statement-breakpoint
ALTER TABLE `users` ADD `default_meishi_card_id` text;