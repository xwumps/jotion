-- Training: eigene Übungen, Pläne, Trainings und Wochenziel, persönlich je Nutzer und Workspace.
CREATE TABLE "training_exercises" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "muscle" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_exercises_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "training_exercises_user_id_workspace_id_idx" ON "training_exercises"("user_id", "workspace_id");
CREATE INDEX "training_exercises_workspace_id_idx" ON "training_exercises"("workspace_id");

CREATE TABLE "training_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_plans_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "training_plans_user_id_workspace_id_idx" ON "training_plans"("user_id", "workspace_id");
CREATE INDEX "training_plans_workspace_id_idx" ON "training_plans"("workspace_id");

CREATE TABLE "training_workouts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "plan_id" UUID,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "meters" INTEGER,
    "note" TEXT NOT NULL DEFAULT '',
    "entries" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "training_workouts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "training_workouts_user_id_workspace_id_day_idx" ON "training_workouts"("user_id", "workspace_id", "day");
CREATE INDEX "training_workouts_workspace_id_idx" ON "training_workouts"("workspace_id");
CREATE INDEX "training_workouts_plan_id_idx" ON "training_workouts"("plan_id");
-- Höchstens ein laufendes Training
CREATE UNIQUE INDEX "training_workouts_active_key" ON "training_workouts"("user_id", "workspace_id") WHERE "finished_at" IS NULL;

CREATE TABLE "training_goals" (
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "per_week" INTEGER NOT NULL,

    CONSTRAINT "training_goals_pkey" PRIMARY KEY ("user_id", "workspace_id")
);
CREATE INDEX "training_goals_workspace_id_idx" ON "training_goals"("workspace_id");

ALTER TABLE "training_exercises" ADD CONSTRAINT "training_exercises_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_exercises" ADD CONSTRAINT "training_exercises_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_plans" ADD CONSTRAINT "training_plans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_plans" ADD CONSTRAINT "training_plans_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_workouts" ADD CONSTRAINT "training_workouts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_workouts" ADD CONSTRAINT "training_workouts_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_goals" ADD CONSTRAINT "training_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_goals" ADD CONSTRAINT "training_goals_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "training_workouts" ADD CONSTRAINT "training_workouts_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "training_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;
