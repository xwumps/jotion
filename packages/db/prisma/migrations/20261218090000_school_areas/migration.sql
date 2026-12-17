-- Bereich "Schule": Datenbanken und Spalten eines aus WebUntis angelegten Schulbereichs
CREATE TABLE "school_areas" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "connection_id" UUID,
    "databases" JSONB NOT NULL,
    "properties" JSONB NOT NULL,
    "grade_scale" TEXT NOT NULL DEFAULT '1-6',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_areas_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "school_areas_page_id_key" ON "school_areas"("page_id");
CREATE INDEX "school_areas_workspace_id_idx" ON "school_areas"("workspace_id");

ALTER TABLE "school_areas" ADD CONSTRAINT "school_areas_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_areas" ADD CONSTRAINT "school_areas_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
