-- Kochbuch: Rezepte, Essensplan und gemeinsame Einkaufsliste eines Workspace.
-- CreateTable
CREATE TABLE "recipes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "owner_id" UUID,
    "created_by_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "image" TEXT,
    "source_url" TEXT,
    "source_name" TEXT,
    "category" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "servings" INTEGER,
    "servings_unit" TEXT,
    "prep_minutes" INTEGER,
    "total_minutes" INTEGER,
    "ingredients" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "steps" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "nutrition" JSONB,
    "note" TEXT NOT NULL DEFAULT '',
    "last_cooked_on" DATE,
    "cooked_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recipes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recipe_marks" (
    "user_id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "rating" SMALLINT,

    CONSTRAINT "recipe_marks_pkey" PRIMARY KEY ("user_id","recipe_id")
);

-- CreateTable
CREATE TABLE "meals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "slot" TEXT NOT NULL,
    "recipe_id" UUID,
    "text" TEXT,
    "servings" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shopping_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "parts" JSONB NOT NULL DEFAULT '[]',
    "department" TEXT NOT NULL DEFAULT 'other',
    "recipe_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "done_at" TIMESTAMPTZ(3),
    "done_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shopping_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recipes_workspace_id_idx" ON "recipes"("workspace_id");

-- CreateIndex
CREATE INDEX "recipes_owner_id_idx" ON "recipes"("owner_id");

-- CreateIndex
CREATE INDEX "recipes_created_by_id_idx" ON "recipes"("created_by_id");

-- CreateIndex
CREATE INDEX "recipe_marks_recipe_id_idx" ON "recipe_marks"("recipe_id");

-- CreateIndex
CREATE INDEX "meals_workspace_id_day_idx" ON "meals"("workspace_id", "day");

-- CreateIndex
CREATE INDEX "meals_recipe_id_idx" ON "meals"("recipe_id");

-- CreateIndex
CREATE INDEX "shopping_items_workspace_id_key_idx" ON "shopping_items"("workspace_id", "key");

-- CreateIndex
CREATE INDEX "shopping_items_done_by_id_idx" ON "shopping_items"("done_by_id");

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_marks" ADD CONSTRAINT "recipe_marks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recipe_marks" ADD CONSTRAINT "recipe_marks_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meals" ADD CONSTRAINT "meals_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meals" ADD CONSTRAINT "meals_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_items_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_items_done_by_id_fkey" FOREIGN KEY ("done_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Dieselbe Ware steht nur einmal offen auf der Liste, auch wenn zwei Personen gleichzeitig eintragen
CREATE UNIQUE INDEX "shopping_items_open_key" ON "shopping_items"("workspace_id", "key") WHERE "done_at" IS NULL;
