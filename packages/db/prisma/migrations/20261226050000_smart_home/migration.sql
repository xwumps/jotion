-- Zuhause: Verbindung zu Home Assistant und ausgewählte Geräte, persönlich je Nutzer.
CREATE TABLE "smart_home_connections" (
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "secret" TEXT,
    "denied" BOOLEAN NOT NULL DEFAULT false,
    "rooms" BOOLEAN NOT NULL DEFAULT true,
    "focus_start" TEXT,
    "focus_end" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "smart_home_connections_pkey" PRIMARY KEY ("user_id")
);

CREATE TABLE "smart_home_entities" (
    "user_id" UUID NOT NULL,
    "entity_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT NOT NULL,
    "area" TEXT,

    CONSTRAINT "smart_home_entities_pkey" PRIMARY KEY ("user_id", "entity_id")
);

ALTER TABLE "smart_home_connections" ADD CONSTRAINT "smart_home_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "smart_home_entities" ADD CONSTRAINT "smart_home_entities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "smart_home_connections"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
