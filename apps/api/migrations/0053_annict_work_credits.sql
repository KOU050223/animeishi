CREATE TABLE `annict_credit_sweeps` (
	`key` text PRIMARY KEY NOT NULL,
	`cursor` text,
	`completed_at` integer,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `annict_work_cast_credits` (
	`annict_work_id` integer NOT NULL,
	`annict_cast_id` integer NOT NULL,
	`person_annict_id` integer NOT NULL,
	`person_name` text NOT NULL,
	`character_name` text,
	`sort_number` integer NOT NULL,
	PRIMARY KEY(`annict_work_id`, `annict_cast_id`),
	FOREIGN KEY (`annict_work_id`) REFERENCES `annict_works`(`annict_work_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `annict_work_cast_credits_person_idx` ON `annict_work_cast_credits` (`person_annict_id`);--> statement-breakpoint
CREATE TABLE `annict_work_staff_credits` (
	`annict_work_id` integer NOT NULL,
	`annict_staff_id` integer NOT NULL,
	`resource_kind` text NOT NULL,
	`resource_annict_id` integer NOT NULL,
	`name` text NOT NULL,
	`role_text` text NOT NULL,
	`sort_number` integer NOT NULL,
	PRIMARY KEY(`annict_work_id`, `annict_staff_id`),
	FOREIGN KEY (`annict_work_id`) REFERENCES `annict_works`(`annict_work_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `annict_work_staff_credits_resource_idx` ON `annict_work_staff_credits` (`resource_kind`,`resource_annict_id`);