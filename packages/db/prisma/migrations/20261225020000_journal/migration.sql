-- Tagesnotizen: je Nutzer, Workspace und Tag höchstens eine Seite (Primärschlüssel). Die Seite wird
-- über das Datum gefunden, nicht über ihren Titel.
CREATE TABLE "journal_entries" (
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "page_id" UUID NOT NULL,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("user_id", "workspace_id", "date")
);
CREATE UNIQUE INDEX "journal_entries_page_id_key" ON "journal_entries"("page_id");
CREATE INDEX "journal_entries_workspace_id_idx" ON "journal_entries"("workspace_id");

CREATE TABLE "journal_settings" (
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "root_page_id" UUID,
    "template_page_id" UUID,

    CONSTRAINT "journal_settings_pkey" PRIMARY KEY ("user_id", "workspace_id")
);
CREATE INDEX "journal_settings_workspace_id_idx" ON "journal_settings"("workspace_id");

ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "journal_settings" ADD CONSTRAINT "journal_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "journal_settings" ADD CONSTRAINT "journal_settings_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "journal_settings" ADD CONSTRAINT "journal_settings_root_page_id_fkey" FOREIGN KEY ("root_page_id") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "journal_settings" ADD CONSTRAINT "journal_settings_template_page_id_fkey" FOREIGN KEY ("template_page_id") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
