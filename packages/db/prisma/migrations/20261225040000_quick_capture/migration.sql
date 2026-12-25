-- Schnellerfassung: Zieldatenbank je Nutzer und Workspace. Verschwindet die Datenbank, legt die
-- nächste Aufgabe wieder die eigene Liste an.
CREATE TABLE "quick_capture_targets" (
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "database_id" UUID NOT NULL,

    CONSTRAINT "quick_capture_targets_pkey" PRIMARY KEY ("user_id", "workspace_id")
);

CREATE INDEX "quick_capture_targets_database_id_idx" ON "quick_capture_targets"("database_id");

ALTER TABLE "quick_capture_targets" ADD CONSTRAINT "quick_capture_targets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quick_capture_targets" ADD CONSTRAINT "quick_capture_targets_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quick_capture_targets" ADD CONSTRAINT "quick_capture_targets_database_id_fkey" FOREIGN KEY ("database_id") REFERENCES "databases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
