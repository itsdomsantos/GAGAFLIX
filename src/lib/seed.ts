import type { Era, TimelineMoment, Tour, TourSong, Video } from "./types";

/**
 * Starter content — used while Supabase isn't configured yet,
 * so the site works from day one. Real content is managed in /admin.
 */

export const seedEras: Era[] = [
  {
    slug: "the-fame",
    name: "The Fame",
    years: "2008 – 2009",
    description:
      "The debut that started it all: Just Dance, Poker Face and the birth of a pop phenomenon.",
    accent: "#d4af37",
    image_url: null,
    logo_url: null,
    sort: 1,
  },
  {
    slug: "the-fame-monster",
    name: "The Fame Monster",
    years: "2009 – 2010",
    description:
      "The dark twin of The Fame: Bad Romance, Telephone, Alejandro and the Monster Ball that created the Haus.",
    accent: "#b9bcc8",
    image_url: null,
    logo_url: null,
    sort: 2,
  },
  {
    slug: "born-this-way",
    name: "Born This Way",
    years: "2011 – 2012",
    description:
      "Leather, metal and an anthem of freedom. The era that founded the Little Monster nation.",
    accent: "#9fb4c7",
    image_url: null,
    logo_url: null,
    sort: 3,
  },
  {
    slug: "artpop",
    name: "ARTPOP",
    years: "2013 – 2014",
    description:
      "Pop as art, art as pop. The most experimental and misunderstood era — and beloved by the fans for it.",
    accent: "#a6e22e",
    image_url: null,
    logo_url: null,
    sort: 4,
  },
  {
    slug: "cheek-to-cheek",
    name: "Cheek to Cheek",
    years: "2014 – 2015",
    description:
      "Gaga meets Tony Bennett. A jazz standards album that proved the range behind the pop provocateur.",
    accent: "#e63946",
    image_url: null,
    logo_url: null,
    sort: 5,
  },
  {
    slug: "joanne",
    name: "Joanne",
    years: "2016 – 2017",
    description:
      "The pink hat, a soul laid bare, and Super Bowl LI. Gaga's most intimate era, dedicated to her aunt Joanne.",
    accent: "#e8a798",
    image_url: null,
    logo_url: null,
    sort: 6,
  },
  {
    slug: "a-star-is-born",
    name: "A Star Is Born",
    years: "2018 – 2019",
    description:
      "Ally, Bradley Cooper and an Oscar for 'Shallow'. Gaga conquers Hollywood.",
    accent: "#c98a4b",
    image_url: null,
    logo_url: null,
    sort: 7,
  },
  {
    slug: "chromatica",
    name: "Chromatica",
    years: "2020 – 2021",
    description:
      "Hot pink, chrome and healing dance-pop, from a mid-pandemic release to Rain On Me.",
    accent: "#ff3e9a",
    image_url: null,
    logo_url: null,
    sort: 8,
  },
  {
    slug: "love-for-sale",
    name: "Love For Sale",
    years: "2021 – 2022",
    description:
      "The second jazz record with Tony Bennett — a Cole Porter songbook and the farewell to a legendary friendship.",
    accent: "#6fc3df",
    image_url: null,
    logo_url: null,
    sort: 9,
  },
  {
    slug: "house-of-gucci",
    name: "House of Gucci",
    years: "2021",
    description:
      "Patrizia Reggiani. Father, Son and House of Gucci. Gaga's acclaimed leading role in Ridley Scott's crime saga.",
    accent: "#8f1d1d",
    image_url: null,
    logo_url: null,
    sort: 10,
  },
  {
    slug: "harlequin",
    name: "Harlequin",
    years: "2024",
    description:
      "Lee Quinzel sings the classics. The companion album to Joker: Folie à Deux, jazz Gaga at her most theatrical.",
    accent: "#c8102e",
    image_url: null,
    logo_url: null,
    sort: 11,
  },
  {
    slug: "joker",
    name: "Joker: Folie à Deux",
    years: "2024",
    description:
      "Gaga as Lee Quinzel opposite Joaquin Phoenix — madness staged as a musical.",
    accent: "#4e9d50",
    image_url: null,
    logo_url: null,
    sort: 12,
  },
  {
    slug: "mayhem",
    name: "MAYHEM",
    years: "2025 – now",
    description:
      "The return to dark, raw pop. Abracadabra, Disease, the historic Coachella headline and the chrome-gothic era this site is dressed in.",
    accent: "#e04e20",
    image_url: null,
    logo_url: null,
    sort: 13,
  },
];

const v = (
  id: string,
  title: string,
  url: string,
  type: Video["type"],
  era_slug: string,
  event: string | null,
  date: string,
  featured = false,
  is_hero = false,
): Video => ({
  id,
  title,
  url,
  type,
  era_slug,
  event,
  date,
  thumbnail_url: null,
  poster_url: null,
  tour_slug: null,
  featured,
  is_hero,
  unavailable_since: null,
  unavailable_reason: null,
  last_checked: null,
  created_at: date,
});

export const seedVideos: Video[] = [
  {
    ...v(
      "the-mayhem-ball-full",
      "The Mayhem Ball — Full Concert",
      "https://www.youtube.com/watch?v=1-eewl9V4Ps",
      "live",
      "mayhem",
      "The Mayhem Ball",
      "2025-07-16",
    ),
    tour_slug: "the-mayhem-ball",
  },
  v("abracadabra", "Abracadabra", "https://www.youtube.com/watch?v=vBynw9Isr28", "mv", "mayhem", "Official Music Video", "2025-02-03", true, true),
  v("abracadabra-snl", "Abracadabra — Saturday Night Live", "https://www.youtube.com/watch?v=NLviy39Q1A8", "live", "mayhem", "SNL 50", "2025-03-09"),
  v("disease", "Disease", "https://www.youtube.com/watch?v=fmC6b6_ovZY", "mv", "mayhem", "Official Music Video", "2024-11-01"),
  v("rain-on-me", "Rain On Me (with Ariana Grande)", "https://www.youtube.com/watch?v=AoAm4om0wTs", "mv", "chromatica", "Official Music Video", "2020-05-22"),
  v("stupid-love", "Stupid Love", "https://www.youtube.com/watch?v=5L6xyaeiV58", "mv", "chromatica", "Official Music Video", "2020-02-28"),
  v("shallow", "Shallow (with Bradley Cooper)", "https://www.youtube.com/watch?v=bo_efYhYU2A", "mv", "a-star-is-born", "A Star Is Born", "2018-09-27"),
  v("applause", "Applause", "https://www.youtube.com/watch?v=pco91kroVgQ", "mv", "artpop", "Official Music Video", "2013-08-19"),
  v("born-this-way-mv", "Born This Way", "https://www.youtube.com/watch?v=wV1FrqwZyKw", "mv", "born-this-way", "Official Music Video", "2011-02-27"),
  v("judas", "Judas", "https://www.youtube.com/watch?v=wagn8Wrmzuc", "mv", "born-this-way", "Official Music Video", "2011-05-03"),
  v("bad-romance", "Bad Romance", "https://www.youtube.com/watch?v=qrO4YZeyl0I", "mv", "the-fame-monster", "Official Music Video", "2009-11-23"),
  v("telephone", "Telephone (feat. Beyoncé)", "https://www.youtube.com/watch?v=EVBsypHzF3U", "mv", "the-fame-monster", "Official Music Video", "2010-03-15"),
  v("poker-face", "Poker Face", "https://www.youtube.com/watch?v=bESGLojNYSo", "mv", "the-fame", "Official Music Video", "2008-10-24"),
  v("just-dance", "Just Dance (feat. Colby O'Donis)", "https://www.youtube.com/watch?v=2Abk1jAONjw", "mv", "the-fame", "Official Music Video", "2008-06-17"),
  v("paparazzi", "Paparazzi", "https://www.youtube.com/watch?v=d2smz_1L2_0", "mv", "the-fame", "Official Music Video", "2009-06-08"),
  v("alejandro", "Alejandro", "https://www.youtube.com/watch?v=niqrrmev4mA", "mv", "the-fame-monster", "Official Music Video", "2010-06-08"),
];

const t = (
  id: string,
  date: string,
  title: string,
  body: string,
  era_slug: string | null,
): TimelineMoment => ({ id, date, title, body, era_slug, image_url: null });

export const seedTimeline: TimelineMoment[] = [
  t("fame-release", "2008-08-19", "The Fame", "The debut album introduces Lady Gaga to the world. Just Dance and Poker Face hit #1 in dozens of countries.", "the-fame"),
  t("fame-monster", "2009-11-18", "The Fame Monster", "Bad Romance arrives with the most iconic video of the decade, and the Monster Ball begins.", "the-fame-monster"),
  t("meat-dress", "2010-09-12", "The meat dress", "At the VMAs, Gaga accepts Video of the Year dressed in… meat. Pop culture never recovered.", "the-fame-monster"),
  t("btw-release", "2011-05-23", "Born This Way", "An anthem of acceptance selling millions: the era that named the Little Monsters and the Born This Way Foundation.", "born-this-way"),
  t("artpop-release", "2013-11-06", "ARTPOP", "Gaga fuses music, technology and performance art — flying drone dress at the artRAVE included.", "artpop"),
  t("oscars-som", "2015-02-22", "The Sound of Music tribute", "At the Oscars, Gaga silences the skeptics with a Julie Andrews tribute that relaunches her vocal career.", "artpop"),
  t("cheek-to-cheek-release", "2014-09-19", "Cheek to Cheek", "Gaga and Tony Bennett top the charts with a jazz standards album and win the Grammy for it.", "cheek-to-cheek"),
  t("joanne-release", "2016-10-21", "Joanne", "Her most personal record, dedicated to her aunt Joanne. Million Reasons becomes an instant classic.", "joanne"),
  t("super-bowl", "2017-02-05", "Super Bowl LI Halftime", "From the stadium roof into history: one of the most acclaimed halftime shows of all time.", "joanne"),
  t("asib-premiere", "2018-10-05", "A Star Is Born", "Ally is born. The film with Bradley Cooper becomes a global box-office and critical phenomenon.", "a-star-is-born"),
  t("oscar-shallow", "2019-02-24", "Oscar for Shallow", "Best Original Song — and that piano duet with Bradley Cooper that stopped the world.", "a-star-is-born"),
  t("chromatica-release", "2020-05-29", "Chromatica", "Dance-pop as healing in the middle of a pandemic. Rain On Me hands Gaga another global #1.", "chromatica"),
  t("chromatica-ball", "2022-07-17", "The Chromatica Ball", "The stadium tour finally happens — brutalist, theatrical and unforgettable.", "chromatica"),
  t("love-for-sale-release", "2021-10-01", "Love For Sale", "The final duet album with Tony Bennett — a Cole Porter songbook and a moving goodbye.", "love-for-sale"),
  t("gucci-premiere", "2021-11-24", "House of Gucci", "Gaga disappears into Patrizia Reggiani and earns worldwide acclaim in Ridley Scott's saga.", "house-of-gucci"),
  t("harlequin-release", "2024-09-27", "Harlequin", "The companion album to Joker: Folie à Deux revisits the classics through the lens of Lee Quinzel.", "harlequin"),
  t("joker-premiere", "2024-10-04", "Joker: Folie à Deux", "Lee Quinzel arrives: Gaga stars opposite Joaquin Phoenix in the musical descent into madness.", "joker"),
  t("mayhem-release", "2025-03-07", "MAYHEM", "The return to dark pop. Abracadabra and Disease dominate the charts, and the chrome-gothic aesthetic defines the era.", "mayhem"),
  t("coachella-2025", "2025-04-11", "Coachella: The Art of Personal Chaos", "A historic two-hour headline set that fans (and critics) rank among the festival's greatest ever.", "mayhem"),
];

// ------------------------------------------------------------
// Tours — a página organizada pela CRONOLOGIA do espetáculo.
// Metadados semeados para todas as digressões; a setlist-piloto
// totalmente montada é a atual Mayhem Ball (edita tudo em /admin).
// ------------------------------------------------------------

export const seedTours: Tour[] = [
  {
    slug: "the-fame-ball",
    name: "The Fame Ball Tour",
    years: "2009",
    tagline: "The pop art rave that started the road.",
    description:
      "Gaga's first headlining tour — a travelling piece of performance art through clubs and theatres, framed as an exhibition in four acts.",
    accent: "#d4af37",
    poster_url: null,
    backdrop_url: null,
    logo_url: null,
    era_slug: "the-fame",
    stats: [
      { label: "Shows", value: "69" },
      { label: "Legs", value: "3" },
      { label: "Continents", value: "3" },
    ],
    sort: 1,
  },
  {
    slug: "the-monster-ball",
    name: "The Monster Ball Tour",
    years: "2009 – 2011",
    tagline: "The night the Little Monsters were born.",
    description:
      "The tour that built the Haus. Reworked after a few months into an arena spectacular — the highest-grossing tour ever by a debut headliner at the time.",
    accent: "#b9bcc8",
    poster_url: null,
    backdrop_url: null,
    logo_url: null,
    era_slug: "the-fame-monster",
    stats: [
      { label: "Shows", value: "200+" },
      { label: "Gross", value: "$227.4M" },
      { label: "Legs", value: "3" },
    ],
    sort: 2,
  },
  {
    slug: "born-this-way-ball",
    name: "Born This Way Ball",
    years: "2012 – 2013",
    tagline: "Welcome to the Government Gaga castle.",
    description:
      "A gothic-electro fortress on stage. A worldwide stadium and arena run cut short by a hip injury — mythologised by fans ever since.",
    accent: "#9fb4c7",
    poster_url: null,
    backdrop_url: null,
    logo_url: null,
    era_slug: "born-this-way",
    stats: [
      { label: "Shows", value: "~65" },
      { label: "Continents", value: "5" },
    ],
    sort: 3,
  },
  {
    slug: "artrave-artpop-ball",
    name: "artRave: The ARTPOP Ball",
    years: "2014",
    tagline: "Pop culture, in the flesh.",
    description:
      "The album's artRAVE launch grown into a full tour — inflatable sets, aquatic worlds and the most joyful, colourful stage of the catalogue.",
    accent: "#a6e22e",
    poster_url: null,
    backdrop_url: null,
    logo_url: null,
    era_slug: "artpop",
    stats: [
      { label: "Shows", value: "45" },
      { label: "Gross", value: "$83M" },
    ],
    sort: 4,
  },
  {
    slug: "cheek-to-cheek-tour",
    name: "Cheek to Cheek Tour",
    years: "2014 – 2015",
    tagline: "Gaga & Tony Bennett, live in jazz.",
    description:
      "The jazz record taken on the road with Tony Bennett — big band, standards and the vocal range behind the pop provocateur.",
    accent: "#e63946",
    poster_url: null,
    backdrop_url: null,
    logo_url: null,
    era_slug: "cheek-to-cheek",
    stats: [
      { label: "Shows", value: "36" },
      { label: "With", value: "Tony Bennett" },
    ],
    sort: 5,
  },
  {
    slug: "joanne-world-tour",
    name: "Joanne World Tour",
    years: "2017 – 2018",
    tagline: "A soul laid bare, arena by arena.",
    description:
      "Following the Super Bowl LI halftime, an arena tour balancing the intimacy of Joanne with the anthems that made her.",
    accent: "#e8a798",
    poster_url: null,
    backdrop_url: null,
    logo_url: null,
    era_slug: "joanne",
    stats: [
      { label: "Shows", value: "84" },
      { label: "Gross", value: "$95M" },
    ],
    sort: 6,
  },
  {
    slug: "enigma-jazz-piano",
    name: "Enigma + Jazz & Piano",
    years: "2018 – 2024",
    tagline: "The Las Vegas residency.",
    description:
      "Two shows in one residency at the Park MGM: Enigma, a futuristic pop odyssey, and Jazz & Piano, the standards stripped back to voice and keys.",
    accent: "#ff3e9a",
    poster_url: null,
    backdrop_url: null,
    logo_url: null,
    era_slug: "chromatica",
    stats: [
      { label: "Residency", value: "Las Vegas" },
      { label: "Two shows", value: "Enigma · Jazz" },
    ],
    sort: 7,
  },
  {
    slug: "the-chromatica-ball",
    name: "The Chromatica Ball",
    years: "2022",
    tagline: "Six chapters of a brutalist dream.",
    description:
      "The stadium tour Chromatica always deserved — a monolithic, sci-fi cathedral staged across six acts, and one of 2022's biggest tours.",
    accent: "#ff3e9a",
    poster_url: null,
    backdrop_url: null,
    logo_url: null,
    era_slug: "chromatica",
    stats: [
      { label: "Shows", value: "20" },
      { label: "Gross", value: "$112.4M" },
      { label: "Attendance", value: "845k" },
    ],
    sort: 8,
  },
  {
    slug: "the-mayhem-ball",
    name: "The Mayhem Ball",
    years: "2025 – 2026",
    tagline: "Of velvet, vice and a gothic dream.",
    description:
      "The chrome-gothic era live: a theatrical arena show in four acts, a finale and an encore, threading MAYHEM through the whole Gaga canon.",
    accent: "#e04e20",
    poster_url: null,
    backdrop_url: null,
    logo_url: null,
    era_slug: "mayhem",
    stats: [
      { label: "Years", value: "2025–2026" },
      { label: "Acts", value: "4 + finale & encore" },
      { label: "Status", value: "Completed" },
    ],
    sort: 9,
  },
];

/**
 * Setlist completa: The Mayhem Ball (2025–2026). Todos os 45 momentos ligados ao
 * vídeo do concerto completo com timestamp exato (`start_seconds`).
 */
const s = (
  position: number,
  song: string,
  note: string | null = null,
  start_seconds: number | null = null,
  video_id: string | null = "the-mayhem-ball-full",
): TourSong => ({
  id: `mayhem-${position}`,
  tour_slug: "the-mayhem-ball",
  position,
  song,
  note,
  video_id,
  start_seconds,
});

export const seedSetlist: TourSong[] = [
  s(1, "Opening Credits", "Opening", 0),
  s(2, "Manifesto of MAYHEM", "Opening", 88),
  s(3, "Operatic Aria", "Opening", 173),
  s(4, "Overture", "Act I — Of Velvet and Vice", 244),
  s(5, "Bloody Mary", "Act I — Of Velvet and Vice", 288),
  s(6, "Abracadabra", "Act I — Of Velvet and Vice", 378),
  s(7, "Judas", "Act I — Of Velvet and Vice", 604),
  s(8, "Aura", "Act I — Of Velvet and Vice", 743),
  s(9, "Scheiße", "Act I — Of Velvet and Vice", 802),
  s(10, "Garden of Eden", "Act I — Of Velvet and Vice", 1000),
  s(11, "Mother MAYHEM Speech", "Act I — Of Velvet and Vice", 1286),
  s(12, "Poker Face", "Act I — Of Velvet and Vice", 1330),
  s(13, "Off With Her Head (Interlude)", "Act I — Of Velvet and Vice", 1577),
  s(14, "Abracadabra (Gesaffelstein Remix) (Interlude)", "Act I — Of Velvet and Vice", 1653),
  s(15, "Gothic Band Jam (Interlude)", "Act I — Of Velvet and Vice", 1782),
  s(16, "Perfect Celebrity", "Act II — And She Fell Into a Gothic Dream", 1833),
  s(17, "Disease", "Act II — And She Fell Into a Gothic Dream", 2001),
  s(18, "Paparazzi", "Act II — And She Fell Into a Gothic Dream", 2273),
  s(19, "LoveGame", "Act II — And She Fell Into a Gothic Dream", 2596),
  s(20, "Alejandro", "Act II — And She Fell Into a Gothic Dream", 2827),
  s(21, "The Beast", "Act II — And She Fell Into a Gothic Dream", 2991),
  s(22, "Gothic Metal Jam (Interlude)", "Act II — And She Fell Into a Gothic Dream", 3226),
  s(23, "Gesaffelstein x Tosh Jam (Interlude)", "Act II — And She Fell Into a Gothic Dream", 3368),
  s(24, "Killah", "Act III — The Beautiful Nightmare That Knows Her Name", 3477),
  s(25, "Zombieboy", "Act III — The Beautiful Nightmare That Knows Her Name", 3721),
  s(26, "The Dead Dance", "Act III — The Beautiful Nightmare That Knows Her Name", 3953),
  s(27, "LoveDrug", "Act III — The Beautiful Nightmare That Knows Her Name", 4230),
  s(28, "Applause", "Act III — The Beautiful Nightmare That Knows Her Name", 4411),
  s(29, "Just Dance", "Act III — The Beautiful Nightmare That Knows Her Name", 4525),
  s(30, "Dance or Die (Interlude)", "Act III — The Beautiful Nightmare That Knows Her Name", 4653),
  s(31, "Shadow of a Man", "Act IV — Every Chessboard Has Two Queens", 4785),
  s(32, "Kill for Love", "Act IV — Every Chessboard Has Two Queens", 5016),
  s(33, "Summerboy", "Act IV — Every Chessboard Has Two Queens", 5168),
  s(34, "Born This Way", "Act IV — Every Chessboard Has Two Queens", 5296),
  s(35, "Million Reasons", "Act IV — Every Chessboard Has Two Queens", 5662),
  s(36, "Shallow", "Act IV — Every Chessboard Has Two Queens", 5874),
  s(37, "Die With a Smile", "Act IV — Every Chessboard Has Two Queens", 6128),
  s(38, "Dance in the Dark (Acoustic)", "Act IV — Every Chessboard Has Two Queens", 6473),
  s(39, "Is That Alright?", "Act IV — Every Chessboard Has Two Queens", 6770),
  s(40, "Vanish Into You", "Act IV — Every Chessboard Has Two Queens", 7022),
  s(41, "Ambient Piano (Interlude)", "Act IV — Every Chessboard Has Two Queens", 7271),
  s(42, "Monsters Never Die", "Act IV — Every Chessboard Has Two Queens", 7361),
  s(43, "Bad Romance", "Finale — Eternal Aria of the Monster Heart", 7391),
  s(44, "Credits", "Finale — Eternal Aria of the Monster Heart", 7770),
  s(45, "How Bad Do U Want Me", "Encore", 7857),
];
