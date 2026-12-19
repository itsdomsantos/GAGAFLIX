-- ============================================================
-- One-shot migration: Update artRave: The ARTPOP Ball setlist
-- + 36 timestamped tracks linked to https://www.youtube.com/watch?v=hAbogzTZUIU
-- Run once in Supabase Dashboard → SQL Editor → New query → Run
-- ============================================================

alter table public.tour_setlist
  add column if not exists start_seconds integer;

do $$
declare
  v_id uuid;
begin
  select id into v_id
  from public.videos
  where url like '%hAbogzTZUIU%'
  order by created_at asc
  limit 1;

  if v_id is null then
    insert into public.videos (
      title, url, type, era_slug, tour_slug, event, date, thumbnail_url, featured, is_hero
    ) values (
      'artRave: The ARTPOP Ball — Live from Paris (Full Concert)',
      'https://www.youtube.com/watch?v=hAbogzTZUIU',
      'live',
      'artpop',
      'artrave-artpop-ball',
      'artRave: The ARTPOP Ball · Paris',
      '2014-11-24',
      'https://i.ytimg.com/vi/hAbogzTZUIU/hqdefault.jpg',
      false,
      false
    )
    returning id into v_id;
  else
    update public.videos
    set tour_slug = 'artrave-artpop-ball',
        era_slug = coalesce(era_slug, 'artpop')
    where id = v_id;
  end if;

  delete from public.tour_setlist where tour_slug = 'artrave-artpop-ball';

  insert into public.tour_setlist (tour_slug, position, song, note, video_id, start_seconds) values
    ('artrave-artpop-ball', 1, 'Pre-show: Art Installation', 'Pre-Show', v_id, 0),
    ('artrave-artpop-ball', 2, 'artRAVE Intro', 'Act I — Welcome to the artRAVE', v_id, 1820),
    ('artrave-artpop-ball', 3, 'ARTPOP', 'Act I — Welcome to the artRAVE', v_id, 2132),
    ('artrave-artpop-ball', 4, 'G.U.Y.', 'Act I — Welcome to the artRAVE', v_id, 2443),
    ('artrave-artpop-ball', 5, 'Donatella', 'Act I — Welcome to the artRAVE', v_id, 2648),
    ('artrave-artpop-ball', 6, 'Interlude I', 'Act II — Venus', v_id, 2842),
    ('artrave-artpop-ball', 7, 'What''s Up Paris', 'Act II — Venus', v_id, 2970),
    ('artrave-artpop-ball', 8, 'Venus', 'Act II — Venus', v_id, 3054),
    ('artrave-artpop-ball', 9, 'Welcome to the artRAVE', 'Act II — Venus', v_id, 3320),
    ('artrave-artpop-ball', 10, 'MANiCURE', 'Act II — Venus', v_id, 3615),
    ('artrave-artpop-ball', 11, 'Interlude II', 'Act III — Pop Classics', v_id, 3846),
    ('artrave-artpop-ball', 12, 'Just Dance', 'Act III — Pop Classics', v_id, 3913),
    ('artrave-artpop-ball', 13, 'Poker Face', 'Act III — Pop Classics', v_id, 4105),
    ('artrave-artpop-ball', 14, 'Telephone', 'Act III — Pop Classics', v_id, 4227),
    ('artrave-artpop-ball', 15, 'Interlude III: PARTYNAUSEOUS', 'Act IV — Rave & Piano', v_id, 4355),
    ('artrave-artpop-ball', 16, 'Paparazzi', 'Act IV — Rave & Piano', v_id, 4505),
    ('artrave-artpop-ball', 17, 'Do What U Want', 'Act IV — Rave & Piano', v_id, 4659),
    ('artrave-artpop-ball', 18, 'Dope', 'Act IV — Rave & Piano', v_id, 5033),
    ('artrave-artpop-ball', 19, 'Yoü and I', 'Act IV — Rave & Piano', v_id, 5736),
    ('artrave-artpop-ball', 20, 'Fan Mail', 'Act IV — Rave & Piano', v_id, 6060),
    ('artrave-artpop-ball', 21, 'Born This Way', 'Act IV — Rave & Piano', v_id, 6536),
    ('artrave-artpop-ball', 22, 'Interlude IV: Jewels N'' Drugs', 'Act V — Rave Finale', v_id, 6915),
    ('artrave-artpop-ball', 23, 'The Edge of Glory', 'Act V — Rave Finale', v_id, 7094),
    ('artrave-artpop-ball', 24, 'Judas', 'Act V — Rave Finale', v_id, 7154),
    ('artrave-artpop-ball', 25, 'Aura', 'Act V — Rave Finale', v_id, 7248),
    ('artrave-artpop-ball', 26, 'Sexxx Dreams', 'Act V — Rave Finale', v_id, 7355),
    ('artrave-artpop-ball', 27, 'Mary Jane Holland', 'Act V — Rave Finale', v_id, 7533),
    ('artrave-artpop-ball', 28, 'Alejandro', 'Act V — Rave Finale', v_id, 7735),
    ('artrave-artpop-ball', 29, 'Bang Bang (My Baby Shot Me Down)', 'Act V — Rave Finale', v_id, 7922),
    ('artrave-artpop-ball', 30, 'Interlude V (Beer)', 'Act VI — The Rave', v_id, 8310),
    ('artrave-artpop-ball', 31, 'Bad Romance', 'Act VI — The Rave', v_id, 8536),
    ('artrave-artpop-ball', 32, 'Applause', 'Act VI — The Rave', v_id, 9060),
    ('artrave-artpop-ball', 33, 'Swine', 'Act VI — The Rave', v_id, 9357),
    ('artrave-artpop-ball', 34, 'Interlude VI', 'Encore', v_id, 9532),
    ('artrave-artpop-ball', 35, 'Gypsy', 'Encore', v_id, 9947),
    ('artrave-artpop-ball', 36, 'Outro & Backstage', 'Encore', v_id, 10414);
end $$;
