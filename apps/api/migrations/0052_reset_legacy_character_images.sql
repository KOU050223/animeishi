-- 補完元が AniList だったころの画像と、壊れた Kitsu 派生画像（#474）を保存した
-- 2026-11-15 より前のキャッシュを未解決に戻す。次の GET /works/:id/characters で取り直す。
UPDATE annict_characters
SET image_url = NULL
WHERE image_url LIKE '%://%anilist.co/%'
   OR image_url LIKE '%://%anili.st/%'
   OR (
     image_url LIKE '%kitsu.%/character/%/image/%'
     AND (
       image_url LIKE '%/image/tiny-%'
       OR image_url LIKE '%/image/small-%'
       OR image_url LIKE '%/image/medium-%'
       OR image_url LIKE '%/image/large-%'
     )
     AND updated_at < 1794700800
   );
