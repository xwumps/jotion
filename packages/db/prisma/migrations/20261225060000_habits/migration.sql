-- Gewohnheiten: persönlich je Nutzer und Workspace, mit einem Haken je Kalendertag.
CREATE TABLE "habits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "icon" JSONB,
    "color" TEXT NOT NULL DEFAULT 'green',
    "weekdays" INTEGER[] NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "habits_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "habits_user_id_workspace_id_idx" ON "habits"("user_id", "workspace_id");
CREATE INDEX "habits_workspace_id_idx" ON "habits"("workspace_id");

CREATE TABLE "habit_checks" (
    "habit_id" UUID NOT NULL,
    "day" DATE NOT NULL,

    CONSTRAINT "habit_checks_pkey" PRIMARY KEY ("habit_id", "day")
);

ALTER TABLE "habits" ADD CONSTRAINT "habits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "habits" ADD CONSTRAINT "habits_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "habit_checks" ADD CONSTRAINT "habit_checks_habit_id_fkey" FOREIGN KEY ("habit_id") REFERENCES "habits"("id") ON DELETE CASCADE ON UPDATE CASCADE;
