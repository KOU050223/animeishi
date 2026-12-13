-- 視聴傾向分析の genres_json に残る v1 形式（ジャンル名の配列）を、
-- v2 形式（{"v":2,"genres":[...],"sections":[]}）に揃える。読み込み側の v1 分岐を消すため。
UPDATE `analyses`
SET `genres_json` = json_object('v', 2, 'genres', json(`genres_json`), 'sections', json_array())
WHERE `genres_json` IS NOT NULL
  AND json_valid(`genres_json`)
  AND json_type(`genres_json`) = 'array';
