-- 1.2: Workspaces im Papierkorb (30 Tage wiederherstellbar)
ALTER TABLE "workspaces" ADD COLUMN "deleted_at" TIMESTAMPTZ(3);
