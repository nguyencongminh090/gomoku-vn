-- Drop retired forum tables (forum_reports, forum_posts, forum_threads)
-- and clear any news.link values that pointed into /forum.
DROP TABLE IF EXISTS forum_reports;
DROP TABLE IF EXISTS forum_posts;
DROP TABLE IF EXISTS forum_threads;
UPDATE news SET link = NULL WHERE link = '/forum' OR link LIKE '/forum/%';
