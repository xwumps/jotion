-- Bereich "Schule": Hinweise bei Entfall, Vertretung und Raumänderung
ALTER TABLE "school_areas" ADD COLUMN "notify" BOOLEAN NOT NULL DEFAULT true;
-- Erst ab dem ersten Lauf wird benachrichtigt; was vorher schon im Plan stand, bleibt still
ALTER TABLE "school_areas" ADD COLUMN "notices_since" TIMESTAMPTZ(3);

-- Bereits gemeldete Änderungen: je Stunde und Status höchstens ein Hinweis
CREATE TABLE "school_notices" (
    "id" UUID NOT NULL,
    "area_id" UUID NOT NULL,
    "row_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_notices_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "school_notices_area_id_row_id_status_key" ON "school_notices"("area_id", "row_id", "status");
CREATE INDEX "school_notices_row_id_idx" ON "school_notices"("row_id");

ALTER TABLE "school_notices" ADD CONSTRAINT "school_notices_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "school_areas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_notices" ADD CONSTRAINT "school_notices_row_id_fkey" FOREIGN KEY ("row_id") REFERENCES "pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
