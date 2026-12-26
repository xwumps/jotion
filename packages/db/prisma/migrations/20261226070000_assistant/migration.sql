-- KI-Assistent: Anbieter (je Person oder für alle), Verlauf und vorgeschlagene Änderungen.
CREATE TABLE "ai_providers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "kind" TEXT NOT NULL,
    "base_url" TEXT NOT NULL,
    "secret" TEXT,
    "model" TEXT NOT NULL,
    "daily_limit" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_providers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ai_providers_user_id_key" ON "ai_providers"("user_id");
-- Ohne Nutzer: der Anbieter für alle, höchstens einer
CREATE UNIQUE INDEX "ai_providers_shared_key" ON "ai_providers"((true)) WHERE "user_id" IS NULL;

-- Anfragen je Person und Tag an den Anbieter für alle (Tageslimit)
CREATE TABLE "ai_usage" (
    "user_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "requests" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ai_usage_pkey" PRIMARY KEY ("user_id", "day")
);

CREATE TABLE "ai_chats" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "mode" TEXT NOT NULL DEFAULT 'chat',
    "page_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_chats_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_chats_user_id_workspace_id_updated_at_idx" ON "ai_chats"("user_id", "workspace_id", "updated_at");
CREATE INDEX "ai_chats_workspace_id_idx" ON "ai_chats"("workspace_id");
CREATE INDEX "ai_chats_page_id_idx" ON "ai_chats"("page_id");

CREATE TABLE "ai_messages" (
    "id" UUID NOT NULL,
    "chat_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "sources" JSONB NOT NULL DEFAULT '[]',
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_messages_chat_id_created_at_idx" ON "ai_messages"("chat_id", "created_at");

-- Vom Assistenten vorgeschlagene Änderung; ausgeführt wird sie erst nach dem Klick der Person
CREATE TABLE "ai_actions" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "target_id" UUID,
    "target_title" TEXT,
    "markdown" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "page_id" UUID,

    CONSTRAINT "ai_actions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_actions_message_id_idx" ON "ai_actions"("message_id");

ALTER TABLE "ai_providers" ADD CONSTRAINT "ai_providers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_chats" ADD CONSTRAINT "ai_chats_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_chats" ADD CONSTRAINT "ai_chats_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_chats" ADD CONSTRAINT "ai_chats_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_chat_id_fkey" FOREIGN KEY ("chat_id") REFERENCES "ai_chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_actions" ADD CONSTRAINT "ai_actions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "ai_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
