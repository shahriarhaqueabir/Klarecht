-- sql_practice_examples.sql
-- Run with: python scripts/sql_practice.py --file scripts/sql_practice_examples.sql
-- Or inside shell: .read scripts/sql_practice_examples.sql

-- 1. Basic counts
SELECT 'laws' AS table_name, COUNT(*) AS rows FROM laws
UNION ALL SELECT 'norms', COUNT(*) FROM norms
UNION ALL SELECT 'bookmarks', COUNT(*) FROM bookmarks;

-- 2. Laws by category
SELECT category, COUNT(*) AS n
FROM laws
GROUP BY category
ORDER BY n DESC;

-- 3. A specific law with its norms
SELECT n.id, n.norm_id, substr(n.content,1,120) AS preview
FROM norms n
WHERE n.law_key = 'BGB'
ORDER BY n.id
LIMIT 10;

-- 4. Join laws + norms
SELECT l.key, l.title, COUNT(n.id) AS norm_count
FROM laws l
LEFT JOIN norms n ON n.law_key = l.key
GROUP BY l.key
ORDER BY norm_count DESC
LIMIT 10;

-- 5. Full-text search (trigram)
SELECT n.law_key, n.norm_id, snippet(norms_fts, 3, '[', ']', '…', 12) AS snippet
FROM norms_fts
JOIN norms n ON n.id = norms_fts.rowid
WHERE norms_fts MATCH 'Miete'
LIMIT 10;

-- 6. FTS with law filter
SELECT n.law_key, n.norm_id
FROM norms_fts
JOIN norms n ON n.id = norms_fts.rowid
WHERE norms_fts MATCH 'Kündigung' AND n.law_key = 'BGB'
LIMIT 10;

-- 7. Bookmarks with folders
SELECT b.id, b.law_key, b.norm_id, f.name AS folder, f.status
FROM bookmarks b
LEFT JOIN bookmark_folders f ON f.id = b.folder_id
ORDER BY b.added_at DESC
LIMIT 10;

-- 8. Conversations and messages
SELECT c.id, c.title, COUNT(m.id) AS msg_count
FROM conversations c
LEFT JOIN messages m ON m.conversation_id = c.id
GROUP BY c.id
ORDER BY c.created_at DESC
LIMIT 10;

-- 9. Rights guides
SELECT slug, title_en, category FROM rights_guides ORDER BY category, slug;

-- 10. Subquery: laws with more norms than average
SELECT key, title, cnt
FROM (
  SELECT l.key, l.title, COUNT(n.id) AS cnt
  FROM laws l LEFT JOIN norms n ON n.law_key = l.key
  GROUP BY l.key
)
WHERE cnt > (SELECT AVG(c) FROM (SELECT COUNT(*) AS c FROM norms GROUP BY law_key))
ORDER BY cnt DESC
LIMIT 10;

-- 11. Window function: rank norms within a law by length
SELECT law_key, norm_id, length(content) AS len,
       RANK() OVER (PARTITION BY law_key ORDER BY length(content) DESC) AS rnk
FROM norms
WHERE law_key = 'BGB'
ORDER BY len DESC
LIMIT 10;

-- 12. Case-insensitive LIKE
SELECT key, title FROM laws WHERE title LIKE '%miete%' COLLATE NOCASE LIMIT 10;
