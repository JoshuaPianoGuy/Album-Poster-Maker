// The "Look up an album" and "Check this poster" parts of the panel. Uses Music (databases.js)
// and the poster functions in app.js.
{
  const el = (tag, props = {}, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
  // The current message, with a note after it while MusicBrainz is refusing requests.
  let message = "";
  const status = (t) => ($("lookmsg").textContent = message = t);
  Music.whenBusy(
    (busy) => ($("lookmsg").textContent = busy ? `${message} MusicBrainz is busy, trying again…` : message),
  );
  const FIELDS = ["title", "artist", "year", "date", "length", "label", "tracks"];
  let run = 0,
    before = null;

  // The edition chosen in the list, as poster fields.
  async function chosen() {
    status("Getting the tracklist…");
    const e = await Music.edition($("edition").value);
    status(e.length ? "" : "This edition has no running time. Pick another edition, or type it in.");
    return {
      title: e.title,
      artist: e.artist,
      year: e.date.slice(0, 4),
      date: Music.niceDate(e.date),
      length: e.length,
      label: e.label,
      tracks: e.tracks.join("\n"),
    };
  }
  const guard = (fn) => async (ev) => {
    ev?.preventDefault();
    const mine = ++run;
    Music.cancel(); // whatever was still running belongs to an earlier click
    try {
      await fn(() => mine !== run);
    } catch (e) {
      if (mine === run) status(e.message);
    }
  };

  $("lookform").onsubmit = guard(async (stale) => {
    const title = $("qalbum").value.trim(),
      artist = $("qartist").value.trim();
    if (!title) return status("Type an album name first.");
    $("results").replaceChildren();
    $("editionbox").hidden = true;
    status("Searching MusicBrainz…");
    const found = await Music.searchAlbums(title, artist);
    if (stale()) return;
    status(
      found.length ? "Choose the album:" : "Nothing found. Check the spelling, or leave the artist empty.",
    );
    $("results").replaceChildren(
      ...found.map((a) =>
        el(
          "button",
          { type: "button", onclick: guard((s) => pickAlbum(a, s)) },
          `${a.title}, ${a.artist} `,
          el("small", {}, [a.first.slice(0, 4), a.type].filter(Boolean).join(", ")),
        ),
      ),
    );
  });

  async function pickAlbum(album, stale) {
    status("Getting its editions…");
    $("editionbox").hidden = true;
    const { list, better } = await Music.editions(album);
    if (stale()) return;
    if (!list.length) return status("MusicBrainz lists no official editions of this one.");
    $("results").replaceChildren();
    const fill = (editions) =>
      $("edition").replaceChildren(
        ...editions.map(
          (e) =>
            new Option(
              [Music.niceDate(e.date) || "No date", e.country, e.format, `${e.tracks} tracks`, e.label]
                .filter(Boolean)
                .join(", "),
              e.id,
            ),
        ),
      );
    const count = `${album.title}, ${album.artist}: ${list.length} ${list.length === 1 ? "edition" : "editions"}.`;
    fill(list);
    $("editionbox").hidden = false;
    if (!better) return status(count + " The first is the best guess.");
    // Usable already; the order may improve once the home country is known. A list that the person
    // has started using is left alone.
    let touched = false;
    $("edition").onfocus = $("edition").onpointerdown = () => (touched = true);
    status(count + " Still checking the artist's home country, which may change the order.");
    const sorted = await better;
    if (stale()) return;
    if (!touched) fill(sorted);
    status(count + (touched ? " Pick the one you want." : " The first is the best guess."));
  }

  $("addnew").onclick = guard(async (stale) => {
    const f = await chosen();
    if (stale()) return;
    const p = P();
    // An untouched empty poster is filled in rather than left behind.
    if (!p.title && !p.artist && !p.tracks && !p.cover) Object.assign(p, f);
    else {
      list.push({ ...blank(), paper: p.paper, ...f });
      cur = list.length - 1;
    }
    openPoster();
  });
  $("replace").onclick = guard(async (stale) => {
    const p = P(),
      f = await chosen();
    if (stale()) return;
    before = [p, Object.fromEntries(FIELDS.map((k) => [k, p[k]]))];
    Object.assign(p, f);
    $("undofill").hidden = false;
    openPoster();
  });
  $("undofill").onclick = () => {
    Object.assign(...before);
    $("undofill").hidden = true;
    cur = Math.max(0, list.indexOf(before[0]));
    openPoster();
  };

  $("forget").onclick = () => {
    Music.forget();
    status("Saved lookups cleared. The next search asks the databases again.");
  };

  // Compares the open poster with all three sources. Only reports: it never changes the poster.
  $("check").onclick = guard(async (stale) => {
    const p = P(),
      mine = p.tracks
        .split("\n")
        .map((t) => t.trim())
        .filter(Boolean);
    if (!p.title || !p.artist) return status("The poster needs an album and an artist first.");
    status("Checking…");
    const box = $("checks");
    const facts = (length, date, label, n) =>
      [`${n} tracks`, length || "no length", date || "no date", label || "no label"].join(", ");
    box.replaceChildren(
      el(
        "div",
        {},
        el("b", {}, `Your poster: ${p.title}`),
        el("p", {}, facts(p.length, p.date, p.label, mine.length)),
      ),
    );
    await Promise.all(
      Object.entries(Music.sources).map(async ([name, find]) => {
        const row = el("div", {}, el("b", {}, name), el("p", {}, "Checking…"));
        box.append(row);
        let r, err;
        try {
          r = await find(p.title, p.artist, mine.length);
        } catch (e) {
          err = e.message;
        }
        if (stale()) return;
        if (!r) return row.lastChild.replaceWith(el("p", {}, err || "No matching album found."));
        const diff = Music.compareTracks(mine, r.tracks);
        row.replaceChildren(
          el("a", { href: /^https:\/\//.test(r.url) ? r.url : "#", target: "_blank", rel: "noopener" }, name),
          el("p", {}, facts(r.length, Music.niceDate(r.date), r.label, r.tracks.length)),
          diff.length
            ? el("ul", {}, ...diff.map((d) => el("li", {}, d)))
            : el("p", {}, "Track names and order match."),
        );
      }),
    );
    if (!stale()) status("Done. Nothing on the poster was changed.");
  });
}
