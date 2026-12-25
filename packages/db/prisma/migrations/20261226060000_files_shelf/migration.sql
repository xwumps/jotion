-- App "Dateien": private Ablage mit einfachen Ordnern. Eine Datei der Ablage ist eine normale Datei
-- mit shelf_user_id; alle anderen gehören wie bisher nur zu den Seiten, die sie verwenden.
CREATE TABLE "file_folders" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "file_folders_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "file_folders_workspace_id_user_id_name_key" ON "file_folders"("workspace_id", "user_id", "name");
ALTER TABLE "file_folders" ADD CONSTRAINT "file_folders_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "file_folders" ADD CONSTRAINT "file_folders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "files" ADD COLUMN "shelf_user_id" UUID, ADD COLUMN "folder_id" UUID;
CREATE INDEX "files_shelf_user_id_idx" ON "files"("shelf_user_id");
CREATE INDEX "files_folder_id_idx" ON "files"("folder_id");
ALTER TABLE "files" ADD CONSTRAINT "files_shelf_user_id_fkey" FOREIGN KEY ("shelf_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "files" ADD CONSTRAINT "files_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "file_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Alle Seiten, die eine Datei verwenden (Block, Datei-Spalte, Cover, Icon), auch im Papierkorb.
-- Ohne Rechteprüfung: Wer etwas anzeigt, prüft zusätzlich jotion_page_level.
CREATE FUNCTION jotion_file_pages(file uuid) RETURNS TABLE (page_id uuid) LANGUAGE sql STABLE AS $$
  SELECT r.page_id FROM block_references r WHERE r.target_id = file AND r.target_type = 'file'
  UNION
  SELECT v.row_id
    FROM files f
    JOIN databases d ON d.workspace_id = f.workspace_id
    JOIN db_properties c ON c.database_id = d.id AND c.type = 'files'
    JOIN property_values v ON v.property_id = c.id
   WHERE f.id = file AND v.v_json @> jsonb_build_array(jsonb_build_object('fileId', file::text))
  UNION
  SELECT p.id
    FROM files f JOIN pages p ON p.workspace_id = f.workspace_id
   WHERE f.id = file AND (p.cover->>'fileId' = file::text OR p.icon->>'fileId' = file::text)
$$;

-- Wird die Datei irgendwo verwendet? Dann darf ihr Inhalt nicht gelöscht werden.
CREATE FUNCTION jotion_file_used(file uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM jotion_file_pages(file))
      OR EXISTS (SELECT 1 FROM workspaces w WHERE w.icon->>'fileId' = file::text)
$$;
