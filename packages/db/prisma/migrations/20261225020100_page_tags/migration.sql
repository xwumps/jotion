-- Tags (#schule/mathe) aus dem Text der Seiten. Abgeleitet wie "blocks": die API schreibt sie bei
-- jeder Änderung des Inhalts neu.
CREATE TABLE "page_tags" (
    "page_id" UUID NOT NULL,
    "tag" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "block_id" TEXT NOT NULL,

    CONSTRAINT "page_tags_pkey" PRIMARY KEY ("page_id", "tag")
);
CREATE INDEX "page_tags_tag_idx" ON "page_tags"("tag" text_pattern_ops);
ALTER TABLE "page_tags" ADD CONSTRAINT "page_tags_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Vorhandene Texte übernehmen, nach denselben Regeln wie findTags in packages/editor (nicht nur
-- Ziffern, keine Hex-Farben wie #fff, kein Codeblock)
INSERT INTO "page_tags" ("page_id", "tag", "label", "block_id")
SELECT DISTINCT ON (found.page_id, lower(found.label))
       found.page_id, lower(found.label), found.label, found.block_id
  FROM (SELECT b.page_id, b.id AS block_id, b.position,
               normalize(regexp_replace(regexp_replace(m[1], '/{2,}', '/', 'g'), '^/|[-/]+$', '', 'g'), NFC) AS label
          FROM "blocks" b,
               regexp_matches(b.plain_text, '(?:^|[\s(\[,;"„“''])#([^\s#,;:.!?()\[\]{}"„“”''’<>|\\*`~=+&%$§@^…]+)', 'g') m
         WHERE b.type <> 'codeBlock' AND b.plain_text LIKE '%#%') found
 WHERE found.label <> '' AND length(found.label) <= 100
   AND found.label !~ '^[0-9/_-]+$'
   AND found.label !~* '^([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$'
 ORDER BY found.page_id, lower(found.label), found.position;
