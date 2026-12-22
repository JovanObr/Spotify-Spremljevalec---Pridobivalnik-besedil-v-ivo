// Slovenian interface text. Same shape as the English in strings.ts, which
// TypeScript checks: a missing or misspelt key fails the build.

import type { Strings } from "./strings";

/**
 * Slovenian has four plural forms, chosen by the last two digits:
 * 1 (ena pesem), 2 (dve pesmi), 3-4 (tri pesmi), 5+ and 0 (pet pesmi).
 */
export function plural(count: number, one: string, two: string, few: string, other: string): string {
  const rest = Math.abs(count) % 100;
  const form = rest === 1 ? one : rest === 2 ? two : rest === 3 || rest === 4 ? few : other;
  return `${count} ${form}`;
}

const seconds = (ms: number) => String(Number((Math.abs(ms) / 1000).toFixed(2))).replace(".", ",");

export const sl: Strings = {
  appName: "Sound Companion",

  connect: {
    title: "Besedila, ki sledijo vaši glasbi",
    body: "Povežite svoj račun Spotify. Karkoli predvajate, se prikaže tukaj s sinhroniziranim besedilom in nekaj zanimivostmi o pesmi.",
    button: "Poveži Spotify",
    authFailed: "Prijava v Spotify se ni dokončala. Poskusite se povezati znova.",
  },

  serverDown: {
    title: "Strežnik aplikacije ne teče",
    body: "Zaženite ga v mapi projekta z ukazom  python -m api  in stran se bo znova povezala sama.",
  },

  idle: {
    title: "Na Spotifyju se nič ne predvaja",
    body: "Zaženite pesem v kateri koli aplikaciji Spotify in v nekaj sekundah se bo prikazala tukaj.",
    bodyWithBrowser:
      "Zaženite pesem v kateri koli aplikaciji Spotify ali jo izberite tukaj in predvajala se bo kar v tem brskalniku.",
    searchLink: "Poiščite kaj za predvajanje",
  },

  nav: {
    nowPlaying: "Predvaja se",
    search: "Iskanje",
    library: "Knjižnica",
    insights: "Vpogledi",
    settings: "Nastavitve",
    main: "Glavni meni",
  },

  a11y: {
    nowPlaying: "Trenutno predvajanje",
    cover: (album: string) => `Naslovnica albuma ${album}`,
    playbackControls: "Upravljanje predvajanja",
    seek: "Položaj v pesmi",
    seekValue: (position: string, total: string) => `${position} od ${total}`,
    lyrics: "Besedilo",
    themes: "Teme",
    currentSong: "Trenutna pesem",
    lineChart: "Črtni grafikon",
  },

  time: {
    justNow: "pravkar",
    minutesAgo: (count: number) => `pred ${plural(count, "minuto", "minutama", "minutami", "minutami")}`,
    hoursAgo: (count: number) => `pred ${plural(count, "uro", "urama", "urami", "urami")}`,
    daysAgo: (count: number) => `pred ${plural(count, "dnevom", "dnevoma", "dnevi", "dnevi")}`,
  },

  library: {
    title: "Knjižnica",
    yours: "Vaši seznami predvajanja",
    following: "Sledite",
    empty: "Ni še seznamov predvajanja. Tukaj se prikažejo seznami, ki jih ustvarite ali jim sledite v Spotifyju.",
    error: "Vaših seznamov predvajanja ni bilo mogoče naložiti.",
    retry: "Poskusi znova",
    playing: "Predvaja se",
    songs: (count: number) => plural(count, "pesem", "pesmi", "pesmi", "pesmi"),
    by: (owner: string) => `Avtor: ${owner}`,
    play: (name: string) => `Predvajaj ${name}`,
  },

  playlist: {
    back: "Knjižnica",
    play: "Predvajaj",
    pause: "Premor",
    notFound: "Ta seznam predvajanja ne obstaja ali ni več na voljo.",
    error: "Tega seznama predvajanja ni bilo mogoče naložiti.",
    notShared:
      "Spotify deli sezname pesmi samo za sezname, ki so vaši ali pri katerih sodelujete. Predvajate ga lahko vseeno.",
    columns: { title: "Naslov", album: "Album", duration: "Dolžina" },
    loadingMore: "Nalagam več pesmi …",
    unavailable: "Ni na voljo za predvajanje",
  },

  miniPlayer: {
    open: "Odpri trenutno predvajanje",
  },

  playback: {
    paused: "Premor",
    openInSpotify: "Odpri v Spotifyju",
    disconnect: "Prekini povezavo",
    play: "Predvajaj",
    pause: "Premor",
    next: "Naslednja pesem",
    previous: "Prejšnja pesem",
    controlFailed: "Spotify se ni odzval. Poskusite znova.",
    jumpToLine: "Skoči na to vrstico",
    queued: (title: string) => `Pesem »${title}« je dodana v vrsto`,
    addToQueue: (title: string) => `Dodaj ${title} v vrsto`,
    shuffleOn: "Naključni vrstni red je vklopljen",
    shuffleOff: "Naključni vrstni red",
    repeatOff: "Ponavljanje",
    repeatAll: "Ponavljanje vseh",
    repeatOne: "Ponavljanje te pesmi",
    upNext: "Sledi",
  },

  lyrics: {
    loading: "Iščem besedilo …",
    notFound: "Za to pesem ni bilo najdeno besedilo.",
    searchWeb: "Poišči besedilo na Geniusu",
    instrumental: "Instrumental. Uživajte v glasbi.",
    unsynced: "To besedilo ni časovno usklajeno, zato ne bo sledilo pesmi.",
    error: "Besedila ni bilo mogoče naložiti. Kmalu poskusim znova.",
    source: (source: string) => `Besedilo: ${source}`,
  },

  lyricsTiming: {
    label: "Časovna uskladitev besedila",
    earlier: "Prikaži besedilo prej",
    later: "Prikaži besedilo pozneje",
    reset: "Nazaj na izvirno uskladitev",
    value: (ms: number) => (ms === 0 ? "Usklajeno" : `${seconds(ms)} s ${ms > 0 ? "prej" : "pozneje"}`),
  },

  translation: {
    show: "Prevedi",
    hide: "Skrij prevod",
    language: "Jezik prevoda",
    loading: (language: string) => `Prevajam (${language}) …`,
    error: "Prevoda trenutno ni bilo mogoče pripraviti.",
    rateLimited: "Brezplačna kvota umetne inteligence je za zdaj porabljena. Poskusite pozneje.",
    retry: "Poskusi znova",
    disclaimer: (language: string) => `Prevod (${language}) je pripravila umetna inteligenca. Lahko se zmoti.`,
  },

  meaning: {
    heading: "Razlaga besedila",
    ask: "Razloži besedilo",
    loading: "Berem med vrsticami …",
    error: "Razlage trenutno ni bilo mogoče napisati.",
    rateLimited: "Brezplačna kvota umetne inteligence je za zdaj porabljena. Poskusite pozneje.",
    retry: "Poskusi znova",
    fromLyrics: "Na podlagi besedila. Napisala jo je umetna inteligenca, zato jo vzemite kot eno od možnih razlag.",
    withoutLyrics: "Besedila ni bilo mogoče najti, zato razlaga temelji na tem, kar umetna inteligenca ve o besedilu pesmi.",
  },

  facts: {
    heading: "O pesmi",
    loading: "Sprašujem Gemini …",
    disabled: "V datoteko .env dodajte GEMINI_API_KEY, da boste videli zanimivosti o vsaki pesmi.",
    error: "Zanimivosti trenutno ni bilo mogoče pripraviti.",
    rateLimited: "Brezplačna kvota Geminija je za zdaj porabljena. Poskusite pozneje.",
    retry: "Poskusi znova",
    disclaimer: "Napisal Gemini. Lahko se zmoti.",
  },

  recommendations: {
    heading: "Če vam je všeč ta pesem",
    loading: "Iščem pesmi, ki bi vam bile lahko všeč …",
    empty: "Za to pesem ni bilo najdenih priporočil.",
    error: "Priporočil trenutno ni bilo mogoče naložiti.",
    rateLimited: "Brezplačna kvota Geminija je za zdaj porabljena. Poskusite pozneje.",
    retry: "Poskusi znova",
    playNow: (title: string) => `Predvajaj ${title} zdaj`,
    addToQueue: (title: string) => `Dodaj ${title} v vrsto`,
    disclaimer: {
      musicatlas: "Izbrala zvočna analiza MusicAtlas. Utemeljitve je napisala umetna inteligenca.",
      musicatlasNoReasons: "Izbrala zvočna analiza MusicAtlas.",
      ai: "Izbrala umetna inteligenca, preverjeno na Spotifyju.",
    },
  },

  like: {
    like: (title: string) => `Dodaj ${title} med všečkane pesmi`,
    unlike: (title: string) => `Odstrani ${title} iz všečkanih pesmi`,
    liked: (title: string) => `Pesem »${title}« je dodana med všečkane`,
    unliked: (title: string) => `Pesem »${title}« je odstranjena iz všečkanih`,
    failed: "Všečkanih pesmi ni bilo mogoče posodobiti. Poskusite znova.",
  },

  details: {
    heading: "Podrobnosti o pesmi",
    loading: "Iščem pesem na Wikipediji …",
    error: "Wikipedija trenutno ni dosegljiva.",
    retry: "Poskusi znova",
    fromAlbum: (album: string) => `Z albuma ${album}`,
    readMore: "Preberi na Wikipediji",
    artistHeading: "O izvajalcu",
    country: "Država",
    capital: "Glavno mesto",
    language: "Jezik",
    currency: "Valuta",
    flagAlt: (country: string) => `Zastava: ${country}`,
    countryUnavailable: "Podatki o državi trenutno niso na voljo.",
    attribution: "Vir: Wikipedija (v angleščini). Podatki o državi: CountryInfoService.",
  },

  insights: {
    title: "Vpogledi",
    tabs: { listening: "Vaše poslušanje", stats: "Glasba v Sloveniji", sources: "Viri podatkov" },
  },

  listening: {
    periods: { today: "Danes", week: "7 dni", month: "30 dni", all: "Ves čas" },
    period: "Obdobje",
    offline: "Storitev za zgodovino poslušanja ne teče.",
    offlineHow: "Zaženite jo s python -m history (npm run dev jo zažene namesto vas).",
    waiting: (count: number) =>
      `${plural(count, "predvajanje čaka", "predvajanji čakata", "predvajanja čakajo", "predvajanj čaka")} in bo shranjeno, ko se storitev zažene.`,
    staleNote: "Prikazana je zadnja prejeta statistika.",
    noData: "Statistike še ni: storitev se od zagona aplikacije še ni odzvala.",
    back: "Storitev za zgodovino znova deluje.",
    sending: (count: number) =>
      `Pošiljam ${plural(count, "čakajoče predvajanje", "čakajoči predvajanji", "čakajoča predvajanja", "čakajočih predvajanj")} …`,
    tiles: {
      time: "Čas poslušanja",
      plays: "Predvajanja",
      songs: "Različne pesmi",
      skipped: "Preskočene",
    },
    skipRate: (rate: number) => `${Math.round(rate * 100)} % predvajanj`,
    artists: (count: number) => plural(count, "izvajalec", "izvajalca", "izvajalci", "izvajalcev"),
    topArtists: "Najpogostejši izvajalci",
    topSongs: "Najpogostejše pesmi",
    playsCount: (count: number) => plural(count, "predvajanje", "predvajanji", "predvajanja", "predvajanj"),
    byHour: "Kdaj poslušate",
    byHourNote: "Minute poslušanja po urah dneva",
    byDay: "Po dnevih",
    history: "Zgodovina",
    search: "Iščite po zgodovini",
    empty: "Ni še predvajanj. Predvajajte kaj na Spotifyju, medtem ko strežnik aplikacije teče; vsaka pesem se shrani, ko se konča.",
    emptyPeriod: "V tem obdobju ni bilo nič predvajano.",
    noMatch: "Nobeno predvajanje ne ustreza iskanju.",
    skippedTag: "Preskočeno",
    listenedOf: (listened: string, total: string) => `${listened} od ${total}`,
    delete: (title: string) => `Odstrani »${title}« iz zgodovine`,
    deleted: "Odstranjeno iz zgodovine.",
    deleteFailed: "Ni bilo mogoče odstraniti: storitev za zgodovino ne teče.",
    more: "Prikaži več",
    clear: "Počisti zgodovino",
    clearConfirm: "Izbrišem vsa predvajanja?",
    clearYes: "Da, počisti",
    clearNo: "Prekliči",
    cleared: (count: number) =>
      `Izbrisano: ${plural(count, "predvajanje", "predvajanji", "predvajanja", "predvajanj")}.`,
    via: "Hrani jo storitev za zgodovino poslušanja, pridobljena je prek poimenovane cevi.",
  },

  stats: {
    loading: "Nalagam tabelo s SiStata …",
    error: "SiStat ni dosegljiv in shranjene kopije še ni.",
    notConfigured: "Nobena tabela SiStat še ni nastavljena.",
    retry: "Poskusi znova",
    stale: "SiStat ni dosegljiv, zato je prikazana zadnja shranjena kopija.",
    updated: (date: string) => `SiStat je tabelo nazadnje posodobil ${date}.`,
    fetched: (when: string) => `Pridobljeno ${when}.`,
    compareBy: "Primerjaj",
    from: "Od",
    to: "Do",
    show: "Prikaži",
    table: "Tabela",
    chart: "Grafikon",
    noData: "Za ta izbor ni podatkov.",
    download: "Prenesi CSV",
    sortBy: (column: string) => `Razvrsti po: ${column}`,
    source: "Vir: Statistični urad Republike Slovenije (SiStat), datoteka PC-Axis",
    openOnSiStat: "Odpri tabelo na SiStatu",
  },

  sources: {
    intro:
      "Vse, kar prikazuje aplikacija, prihaja iz teh virov. Vsak je dosegljiv s prikazano tehnologijo in se znova pridobi po spodnjem razporedu.",
    delivery: "Kako podatki pridejo do vas",
    technology: "Tehnologija",
    provides: "Zagotavlja",
    refresh: "Osveževanje",
    lastFetched: "Nazadnje pridobljeno",
    never: "Še ni bilo uporabljeno",
    state: { ok: "Deluje", error: "Zadnja zahteva ni uspela", unused: "Še ni bilo uporabljeno" },
    refreshNow: "Pridobi znova",
    refreshing: "Brišem …",
    refreshed: (name: string) => `${name}: shranjeni podatki so izbrisani. Znova bodo pridobljeni, ko bodo potrebni.`,
    quota: "Uporablja dnevno kvoto, zato se ne osvežuje ročno.",
    requests: (count: number) =>
      `${plural(count, "zahteva", "zahtevi", "zahteve", "zahtev")} od zagona strežnika`,
  },

  recent: {
    title: "Nedavno predvajano",
    subtitle: "Zadnjih 50 predvajanj, najnovejša najprej",
    tile: "Zadnjih 50 predvajanj",
    empty: "Nedavno ni bilo nič predvajano. Pesmi se tu prikažejo minuto ali dve po predvajanju.",
    error: "Nedavno predvajanih pesmi ni bilo mogoče naložiti.",
    playedAt: (when: string) => `Predvajano ${when}`,
  },

  addToPlaylist: {
    button: (title: string) => `Dodaj »${title}« na seznam predvajanja`,
    heading: "Dodaj na seznam predvajanja",
    filter: "Poišči seznam",
    loading: "Nalagam vaše sezname predvajanja …",
    error: "Vaših seznamov predvajanja ni bilo mogoče naložiti.",
    none: "Nimate seznamov, na katere bi lahko dodajali. Najprej ga ustvarite v Spotifyju.",
    noMatch: "Ni seznama s tem imenom.",
    added: (title: string, playlist: string) => `Pesem »${title}« je dodana na seznam ${playlist}`,
    failed: "Pesmi ni bilo mogoče dodati. Poskusite znova.",
    forbidden: "Pesmi lahko dodajate samo na sezname, ki so vaši ali pri katerih sodelujete.",
  },

  liked: {
    title: "Všečkane pesmi",
    empty: "Tukaj se prikažejo pesmi, ki so vam všeč. Tapnite srce ob kateri koli pesmi.",
    error: "Vaših všečkanih pesmi ni bilo mogoče naložiti.",
  },

  queue: {
    title: "Sledi",
    nowPlaying: "Predvaja se",
    next: "Naslednje v vrsti",
    empty: "V vrsti ni ničesar. Uporabite gumb za dodajanje v vrsto ob kateri koli pesmi.",
    error: "Vrste ni bilo mogoče naložiti.",
    nothingPlaying: "Začnite kaj predvajati, da vidite, kaj sledi.",
  },

  devices: {
    button: "Naprave",
    title: "Predvajaj na",
    current: "Predvaja se tukaj",
    loading: "Iščem naprave …",
    none: "Ni najdenih naprav. Odprite Spotify na telefonu, računalniku ali zvočniku.",
    error: "Naprav ni bilo mogoče naložiti.",
    switched: (name: string) => `Predvaja se na: ${name}`,
    thisBrowser: "Ta brskalnik",
    playHere: "Predvajaj tukaj",
    webPlayer: {
      connecting: "Pripravljam ta brskalnik za predvajanje …",
      unsupported: "Ta brskalnik ne more predvajati Spotifyja. Uporabite Chrome, Edge ali Firefox na računalniku.",
      premium: "Predvajanje v brskalniku zahteva Spotify Premium.",
      auth: "Odjavite se in znova povežite Spotify, da boste lahko predvajali v tem brskalniku.",
      unavailable: "Ta brskalnik trenutno ne more predvajati Spotifyja.",
    },
    volume: "Glasnost",
  },

  search: {
    placeholder: "Pesmi, izvajalci, albumi ali seznami predvajanja",
    label: "Iskanje po Spotifyju",
    hint: "Poiščite kaj za predvajanje.",
    noResults: (query: string) => `Za »${query}« ni zadetkov.`,
    error: "Iskanje trenutno ne deluje. Poskusite čez trenutek.",
    songs: "Pesmi",
    artists: "Izvajalci",
    albums: "Albumi",
    playlists: "Seznami predvajanja",
    playArtist: (name: string) => `Predvajaj ${name}`,
    playAlbum: (name: string) => `Predvajaj ${name}`,
  },

  settings: {
    title: "Nastavitve",
    saved: "Shranjeno.",
    failed: "Tega ni bilo mogoče shraniti. Ali strežnik teče?",
    interface: {
      heading: "Jezik",
      label: "Jezik vmesnika",
      note: "Stran se za preklop znova naloži.",
    },
    appearance: {
      heading: "Videz",
      albumColors: "Uporabi barve naslovnice albuma",
      albumColorsNote: "Stran prevzame barve naslovnice trenutne pesmi. Izklopljeno: mirne nevtralne sive barve za vse pesmi.",
      intensity: "Moč barv",
      intensityValue: (percent: number) => `${percent} %`,
      muted: "Umirjene",
      vivid: "Žive",
      background: "Ozadje",
      backgrounds: {
        gradient: "Mehak preliv",
        solid: "Enobarvno",
        cover: "Zamegljena naslovnica",
        moving: "Premikajoč se preliv",
      },
      movingNote: "Premikajoč se preliv miruje, če sistem zahteva manj gibanja.",
      lyricsFont: "Pisava besedila",
      fonts: { app: "Bricolage", serif: "Serifna", system: "Sistemska" },
      lyricsSize: "Velikost besedila",
      sizes: { small: "Majhna", medium: "Srednja", large: "Velika", xlarge: "Zelo velika" },
      highlight: "Trenutna vrstica",
      highlights: { scale: "Povečana", color: "Samo barva", glow: "Sij" },
      preview: "Predogled",
      previewLines: ["Ulične luči tiho brnijo", "Sledimo jim domov", "Pod papirnato luno"],
      reset: "Ponastavi videz",
      resetDone: "Videz je spet privzet.",
    },
    ai: {
      heading: "Umetna inteligenca",
      factsLanguage: "Zanimivosti in razlage pesmi v jeziku",
      factsNote: "Odgovori, ki so že napisani v drugem jeziku, ostanejo shranjeni in se znova uporabijo, če preklopite nazaj.",
      translationLanguage: "Besedila prevajaj v",
      translationNote: "Jezik, s katerim začne gumb Prevedi.",
      disabled: "V datoteko .env dodajte GEMINI_API_KEY, da boste lahko uporabljali funkcije umetne inteligence.",
    },
    lyrics: {
      heading: "Časovna uskladitev besedila",
      adjusted: (count: number) =>
        count === 0
          ? "Nobena pesem nima prilagojene uskladitve. Med predvajanjem uporabite gumba prej in pozneje nad besedilom."
          : `Prilagojena uskladitev: ${plural(count, "pesem", "pesmi", "pesmi", "pesmi")}.`,
      reset: "Ponastavi vse",
      cleared: "Vse pesmi imajo spet izvirno uskladitev.",
    },
    server: {
      heading: "Strežnik",
      prefetch: "Vnaprej pripravi naslednjo pesem",
      prefetchNote: "Pridobi besedilo, zanimivosti in predloge za naslednjo pesem, da se prikažejo takoj. Porabi nekoliko več dnevne kvote umetne inteligence.",
      background: "Beleži poslušanje tudi, ko je aplikacija zaprta",
      backgroundNote: "Strežnik vsakih nekaj sekund preveri Spotify, tudi če ni odprt noben zavihek, zato v zavihku Vaše poslušanje nič ne manjka. Umetne inteligence pri tem nikoli ne sprašuje.",
      loading: "Nalagam …",
      unavailable: "Strežnik se ni odzval, zato teh nastavitev trenutno ni mogoče spremeniti.",
    },
    account: {
      heading: "Spotify",
      disconnect: "Prekini povezavo s Spotifyjem",
      note: "Odjavi to aplikacijo iz vašega računa Spotify. Znova se lahko povežete kadar koli.",
    },
  },

  spotifyError: {
    rateLimited: "Spotify omejuje zahteve. Posodobitve se bodo kmalu nadaljevale.",
    forbidden:
      "Spotify je zavrnil dostop. Dodajte svoj račun pod User Management na nadzorni plošči za razvijalce Spotify.",
  },
};
