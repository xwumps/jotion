-- Geld: Konten, Buchungen, Kategorien, Wiederkehrendes, Sparziele und offene Beträge.
-- Strikt persönlich wie die Noten. Alle Beträge sind ganze Cent.
-- CreateTable
CREATE TABLE "money_profiles" (
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "budget" INTEGER,

    CONSTRAINT "money_profiles_pkey" PRIMARY KEY ("user_id","workspace_id")
);

-- CreateTable
CREATE TABLE "money_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'bank',
    "color" TEXT NOT NULL DEFAULT 'green',
    "opening" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "money_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "money_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "icon" JSONB,
    "color" TEXT NOT NULL DEFAULT 'gray',
    "kind" TEXT NOT NULL DEFAULT 'expense',
    "budget" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "money_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "money_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "to_account_id" UUID,
    "category_id" UUID,
    "recurring_id" UUID,
    "day" DATE NOT NULL,
    "amount" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "merchant" TEXT NOT NULL DEFAULT '',
    "import_key" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "money_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "money_recurring" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "category_id" UUID,
    "name" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'month',
    "every" INTEGER NOT NULL DEFAULT 1,
    "start_day" DATE NOT NULL,
    "end_day" DATE,
    "next_day" DATE,
    "last_day" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "money_recurring_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "money_goals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "account_id" UUID,
    "name" TEXT NOT NULL,
    "icon" JSONB,
    "color" TEXT NOT NULL DEFAULT 'green',
    "target" INTEGER NOT NULL,
    "saved" INTEGER NOT NULL DEFAULT 0,
    "monthly" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "money_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "money_debts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "person" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "day" DATE NOT NULL,
    "settled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "money_debts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "money_profiles_workspace_id_idx" ON "money_profiles"("workspace_id");

-- CreateIndex
CREATE INDEX "money_accounts_user_id_workspace_id_idx" ON "money_accounts"("user_id", "workspace_id");

-- CreateIndex
CREATE INDEX "money_accounts_workspace_id_idx" ON "money_accounts"("workspace_id");

-- CreateIndex
CREATE INDEX "money_categories_user_id_workspace_id_idx" ON "money_categories"("user_id", "workspace_id");

-- CreateIndex
CREATE INDEX "money_categories_workspace_id_idx" ON "money_categories"("workspace_id");

-- CreateIndex
CREATE INDEX "money_entries_user_id_workspace_id_day_idx" ON "money_entries"("user_id", "workspace_id", "day");

-- CreateIndex
CREATE INDEX "money_entries_workspace_id_idx" ON "money_entries"("workspace_id");

-- CreateIndex
CREATE INDEX "money_entries_account_id_idx" ON "money_entries"("account_id");

-- CreateIndex
CREATE INDEX "money_entries_to_account_id_idx" ON "money_entries"("to_account_id");

-- CreateIndex
CREATE INDEX "money_entries_category_id_idx" ON "money_entries"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "money_entries_recurring_id_day_key" ON "money_entries"("recurring_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "money_entries_account_id_import_key_key" ON "money_entries"("account_id", "import_key");

-- CreateIndex
CREATE INDEX "money_recurring_user_id_workspace_id_idx" ON "money_recurring"("user_id", "workspace_id");

-- CreateIndex
CREATE INDEX "money_recurring_workspace_id_idx" ON "money_recurring"("workspace_id");

-- CreateIndex
CREATE INDEX "money_recurring_account_id_idx" ON "money_recurring"("account_id");

-- CreateIndex
CREATE INDEX "money_recurring_category_id_idx" ON "money_recurring"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "money_goals_account_id_key" ON "money_goals"("account_id");

-- CreateIndex
CREATE INDEX "money_goals_user_id_workspace_id_idx" ON "money_goals"("user_id", "workspace_id");

-- CreateIndex
CREATE INDEX "money_goals_workspace_id_idx" ON "money_goals"("workspace_id");

-- CreateIndex
CREATE INDEX "money_debts_user_id_workspace_id_idx" ON "money_debts"("user_id", "workspace_id");

-- CreateIndex
CREATE INDEX "money_debts_workspace_id_idx" ON "money_debts"("workspace_id");

-- AddForeignKey
ALTER TABLE "money_profiles" ADD CONSTRAINT "money_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_profiles" ADD CONSTRAINT "money_profiles_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_accounts" ADD CONSTRAINT "money_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_accounts" ADD CONSTRAINT "money_accounts_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_categories" ADD CONSTRAINT "money_categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_categories" ADD CONSTRAINT "money_categories_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_entries" ADD CONSTRAINT "money_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_entries" ADD CONSTRAINT "money_entries_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_entries" ADD CONSTRAINT "money_entries_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "money_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_entries" ADD CONSTRAINT "money_entries_to_account_id_fkey" FOREIGN KEY ("to_account_id") REFERENCES "money_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_entries" ADD CONSTRAINT "money_entries_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "money_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_entries" ADD CONSTRAINT "money_entries_recurring_id_fkey" FOREIGN KEY ("recurring_id") REFERENCES "money_recurring"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_recurring" ADD CONSTRAINT "money_recurring_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_recurring" ADD CONSTRAINT "money_recurring_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_recurring" ADD CONSTRAINT "money_recurring_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "money_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_recurring" ADD CONSTRAINT "money_recurring_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "money_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_goals" ADD CONSTRAINT "money_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_goals" ADD CONSTRAINT "money_goals_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_goals" ADD CONSTRAINT "money_goals_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "money_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_debts" ADD CONSTRAINT "money_debts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_debts" ADD CONSTRAINT "money_debts_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Eine Umbuchung geht immer vom Konto weg auf ein anderes
ALTER TABLE "money_entries" ADD CONSTRAINT "money_entries_transfer_check"
  CHECK ("to_account_id" IS NULL OR ("amount" < 0 AND "to_account_id" <> "account_id" AND "category_id" IS NULL));
