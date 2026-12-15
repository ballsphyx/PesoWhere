CREATE TABLE `accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`opening_balance` integer DEFAULT 0 NOT NULL,
	`opened_on` text NOT NULL,
	`archived_at` text
);
--> statement-breakpoint
CREATE TABLE `budget_lines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`budget_id` integer NOT NULL,
	`category_id` integer,
	`account_id` integer,
	`planned_amount` integer NOT NULL,
	FOREIGN KEY (`budget_id`) REFERENCES `budgets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "line_one_target" CHECK(("budget_lines"."category_id" IS NULL) <> ("budget_lines"."account_id" IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `line_category` ON `budget_lines` (`budget_id`,`category_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `line_account` ON `budget_lines` (`budget_id`,`account_id`);--> statement-breakpoint
CREATE TABLE `budgets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`expected_income` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "budget_dates" CHECK("budgets"."end_date" >= "budgets"."start_date")
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`icon` text NOT NULL,
	`color` text NOT NULL,
	`archived_at` text
);
--> statement-breakpoint
CREATE TABLE `debts` (
	`account_id` integer PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`direction` text NOT NULL,
	`counterparty` text NOT NULL,
	`total_payable` integer NOT NULL,
	`prior_payments` integer DEFAULT 0 NOT NULL,
	`start_date` text NOT NULL,
	`rule_id` integer,
	`notes` text,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`rule_id`) REFERENCES `recurring_rules`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `recurring_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`amount` integer NOT NULL,
	`from_account_id` integer,
	`to_account_id` integer,
	`category_id` integer,
	`frequency` text NOT NULL,
	`interval` integer DEFAULT 1 NOT NULL,
	`anchor_date` text NOT NULL,
	`end_date` text,
	`max_occurrences` integer,
	`auto_post` integer DEFAULT false NOT NULL,
	`paused_at` text,
	FOREIGN KEY (`from_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "rule_amount_positive" CHECK("recurring_rules"."amount" > 0),
	CONSTRAINT "rule_interval_positive" CHECK("recurring_rules"."interval" > 0),
	CONSTRAINT "rule_has_account" CHECK("recurring_rules"."from_account_id" IS NOT NULL OR "recurring_rules"."to_account_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE `savings_goals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`name` text NOT NULL,
	`target_amount` integer NOT NULL,
	`target_date` text,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `savings_goals_account_id_unique` ON `savings_goals` (`account_id`);--> statement-breakpoint
CREATE TABLE `scheduled_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`rule_id` integer NOT NULL,
	`due_date` text NOT NULL,
	`expected_amount` integer NOT NULL,
	`skipped_at` text,
	FOREIGN KEY (`rule_id`) REFERENCES `recurring_rules`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `scheduled_due` ON `scheduled_items` (`due_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `scheduled_rule_day` ON `scheduled_items` (`rule_id`,`due_date`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`amount` integer NOT NULL,
	`from_account_id` integer,
	`to_account_id` integer,
	`category_id` integer,
	`scheduled_item_id` integer,
	`note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`from_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`to_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`scheduled_item_id`) REFERENCES `scheduled_items`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "tx_amount_positive" CHECK("transactions"."amount" > 0),
	CONSTRAINT "tx_has_account" CHECK("transactions"."from_account_id" IS NOT NULL OR "transactions"."to_account_id" IS NOT NULL),
	CONSTRAINT "tx_accounts_differ" CHECK("transactions"."from_account_id" IS NULL OR "transactions"."to_account_id" IS NULL OR "transactions"."from_account_id" <> "transactions"."to_account_id")
);
--> statement-breakpoint
CREATE INDEX `tx_date` ON `transactions` (`date`);--> statement-breakpoint
CREATE INDEX `tx_category` ON `transactions` (`category_id`);--> statement-breakpoint
CREATE INDEX `tx_from` ON `transactions` (`from_account_id`);--> statement-breakpoint
CREATE INDEX `tx_to` ON `transactions` (`to_account_id`);--> statement-breakpoint
CREATE INDEX `tx_scheduled` ON `transactions` (`scheduled_item_id`);