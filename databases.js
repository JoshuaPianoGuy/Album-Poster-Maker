// Album lookups. No page code in here: every function takes plain values and returns plain objects.
// MusicBrainz allows cross-site requests, so it uses fetch. Deezer and Apple are asked through
// JSONP (a <script> tag), because that also works when the page is opened straight from disk.

const Music = (() => {
  // Same words, ignoring case, accents, punctuation and bracketed extras such as "(feat. X)".
  const plain = (s) =>
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}]/gu, "");
  const bare = (s) =>
    plain(
      s
        .replace(/[([][^)\]]*(feat|with |remaster|deluxe|edition|bonus)[^)\]]*[)\]]/gi, "")
        .replace(/ - (EP|Single)$/i, ""),
    ) || plain(s);
  const tidy = (s) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/‐/g, "-");

  const clock = (seconds) => {
    const s = Math.round(seconds),
      m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, "0")}`;
  };
  const MONTHS =
    "January February March April May June July August September October November December".split(" ");
  // "1994-08-23" -> "23 August 1994"; partial dates stay partial.
  const niceDate = (d) => {
    const [y, m, day] = (d || "").split("-");
    return [day && +day, m && MONTHS[m - 1], y].filter(Boolean).join(" ");
  };

  // ---- Saved answers -----------------------------------------------------------------------
  // Finished lookups are kept in this browser for 30 days, so asking again is instant.
  const SAVED = "album-lookup-1:",
    KEEP = 30 * 24 * 3600 * 1000,
    MOST = 300;
  const savedKeys = () => Object.keys(localStorage).filter((k) => k.startsWith(SAVED));
  const read = (key) => {
    try {
      const hit = JSON.parse(localStorage.getItem(SAVED + key));
      return hit && Date.now() - hit.at < KEEP ? hit.value : undefined;
    } catch (e) {
      return undefined;
    }
  };
  const write = (key, value) => {
    try {
      const keys = savedKeys();
      if (keys.length >= MOST) {
        const age = (k) => {
          try {
            return JSON.parse(localStorage.getItem(k)).at;
          } catch (e) {
            return 0;
          }
        };
        keys
          .sort((a, b) => age(a) - age(b))
          .slice(0, MOST / 4)
          .forEach((k) => localStorage.removeItem(k));
      }
      localStorage.setItem(SAVED + key, JSON.stringify({ at: Date.now(), value }));
    } catch (e) {
      /* storage full or switched off: lookups still work, just not saved */
    }
  };
  // Returns the saved answer, or makes and saves it. Empty answers are not saved.
  async function remember(key, make) {
    const hit = read(key);
    if (hit !== undefined) return hit;
    const value = await make();
    if (value && !(Array.isArray(value) && !value.length)) write(key, value);
    return value;
  }
  function forget() {
    try {
      savedKeys().forEach((k) => localStorage.removeItem(k));
    } catch (e) {}
  }

  // ---- MusicBrainz -------------------------------------------------------------------------
  // The limit is one request a second per IP address. Requests start at least GAP apart, but the
  // first goes at once and nobody waits for the previous answer. When MusicBrainz says it is busy
  // (503), everything pauses for a little longer each time and the request is tried again.
  const GAP = 1050,
    TRIES = 12;
  let waiting = [],
    flying = new Set(),
    nextAt = 0,
    timer = null,
    refusals = 0;
  let onBusy = () => {}; // called with true when a request was refused, false once one gets through

  function pump() {
    if (timer || !waiting.length) return;
    timer = setTimeout(
      () => {
        timer = null;
        if (Date.now() < nextAt) return pump(); // a refusal arrived meanwhile and moved the time back
        waiting.sort((a, b) => a.rank - b.rank);
        const job = waiting.shift();
        if (job) send(job);
        pump();
      },
      Math.max(0, nextAt - Date.now()),
    );
  }
  async function send(job) {
    nextAt = Date.now() + GAP;
    flying.add(job);
    let r = null,
      data;
    try {
      r = await fetch("https://musicbrainz.org/ws/2/" + job.path + "&fmt=json");
      if (r.ok) data = await r.json();
    } catch (e) {
      r = null;
    }
    flying.delete(job);
    if (job.cancelled) return;
    if (data) {
      refusals = 0;
      onBusy(false);
      return job.resolve(data);
    }
    if (r && !r.ok && r.status !== 503 && r.status !== 429)
      return job.reject(Error(`MusicBrainz answered with error ${r.status}`));
    if (navigator.onLine === false) return job.reject(Error("You seem to be offline."));
    if (++job.tries >= TRIES)
      return job.reject(Error("MusicBrainz is busy or can't be reached. Try again in a minute."));
    refusals++;
    nextAt = Math.max(nextAt, Date.now() + GAP + Math.min(refusals - 1, 4) * 500);
    onBusy(true);
    waiting.push(job);
    pump();
  }
  // Lower rank goes first.
  const mb = (path, rank = 0) =>
    new Promise((resolve, reject) => {
      waiting.push({ path, rank, tries: 0, resolve, reject });
      pump();
    });
  // Drops everything still waiting, for when the person has moved on to something else.
  function cancel() {
    for (const job of [...waiting, ...flying]) {
      job.cancelled = true;
      job.reject(Error("Cancelled"));
    }
    waiting = [];
    refusals = 0;
  }
  const credit = (c) => (c || []).map((a) => a.name + (a.joinphrase || "")).join("");
  const quote = (s) => `"${s.replace(/(["\\])/g, "\\$1")}"`;
  const loose = (s) => `(${s.replace(/[^\p{L}\p{N} ]/gu, " ").trim()})`;

  // Albums (MusicBrainz calls them release groups) that match a title and, optionally, an artist.
  const searchAlbums = (title, artist) =>
    remember(`search|${title}|${artist}`.toLowerCase(), () => findAlbums(title, artist));
  async function findAlbums(title, artist) {
    for (const form of [quote, loose]) {
      const q = `releasegroup:${form(title)}` + (artist ? ` AND artist:${form(artist)}` : "");
      const found =
        (await mb("release-group?limit=12&query=" + encodeURIComponent(q)))["release-groups"] || [];
      if (found.length)
        return found.map((g) => ({
          id: g.id,
          title: tidy(g.title),
          artist: tidy(credit(g["artist-credit"])),
          artistId: g["artist-credit"]?.[0]?.artist?.id,
          first: g["first-release-date"] || "",
          type: [g["primary-type"], ...(g["secondary-types"] || [])].filter(Boolean).join(", "),
        }));
    }
    return [];
  }

  const homeCountry = (artistId) =>
    remember("home|" + artistId, async () => (await mb(`artist/${artistId}?`, 1)).country || "?");

  // Best guess first: the usual track count, then the artist's home country, then a complete date,
  // then the earliest.
  function rankEditions(list, home, wantTracks) {
    const tally = {};
    for (const e of list) tally[e.tracks] = (tally[e.tracks] || 0) + 1;
    const usual = wantTracks || +Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0];
    const score = (e) =>
      (e.tracks === usual ? 4 : 0) + (home && e.country === home ? 2 : 0) + (e.date.length === 10 ? 1 : 0);
    return [...list].sort((a, b) => score(b) - score(a) || (a.date || "9").localeCompare(b.date || "9"));
  }

  // Every official edition. "list" comes back as soon as it can. "better" is a promise for the same
  // list sorted again once the artist's home country is known, or null when "list" is already final.
  async function editions(album, wantTracks) {
    const saved = album.artistId && read("home|" + album.artistId);
    const home = album.artistId && !saved ? homeCountry(album.artistId).catch(() => "") : null;
    const list = await remember("editions|" + album.id, async () => {
      const got = await mb(`release?release-group=${album.id}&status=official&inc=labels+media&limit=100`);
      return (got.releases || []).map((r) => ({
        id: r.id,
        date: r.date || "",
        country: r.country || "",
        format: [...new Set((r.media || []).map((m) => m.format).filter(Boolean))].join(" + "),
        tracks: (r.media || []).reduce((n, m) => n + m["track-count"], 0),
        label: [
          ...new Set(
            (r["label-info"] || []).map((l) => l.label?.name).filter((l) => l && l !== "[no label]"),
          ),
        ].join(" / "),
      }));
    });
    return {
      list: rankEditions(list, saved, wantTracks),
      better: home && home.then((country) => rankEditions(list, country, wantTracks)),
    };
  }

  const edition = (id) => remember("edition|" + id, () => getEdition(id));
  async function getEdition(id) {
    const r = await mb(`release/${id}?inc=recordings+labels+artist-credits`);
    const tracks = (r.media || []).flatMap((m) => m.tracks || []);
    const timed = tracks.length && tracks.every((t) => t.length);
    const labels = (r["label-info"] || []).map((l) => l.label?.name).filter((l) => l && l !== "[no label]");
    return {
      source: "MusicBrainz",
      url: "https://musicbrainz.org/release/" + r.id,
      title: tidy(r.title),
      artist: tidy(credit(r["artist-credit"])),
      date: r.date || "",
      label: [...new Set(labels)].join(" / "),
      tracks: tracks.map((t) => tidy(t.title)),
      length: timed ? clock(tracks.reduce((n, t) => n + t.length, 0) / 1000) : "",
    };
  }

  // ---- Deezer and Apple Music --------------------------------------------------------------
  let calls = 0;
  const jsonp = (url) =>
    new Promise((resolve, reject) => {
      const name = "albumLookup" + ++calls,
        tag = document.createElement("script");
      const finish = (fn, value) => {
        clearTimeout(timer);
        tag.remove();
        window[name] = () => {};
        fn(value);
      };
      const timer = setTimeout(() => finish(reject, Error("No answer in time")), 12000);
      window[name] = (data) => finish(resolve, data);
      tag.onerror = () => finish(reject, Error("Could not be reached"));
      tag.src = url + "&callback=" + name;
      document.head.append(tag);
    });
  // The result with the right title and artist whose track count is closest to the one wanted.
  const closest = (rows, title, artist, want) =>
    rows
      .filter((r) => bare(r.title) === bare(title) && (!artist || plain(r.artist) === plain(artist)))
      .sort((a, b) => (want ? Math.abs(a.count - want) - Math.abs(b.count - want) : 0))[0];

  const deezer = (title, artist, want) =>
    remember(`deezer|${title}|${artist}|${want}`.toLowerCase(), () => askDeezer(title, artist, want));
  async function askDeezer(title, artist, want) {
    const q = encodeURIComponent(`artist:"${artist.replace(/"/g, "")}" album:"${title.replace(/"/g, "")}"`);
    const found = await jsonp(`https://api.deezer.com/search/album?output=jsonp&limit=25&q=${q}`);
    const hit = closest(
      (found.data || []).map((r) => ({
        id: r.id,
        title: r.title,
        artist: r.artist?.name || "",
        count: r.nb_tracks,
      })),
      title,
      artist,
      want,
    );
    if (!hit) return null;
    const a = await jsonp(`https://api.deezer.com/album/${hit.id}?output=jsonp`);
    const tracks = a.tracks?.data || [];
    return {
      source: "Deezer",
      url: "https://www.deezer.com/album/" + hit.id,
      title: tidy(a.title),
      artist: hit.artist,
      date: a.release_date || "",
      label: a.label || "",
      tracks: tracks.map((t) => tidy(t.title)),
      length: tracks.length ? clock(tracks.reduce((n, t) => n + t.duration, 0)) : "",
    };
  }

  const apple = (title, artist, want) =>
    remember(`apple|${title}|${artist}|${want}`.toLowerCase(), () => askApple(title, artist, want));
  async function askApple(title, artist, want) {
    const found = await jsonp(
      `https://itunes.apple.com/search?entity=album&limit=50&term=${encodeURIComponent(artist + " " + title)}`,
    );
    const hit = closest(
      (found.results || []).map((r) => ({
        id: r.collectionId,
        title: r.collectionName,
        artist: r.artistName,
        count: r.trackCount,
        date: r.releaseDate,
        mark: r.copyright,
        url: r.collectionViewUrl,
      })),
      title,
      artist,
      want,
    );
    if (!hit) return null;
    const songs = (
      (await jsonp(`https://itunes.apple.com/lookup?entity=song&limit=200&id=${hit.id}`)).results || []
    )
      .filter((r) => r.kind === "song")
      .sort((a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber);
    return {
      source: "Apple Music",
      url: hit.url,
      title: tidy(hit.title),
      artist: hit.artist,
      date: (hit.date || "").slice(0, 10),
      label: (hit.mark || "").replace(/^[℗©\s]*(\d{4}\s*)?/, ""),
      tracks: songs.map((t) => tidy(t.trackName)),
      length: songs.length ? clock(songs.reduce((n, t) => n + (t.trackTimeMillis || 0), 0) / 1000) : "",
    };
  }

  // MusicBrainz's best edition for a poster you already have.
  async function musicBrainz(title, artist, want) {
    const album = (await searchAlbums(title, artist)).find(
      (a) => bare(a.title) === bare(title) && (!artist || plain(a.artist) === plain(artist)),
    );
    const found = album && (await editions(album, want));
    const best = found && ((await found.better) || found.list)[0];
    return best ? edition(best.id) : null;
  }

  // Track-by-track differences between your list and a source's list.
  function compareTracks(mine, theirs) {
    const out = [];
    for (let i = 0; i < Math.max(mine.length, theirs.length); i++) {
      if (mine[i] === undefined) out.push(`${i + 1}. only there: ${theirs[i]}`);
      else if (theirs[i] === undefined) out.push(`${i + 1}. only on your poster: ${mine[i]}`);
      else if (bare(mine[i]) !== bare(theirs[i]))
        out.push(`${i + 1}. yours: ${mine[i]}; theirs: ${theirs[i]}`);
    }
    return out;
  }

  return {
    searchAlbums,
    editions,
    edition,
    cancel,
    forget,
    whenBusy: (fn) => (onBusy = fn),
    compareTracks,
    niceDate,
    sources: { MusicBrainz: musicBrainz, Deezer: deezer, "Apple Music": apple },
  };
})();
