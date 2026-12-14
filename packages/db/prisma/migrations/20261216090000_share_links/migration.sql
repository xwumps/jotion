-- 1.3.8: Freigabelinks mit Stufe (ansehen, kommentieren, bearbeiten), Ablauf und Gästen ohne Konto
ALTER TYPE "WorkspaceRole" ADD VALUE IF NOT EXISTS 'GUEST';

ALTER TABLE "users" ADD COLUMN "is_guest" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "share_links" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "page_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "level" "PermissionLevel" NOT NULL,
    "label" TEXT,
    "expires_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "share_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "share_links_token_key" ON "share_links"("token");
CREATE INDEX "share_links_page_id_idx" ON "share_links"("page_id");
CREATE INDEX "share_links_workspace_id_idx" ON "share_links"("workspace_id");
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "share_link_guests" (
    "link_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "share_link_guests_pkey" PRIMARY KEY ("link_id","user_id")
);

CREATE INDEX "share_link_guests_user_id_idx" ON "share_link_guests"("user_id");
ALTER TABLE "share_link_guests" ADD CONSTRAINT "share_link_guests_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "share_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "share_link_guests" ADD CONSTRAINT "share_link_guests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Bisherige Lese-Links bleiben gültig (gleiches Token, Stufe "ansehen")
INSERT INTO "share_links" ("id", "workspace_id", "page_id", "token", "level", "created_by_id", "created_at")
SELECT gen_random_uuid(), p."workspace_id", l."page_id", l."token", 'view', l."created_by_id", l."created_at"
  FROM "page_share_links" l JOIN "pages" p ON p."id" = l."page_id";

DROP TABLE "page_share_links";

-- Rechte: Gäste sehen nur, was ihnen ein gültiger Link freigibt (höchste Stufe gewinnt).
-- Die Rolle wird als Text verglichen, weil der neue Enum-Wert in dieser Transaktion noch nicht
-- verwendet werden darf.
CREATE OR REPLACE FUNCTION jotion_page_level(p_path ltree, p_scope "PageScope", p_owner uuid, p_workspace uuid, p_user uuid)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN EXISTS (
      SELECT 1 FROM workspace_members m
       WHERE m.workspace_id = p_workspace AND m.user_id = p_user AND m.role::text = 'GUEST')
  THEN COALESCE(
    (SELECT l.level::text
       FROM share_link_guests g
       JOIN share_links l ON l.id = g.link_id
       JOIN pages a ON a.id = l.page_id
      WHERE g.user_id = p_user
        AND l.workspace_id = p_workspace
        AND a.path @> p_path
        AND a.deleted_at IS NULL
        AND (l.expires_at IS NULL OR l.expires_at > now())
      ORDER BY jotion_level_rank(l.level::text) DESC
      LIMIT 1),
    'none')
  ELSE COALESCE(
    CASE WHEN p_scope = 'TEAM' AND EXISTS (
      SELECT 1 FROM workspace_members m
       WHERE m.workspace_id = p_workspace AND m.user_id = p_user AND m.role::text = 'OWNER') THEN 'full' END,
    CASE WHEN p_scope = 'PRIVATE' AND p_owner = p_user THEN 'full' END,
    (SELECT pp.level::text
       FROM page_permissions pp JOIN pages a ON a.id = pp.page_id
      WHERE pp.workspace_id = p_workspace
        AND a.path @> p_path
        AND (pp.user_id = p_user OR (pp.user_id IS NULL AND p_scope = 'TEAM'))
      ORDER BY nlevel(a.path) DESC, (pp.user_id IS NULL) ASC
      LIMIT 1),
    CASE WHEN p_scope = 'TEAM' THEN 'full' ELSE 'none' END)
  END
$$;
