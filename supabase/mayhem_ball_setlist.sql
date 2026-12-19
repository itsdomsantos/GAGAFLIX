-- ============================================================
-- One-shot migration: Update The Mayhem Ball (completed 2025–2026)
-- + full 45-track setlist linked to https://www.youtube.com/watch?v=1-eewl9V4Ps
-- Run once in Supabase Dashboard → SQL Editor → New query → Run
-- ============================================================

-- 1. Add chapter timestamp support to tour_setlist
alter table public.tour_setlist
  add column if not exists start_seconds integer;

-- 2. Mark The Mayhem Ball as completed (2025 – 2026)
update public.tours
set
  years = '2025 – 2026',
  description = 'The chrome-gothic era live: a theatrical arena show in four acts, a finale and an encore, threading MAYHEM through the whole Gaga canon.',
  stats = '[{"label":"Years","value":"2025–2026"},{"label":"Acts","value":"4 + finale & encore"},{"label":"Status","value":"Completed"}]'::jsonb
where slug = 'the-mayhem-ball';

-- 3. Reuse or insert the single Full Concert video and populate all 45 timestamped tracks
do $$
declare
  v_id uuid;
begin
  select id into v_id
  from public.videos
  where url like '%1-eewl9V4Ps%'
  order by created_at asc
  limit 1;

  if v_id is null then
    insert into public.videos (
      title, url, type, era_slug, tour_slug, event, thumbnail_url, featured, is_hero
    ) values (
      'The Mayhem Ball — Full Concert',
      'https://www.youtube.com/watch?v=1-eewl9V4Ps',
      'live',
      'mayhem',
      'the-mayhem-ball',
      'The Mayhem Ball',
      'https://i.ytimg.com/vi/1-eewl9V4Ps/hqdefault.jpg',
      false,
      false
    )
    returning id into v_id;
  else
    update public.videos
    set tour_slug = 'the-mayhem-ball',
        era_slug = coalesce(era_slug, 'mayhem')
    where id = v_id;
  end if;

  delete from public.tour_setlist where tour_slug = 'the-mayhem-ball';

  insert into public.tour_setlist (tour_slug, position, song, note, video_id, start_seconds) values
    ('the-mayhem-ball', 1, 'Opening Credits', 'Opening', v_id, 0),
    ('the-mayhem-ball', 2, 'Manifesto of MAYHEM', 'Opening', v_id, 88),
    ('the-mayhem-ball', 3, 'Operatic Aria', 'Opening', v_id, 173),
    ('the-mayhem-ball', 4, 'Overture', 'Act I — Of Velvet and Vice', v_id, 244),
    ('the-mayhem-ball', 5, 'Bloody Mary', 'Act I — Of Velvet and Vice', v_id, 288),
    ('the-mayhem-ball', 6, 'Abracadabra', 'Act I — Of Velvet and Vice', v_id, 378),
    ('the-mayhem-ball', 7, 'Judas', 'Act I — Of Velvet and Vice', v_id, 604),
    ('the-mayhem-ball', 8, 'Aura', 'Act I — Of Velvet and Vice', v_id, 743),
    ('the-mayhem-ball', 9, 'Scheiße', 'Act I — Of Velvet and Vice', v_id, 802),
    ('the-mayhem-ball', 10, 'Garden of Eden', 'Act I — Of Velvet and Vice', v_id, 1000),
    ('the-mayhem-ball', 11, 'Mother MAYHEM Speech', 'Act I — Of Velvet and Vice', v_id, 1286),
    ('the-mayhem-ball', 12, 'Poker Face', 'Act I — Of Velvet and Vice', v_id, 1330),
    ('the-mayhem-ball', 13, 'Off With Her Head (Interlude)', 'Act I — Of Velvet and Vice', v_id, 1577),
    ('the-mayhem-ball', 14, 'Abracadabra (Gesaffelstein Remix) (Interlude)', 'Act I — Of Velvet and Vice', v_id, 1653),
    ('the-mayhem-ball', 15, 'Gothic Band Jam (Interlude)', 'Act I — Of Velvet and Vice', v_id, 1782),
    ('the-mayhem-ball', 16, 'Perfect Celebrity', 'Act II — And She Fell Into a Gothic Dream', v_id, 1833),
    ('the-mayhem-ball', 17, 'Disease', 'Act II — And She Fell Into a Gothic Dream', v_id, 2001),
    ('the-mayhem-ball', 18, 'Paparazzi', 'Act II — And She Fell Into a Gothic Dream', v_id, 2273),
    ('the-mayhem-ball', 19, 'LoveGame', 'Act II — And She Fell Into a Gothic Dream', v_id, 2596),
    ('the-mayhem-ball', 20, 'Alejandro', 'Act II — And She Fell Into a Gothic Dream', v_id, 2827),
    ('the-mayhem-ball', 21, 'The Beast', 'Act II — And She Fell Into a Gothic Dream', v_id, 2991),
    ('the-mayhem-ball', 22, 'Gothic Metal Jam (Interlude)', 'Act II — And She Fell Into a Gothic Dream', v_id, 3226),
    ('the-mayhem-ball', 23, 'Gesaffelstein x Tosh Jam (Interlude)', 'Act II — And She Fell Into a Gothic Dream', v_id, 3368),
    ('the-mayhem-ball', 24, 'Killah', 'Act III — The Beautiful Nightmare That Knows Her Name', v_id, 3477),
    ('the-mayhem-ball', 25, 'Zombieboy', 'Act III — The Beautiful Nightmare That Knows Her Name', v_id, 3721),
    ('the-mayhem-ball', 26, 'The Dead Dance', 'Act III — The Beautiful Nightmare That Knows Her Name', v_id, 3953),
    ('the-mayhem-ball', 27, 'LoveDrug', 'Act III — The Beautiful Nightmare That Knows Her Name', v_id, 4230),
    ('the-mayhem-ball', 28, 'Applause', 'Act III — The Beautiful Nightmare That Knows Her Name', v_id, 4411),
    ('the-mayhem-ball', 29, 'Just Dance', 'Act III — The Beautiful Nightmare That Knows Her Name', v_id, 4525),
    ('the-mayhem-ball', 30, 'Dance or Die (Interlude)', 'Act III — The Beautiful Nightmare That Knows Her Name', v_id, 4653),
    ('the-mayhem-ball', 31, 'Shadow of a Man', 'Act IV — Every Chessboard Has Two Queens', v_id, 4785),
    ('the-mayhem-ball', 32, 'Kill for Love', 'Act IV — Every Chessboard Has Two Queens', v_id, 5016),
    ('the-mayhem-ball', 33, 'Summerboy', 'Act IV — Every Chessboard Has Two Queens', v_id, 5168),
    ('the-mayhem-ball', 34, 'Born This Way', 'Act IV — Every Chessboard Has Two Queens', v_id, 5296),
    ('the-mayhem-ball', 35, 'Million Reasons', 'Act IV — Every Chessboard Has Two Queens', v_id, 5662),
    ('the-mayhem-ball', 36, 'Shallow', 'Act IV — Every Chessboard Has Two Queens', v_id, 5874),
    ('the-mayhem-ball', 37, 'Die With a Smile', 'Act IV — Every Chessboard Has Two Queens', v_id, 6128),
    ('the-mayhem-ball', 38, 'Dance in the Dark (Acoustic)', 'Act IV — Every Chessboard Has Two Queens', v_id, 6473),
    ('the-mayhem-ball', 39, 'Is That Alright?', 'Act IV — Every Chessboard Has Two Queens', v_id, 6770),
    ('the-mayhem-ball', 40, 'Vanish Into You', 'Act IV — Every Chessboard Has Two Queens', v_id, 7022),
    ('the-mayhem-ball', 41, 'Ambient Piano (Interlude)', 'Act IV — Every Chessboard Has Two Queens', v_id, 7271),
    ('the-mayhem-ball', 42, 'Monsters Never Die', 'Act IV — Every Chessboard Has Two Queens', v_id, 7361),
    ('the-mayhem-ball', 43, 'Bad Romance', 'Finale — Eternal Aria of the Monster Heart', v_id, 7391),
    ('the-mayhem-ball', 44, 'Credits', 'Finale — Eternal Aria of the Monster Heart', v_id, 7770),
    ('the-mayhem-ball', 45, 'How Bad Do U Want Me', 'Encore', v_id, 7857);
end $$;
