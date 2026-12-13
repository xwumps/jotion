-- 1.3.6: Erinnerungen an Datumswerte von Datenbankzeilen (je Nutzer)
-- CreateTable
CREATE TABLE "date_reminders" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "row_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "offset" TEXT NOT NULL,
    "time_zone" TEXT NOT NULL,
    "fired_for" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "date_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "date_reminders_row_id_property_id_user_id_key" ON "date_reminders"("row_id", "property_id", "user_id");

-- CreateIndex
CREATE INDEX "date_reminders_user_id_idx" ON "date_reminders"("user_id");

-- AddForeignKey
ALTER TABLE "date_reminders" ADD CONSTRAINT "date_reminders_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "date_reminders" ADD CONSTRAINT "date_reminders_row_id_fkey" FOREIGN KEY ("row_id") REFERENCES "pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "date_reminders" ADD CONSTRAINT "date_reminders_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "db_properties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "date_reminders" ADD CONSTRAINT "date_reminders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
