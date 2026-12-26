-- Familienplaner: Personen, Termine, Aufgabenplan mit Sternen, Belohnungen, Pinnwand

-- CreateTable
CREATE TABLE "family_people" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "user_id" UUID,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "icon" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_people_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "person_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "helper_id" UUID,
    "day" DATE NOT NULL,
    "end_day" DATE,
    "start_time" TEXT,
    "end_time" TEXT,
    "place" TEXT,
    "note" TEXT,
    "repeat" TEXT NOT NULL DEFAULT 'none',
    "weekdays" SMALLINT[] DEFAULT ARRAY[]::SMALLINT[],
    "until" DATE,
    "skipped" DATE[] DEFAULT ARRAY[]::DATE[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_chores" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "icon" JSONB,
    "person_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "turn" TEXT NOT NULL DEFAULT 'each',
    "weekdays" SMALLINT[] DEFAULT ARRAY[]::SMALLINT[],
    "start_day" DATE NOT NULL,
    "stars" SMALLINT NOT NULL DEFAULT 1,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_chores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_checks" (
    "chore_id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "stars" SMALLINT NOT NULL,

    CONSTRAINT "family_checks_pkey" PRIMARY KEY ("chore_id","day","person_id")
);

-- CreateTable
CREATE TABLE "family_rewards" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "icon" JSONB,
    "cost" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_rewards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_redemptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "cost" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_notes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "person_id" UUID,
    "text" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "family_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "family_people_user_id_idx" ON "family_people"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "family_people_workspace_id_user_id_key" ON "family_people"("workspace_id", "user_id");

-- CreateIndex
CREATE INDEX "family_events_workspace_id_day_idx" ON "family_events"("workspace_id", "day");

-- CreateIndex
CREATE INDEX "family_events_helper_id_idx" ON "family_events"("helper_id");

-- CreateIndex
CREATE INDEX "family_chores_workspace_id_idx" ON "family_chores"("workspace_id");

-- CreateIndex
CREATE INDEX "family_checks_person_id_idx" ON "family_checks"("person_id");

-- CreateIndex
CREATE INDEX "family_rewards_workspace_id_idx" ON "family_rewards"("workspace_id");

-- CreateIndex
CREATE INDEX "family_redemptions_workspace_id_created_at_idx" ON "family_redemptions"("workspace_id", "created_at");

-- CreateIndex
CREATE INDEX "family_redemptions_person_id_idx" ON "family_redemptions"("person_id");

-- CreateIndex
CREATE INDEX "family_notes_workspace_id_idx" ON "family_notes"("workspace_id");

-- CreateIndex
CREATE INDEX "family_notes_person_id_idx" ON "family_notes"("person_id");

-- AddForeignKey
ALTER TABLE "family_people" ADD CONSTRAINT "family_people_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_people" ADD CONSTRAINT "family_people_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_events" ADD CONSTRAINT "family_events_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_events" ADD CONSTRAINT "family_events_helper_id_fkey" FOREIGN KEY ("helper_id") REFERENCES "family_people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_chores" ADD CONSTRAINT "family_chores_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_checks" ADD CONSTRAINT "family_checks_chore_id_fkey" FOREIGN KEY ("chore_id") REFERENCES "family_chores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_checks" ADD CONSTRAINT "family_checks_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "family_people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_rewards" ADD CONSTRAINT "family_rewards_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_redemptions" ADD CONSTRAINT "family_redemptions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_redemptions" ADD CONSTRAINT "family_redemptions_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "family_people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_notes" ADD CONSTRAINT "family_notes_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_notes" ADD CONSTRAINT "family_notes_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "family_people"("id") ON DELETE SET NULL ON UPDATE CASCADE;
