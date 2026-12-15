ALTER TABLE games ADD COLUMN opening_record TEXT
  CHECK (opening_record IN (
    'ordinary', 'swap2_pending',
    'swap2_3_black', 'swap2_3_white',
    'swap2_5_black', 'swap2_5_white'
  ));
ALTER TABLE tournament_games ADD COLUMN opening_record TEXT
  CHECK (opening_record IN (
    'ordinary', 'swap2_pending',
    'swap2_3_black', 'swap2_3_white',
    'swap2_5_black', 'swap2_5_white'
  ));
