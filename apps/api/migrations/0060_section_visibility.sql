CREATE TABLE `season_completions` (
	`user_id` text NOT NULL,
	`season_name` text NOT NULL,
	`annict_work_id` integer NOT NULL,
	`title` text NOT NULL,
	`earned_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `season_name`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- issue #1068: 公開範囲をセクションごとに持つ（docs/17_mypage-design.md）。
-- CHECK は列に付ける。テーブルの CHECK にすると users の作り直しになり、
-- 参照する子テーブルが ON DELETE CASCADE で消えうる。
ALTER TABLE `users` ADD `basic_visibility` text DEFAULT 'public' NOT NULL CHECK (`basic_visibility` IN ('public', 'friends'));--> statement-breakpoint
ALTER TABLE `users` ADD `meishi_visibility` text DEFAULT 'public' NOT NULL CHECK (`meishi_visibility` IN ('public', 'friends', 'private'));--> statement-breakpoint
ALTER TABLE `users` ADD `achievements_visibility` text DEFAULT 'public' NOT NULL CHECK (`achievements_visibility` IN ('public', 'friends', 'private'));--> statement-breakpoint
ALTER TABLE `users` ADD `watch_history_visibility` text DEFAULT 'friends' NOT NULL CHECK (`watch_history_visibility` IN ('public', 'friends', 'private'));--> statement-breakpoint
ALTER TABLE `users` ADD `oshi_visibility` text DEFAULT 'public' NOT NULL CHECK (`oshi_visibility` IN ('public', 'friends', 'private'));--> statement-breakpoint
-- 非公開にしていた人は、交換した相手にだけ見せる
UPDATE `users` SET `basic_visibility` = 'friends' WHERE `is_public` = 0;
