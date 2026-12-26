// The poster maker: drawing, editing, saving and exporting.

const $ = (i) => document.getElementById(i),
  F = ["title", "artist", "year", "date", "length", "label", "tracks"];
const PAPERS = ["#e8e4d6", "#ffffff", "#e3dfe6", "#d9e0dc", "#1d1b1c"],
  GREY = ["#2b2b2b", "#5c5c5c", "#8a8a8a", "#b5b5b5", "#dadada"];
const blank = () => ({
  id: Date.now() + Math.random(),
  title: "",
  artist: "",
  year: "",
  date: "",
  length: "",
  label: "",
  tracks: "",
  paper: PAPERS[0],
  sw: [...GREY],
  cover: null,
  code: null,
});
const key = (p) => (p.artist + "|" + p.title).trim().toLowerCase();
// Page sizes in millimetres. The layout is designed on A4 (210 x 297) and scaled to fit, centred, on the others.
const SIZES = {
  A5: [148, 210],
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  "US Letter": [215.9, 279.4],
  "US Tabloid (11 × 17 in)": [279.4, 431.8],
  "8 × 10 in": [203.2, 254],
  "12 × 18 in": [304.8, 457.2],
  "18 × 24 in": [457.2, 609.6],
  "30 × 40 cm": [300, 400],
  "50 × 70 cm": [500, 700],
};
let size = "A4";
const page = () => {
  const [w, h] = SIZES[size],
    k = Math.min(w / 210, h / 297);
  return { w, h, k, x: (w - 210 * k) / 2, y: (h - 297 * k) / 2 };
};
let list = [blank()],
  cur = 0,
  gone = null;
const imgs = new WeakMap(),
  P = () => list[cur],
  say = (t) => ($("msg").textContent = t);

// Images are kept as blobs; decoded copies are cached here.
async function img(b) {
  if (!b) return null;
  if (imgs.has(b)) return imgs.get(b);
  const i = new Image(),
    u = URL.createObjectURL(b);
  try {
    i.src = u;
    await i.decode();
    imgs.set(b, i);
    return i;
  } catch (e) {
    return null;
  }
}
const lum = (h) => {
  const n = parseInt(h.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

// Draws a poster in millimetres on a page of the chosen size, w pixels wide.
// With ops, every text line and rectangle is also recorded, for the PDF.
async function draw(c, p, w, ops) {
  const [cv, cd] = await Promise.all([img(p.cover), img(p.code)]),
    x = c.getContext("2d");
  const g = page(),
    z = w / g.w;
  c.width = Math.round(w);
  c.height = Math.round(z * g.h);
  x.setTransform(z * g.k, 0, 0, z * g.k, z * g.x, z * g.y);
  x.imageSmoothingQuality = "high";
  const put = (t, X, Y) => {
      x.fillText(t, X, Y);
      ops?.push({ t: String(t), X, Y, font: x.font, align: x.textAlign, color: x.fillStyle });
    },
    box = (X, Y, w, h) => {
      x.fillRect(X, Y, w, h);
      ops?.push({ X, Y, w, h, alpha: x.globalAlpha, color: x.fillStyle });
    };
  const ink = lum(p.paper) < 0.45 ? "#f4f0e6" : "#111111",
    L = 16,
    R = 194,
    W = 178;
  const big = (s) => (x.font = `800 ${s}px "Sofia Sans Extra Condensed",Impact,sans-serif`),
    txt = (s, b = 500) => (x.font = `${b} ${s}px Montserrat,Arial,sans-serif`);
  const fit = (t, s, max) => {
    big(s);
    const m = x.measureText(t).width;
    if (m > max) big((s * max) / m);
  };
  x.fillStyle = p.paper;
  box(-g.x / g.k, -g.y / g.k, g.w / g.k, g.h / g.k);
  x.fillStyle = ink;
  box(L, 11, W, 0.5);
  x.textAlign = "right";
  big(9);
  put(p.year, R, 20.5);
  const yw = x.measureText(p.year).width;
  x.textAlign = "left";
  fit(p.title, 18, W - yw - 8);
  put(p.title, L, 28.5);
  if (cv) {
    const s = Math.min(cv.naturalWidth, cv.naturalHeight);
    x.drawImage(cv, (cv.naturalWidth - s) / 2, (cv.naturalHeight - s) / 2, s, s, L, 34, W, W);
  } else {
    x.globalAlpha = 0.12;
    box(L, 34, W, W);
    x.globalAlpha = 1;
    x.textAlign = "center";
    txt(6, 600);
    put("Drop the cover here", 105, 122);
    txt(4);
    put("or click to choose an image", 105, 130);
    x.textAlign = "left";
  }
  fit(p.artist, 12.5, W);
  put(p.artist, L, 224.5);
  // Tracklist: the column count that allows the largest type wins.
  const T = p.tracks
    .split("\n")
    .map((t) => t.trim().replace(/^\d+[.)]\s+/, ""))
    .filter(Boolean)
    .map((t, i) => `${i + 1}. ${t}`);
  if (T.length) {
    const H = 54,
      TW = 120,
      gap = 5;
    let best = { s: 0 };
    for (let n = 1; n <= 4; n++) {
      const rows = Math.ceil(T.length / n);
      txt(10);
      const cw = [];
      for (let k = 0; k < n; k++)
        cw.push(Math.max(0, ...T.slice(k * rows, k * rows + rows).map((t) => x.measureText(t).width / 10)));
      const s = Math.min(3.8, H / rows / 1.36, (TW - gap * (n - 1)) / cw.reduce((a, b) => a + b, 0));
      if (s > best.s + 0.01) best = { s, rows, cw, n };
    }
    txt(best.s);
    let X = L;
    for (let k = 0; k < best.n; k++) {
      T.slice(k * best.rows, k * best.rows + best.rows).forEach((t, i) => put(t, X, 233 + i * best.s * 1.36));
      X += best.cw[k] * best.s + gap;
    }
  }
  x.textAlign = "right";
  let y = 233;
  for (const [k, v] of [
    ["Release date", p.date],
    ["Album length", p.length],
    ["Label", p.label],
  ])
    if (v) {
      txt(3.1, 600);
      put(k, R, y);
      txt(3.5);
      const m = x.measureText(v).width;
      if (m > 50) txt((3.5 * 50) / m);
      put(v, R, y + 5);
      y += 12;
    }
  if (cd) {
    const r = cd.naturalWidth / cd.naturalHeight || 4,
      h = Math.min(11, 46 / r);
    if (lum(p.paper) >= 0.45) x.globalCompositeOperation = "multiply";
    x.drawImage(cd, R - h * r, 268.5, h * r, h);
    x.globalCompositeOperation = "source-over";
  }
  p.sw.forEach((s, i) => {
    x.fillStyle = s;
    box(R - 46 + i * 9.2, 281, 9.25, 5.5);
  });
}

// Five representative colours, dark to light, by k-means on a small copy.
async function pick(b) {
  const i = await img(b);
  if (!i) return [...GREY];
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  x.drawImage(i, 0, 0, 64, 64);
  const d = x.getImageData(0, 0, 64, 64).data,
    px = [];
  for (let k = 0; k < d.length; k += 4) px.push([d[k], d[k + 1], d[k + 2]]);
  const D = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2,
    C = [px[0]];
  while (C.length < 5) {
    let m = -1,
      q = px[0];
    for (const p of px) {
      const v = Math.min(...C.map((c) => D(c, p)));
      if (v > m) {
        m = v;
        q = p;
      }
    }
    C.push(q);
  }
  for (let t = 0; t < 12; t++) {
    const S = C.map(() => [0, 0, 0, 0]);
    for (const p of px) {
      let j = 0;
      for (let k = 1; k < 5; k++) if (D(C[k], p) < D(C[j], p)) j = k;
      S[j][0] += p[0];
      S[j][1] += p[1];
      S[j][2] += p[2];
      S[j][3]++;
    }
    S.forEach((s, k) => {
      if (s[3]) C[k] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
  }
  return C.map((c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")).sort(
    (a, b) => lum(a) - lum(b),
  );
}

// Saving in this browser
const idb = new Promise((r) => {
  try {
    const q = indexedDB.open("album-posters", 1);
    q.onupgradeneeded = () => q.result.createObjectStore("s");
    q.onsuccess = () => r(q.result);
    q.onerror = () => r(null);
  } catch (e) {
    r(null);
  }
});
let st;
function save() {
  clearTimeout(st);
  st = setTimeout(async () => {
    const d = await idb;
    try {
      d?.transaction("s", "readwrite").objectStore("s").put({ list, cur, size }, "all");
    } catch (e) {
      say("Could not save in this browser. Export before you close the page.");
    }
  }, 250);
}
const load = async () => {
  const d = await idb;
  return (
    d &&
    new Promise((r) => {
      try {
        const q = d.transaction("s").objectStore("s").get("all");
        q.onsuccess = () => r(q.result);
        q.onerror = () => r(null);
      } catch (e) {
        r(null);
      }
    })
  );
};

// Preview: one draw at a time, always finishing on the latest state.
let busy = false,
  again = false;
async function show() {
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  do {
    again = false;
    const p = P(),
      o = document.createElement("canvas");
    await draw(o, p, 1240);
    $("view").width = o.width;
    $("view").height = o.height;
    $("view").getContext("2d").drawImage(o, 0, 0);
    const t = $("set").children[cur]?.querySelector("canvas");
    if (t && p === P()) await draw(t, p, 192);
  } while (again);
  busy = false;
}
const changed = () => {
  show();
  save();
};
async function info() {
  const p = P(),
    i = await img(p.cover);
  if (p !== P()) return;
  if (!i) {
    const n = Math.ceil(((178 * page().k) / 25.4) * 3) * 100;
    $("cinfo").textContent = `About ${n} × ${n} px or larger prints sharply at ${size}.`;
    return;
  }
  const s = Math.min(i.naturalWidth, i.naturalHeight),
    dpi = Math.round(s / ((178 * page().k) / 25.4));
  $("cinfo").textContent =
    `${i.naturalWidth} × ${i.naturalHeight} px, prints at ${dpi} dpi. ` +
    (dpi >= 250
      ? `Sharp at ${size}.`
      : dpi >= 150
        ? `Fine at ${size}; a larger file would be crisper.`
        : `This will look soft at ${size}. Look for a larger file.`);
}
function swatches() {
  $("sw").replaceChildren(
    ...P().sw.map((s, i) => {
      const e = document.createElement("input");
      e.type = "color";
      e.value = s;
      e.ariaLabel = "Swatch " + (i + 1);
      e.oninput = () => {
        P().sw[i] = e.value;
        changed();
      };
      return e;
    }),
  );
  $("papers").replaceChildren(
    ...PAPERS.map((c) => {
      const b = document.createElement("button");
      b.style.cssText =
        `background:${c};width:44px;padding:0` + (c === P().paper ? ";outline:3px solid #e8a33d" : "");
      b.ariaLabel = "Paper " + c;
      b.onclick = () => {
        P().paper = c;
        swatches();
        changed();
      };
      return b;
    }),
    Object.assign(document.createElement("input"), {
      type: "color",
      value: P().paper,
      ariaLabel: "Custom paper colour",
      oninput() {
        P().paper = this.value;
        changed();
      },
    }),
  );
}
function menu() {
  $("which").replaceChildren(
    ...list.map(
      (p, i) =>
        new Option(
          (p.cover ? "✓ " : "") + ([p.title, p.artist].filter(Boolean).join(", ") || "Untitled"),
          i,
          false,
          i === cur,
        ),
    ),
  );
  const n = list.filter((p) => p.cover).length;
  $("left").textContent = `${n} of ${list.length} posters have a cover.`;
}
function openPoster() {
  $("size").value = size;
  document.documentElement.style.setProperty("--r", page().w / page().h);
  menu();
  F.forEach((f) => ($(f).value = P()[f]));
  swatches();
  info();
  $("set").replaceChildren(
    ...list.map((p, i) => {
      const b = document.createElement("button");
      b.ariaLabel = p.title || "Untitled poster";
      b.setAttribute("aria-pressed", i === cur);
      const c = document.createElement("canvas");
      b.append(c);
      draw(c, p, 192);
      b.onclick = () => {
        cur = i;
        openPoster();
      };
      return b;
    }),
  );
  const a = document.createElement("button");
  a.id = "add";
  a.textContent = "+";
  a.ariaLabel = "Add a poster";
  a.onclick = () => {
    const n = blank();
    n.paper = P().paper;
    list.push(n);
    cur = list.length - 1;
    openPoster();
    $("title").focus();
  };
  $("set").append(a);
  const b = $("set").children[cur];
  $("set").scrollLeft = b.offsetLeft - $("set").offsetLeft - $("set").clientWidth / 2 + 32;
  changed();
}
$("size").replaceChildren(...Object.keys(SIZES).map((n) => new Option(n)));
$("size").onchange = (e) => {
  size = e.target.value;
  openPoster();
};
$("which").onchange = (e) => {
  cur = +e.target.value;
  openPoster();
};

F.forEach((f) =>
  $(f).addEventListener("input", () => {
    P()[f] = $(f).value;
    menu();
    changed();
  }),
);
async function setImg(k, b) {
  if (!b) return;
  const p = P();
  if (!(await img(b))) {
    say("That file could not be read as an image. Try a JPG or PNG.");
    return;
  }
  p[k] = b;
  if (k === "cover") p.sw = await pick(b);
  say("");
  menu();
  if (p === P()) {
    swatches();
    info();
  }
  changed();
}
for (const k of ["cover", "code"]) {
  $(k).onchange = (e) => {
    setImg(k, e.target.files[0]);
    e.target.value = "";
  };
  $("un" + k).onclick = () => {
    P()[k] = null;
    if (k === "cover") {
      P().sw = [...GREY];
      swatches();
      info();
      menu();
    }
    changed();
  };
}
$("view").onclick = () => $("cover").click();
addEventListener("dragover", (e) => {
  e.preventDefault();
  $("wall").classList.add("over");
});
addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) $("wall").classList.remove("over");
});
addEventListener("drop", (e) => {
  e.preventDefault();
  $("wall").classList.remove("over");
  setImg("cover", e.dataTransfer.files[0]);
});
$("repick").onclick = async () => {
  if (!P().cover) return say("Add a cover first.");
  P().sw = await pick(P().cover);
  swatches();
  changed();
};
$("dup").onclick = () => {
  list.splice(cur + 1, 0, { ...P(), id: Date.now() + Math.random(), sw: [...P().sw] });
  cur++;
  openPoster();
};
$("del").onclick = () => {
  gone = [cur, P()];
  list.splice(cur, 1);
  if (!list.length) list = [blank()];
  cur = Math.min(cur, list.length - 1);
  $("undo").hidden = false;
  openPoster();
};
$("delall").onclick = () => {
  gone = [cur, null, list];
  list = [blank()];
  cur = 0;
  $("undo").hidden = false;
  openPoster();
};
$("undo").onclick = () => {
  if (gone[2]) {
    list = [...gone[2], ...list.filter((p) => p.title || p.cover)];
    cur = gone[0];
    $("undo").hidden = true;
    return openPoster();
  }
  list.splice(gone[0], 0, gone[1]);
  cur = gone[0];
  $("undo").hidden = true;
  openPoster();
};

const fileName = (p) =>
  ([p.artist, p.title].filter(Boolean).join(" - ") || "Album poster").replace(/[^\p{L}\p{N} ._-]/gu, "");
const full = async (p) => {
  const c = document.createElement("canvas");
  await draw(c, p, (page().w / 25.4) * 300);
  return c;
};
// PDF: real text with embedded fonts, vector shapes, and each cover at its own resolution.
// FONT_DATA comes from fonts/fonts.js, since a page opened from disk can't read files by itself.
const getFonts = async () => Object.entries(FONT_DATA).map(([w, data]) => [w, `font-${w}.ttf`, data]);
const canvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const x = c.getContext("2d");
  x.imageSmoothingQuality = "high";
  return [c, x];
};
// jsPDF rounds colours enough to tint the paper, so the exact fill is written directly.
const fill = (d, h) =>
  d.internal.write(
    [1, 3, 5].map((k) => (parseInt(h.slice(k, k + 2), 16) / 255).toFixed(5)).join(" ") + " rg",
  );
const [, ruler] = canvas(1, 1),
  DPMM = 600 / 25.4;
function pdfText(d, o, k) {
  const w = o.font.match(/^\d+/)?.[0] || "500",
    size = parseFloat(o.font.match(/([\d.]+)px/)[1]) * k;
  ruler.font = o.font.replace(/[\d.]+px/, "200px");
  const at = (n) => (ruler.measureText(o.t.slice(0, n)).width * size) / 200,
    W = at(o.t.length);
  const X = o.align === "right" ? o.X - W : o.align === "center" ? o.X - W / 2 : o.X;
  d.setFont("f" + w, "normal");
  d.setFontSize((size * 72) / 25.4);
  d.setTextColor(o.color);
  const m = d.getFont().metadata;
  // Letters the font lacks (Arabic, Japanese and so on) go in as a 600 dpi picture of that line.
  if ([...o.t].some((c) => !m.characterToGlyph(c.codePointAt(0)))) {
    const pad = size * 0.5,
      [c, x] = canvas((W + 2 * pad) * DPMM, size * 2 * DPMM);
    x.scale(DPMM, DPMM);
    x.font = o.font.replace(/[\d.]+px/, size + "px");
    x.fillStyle = o.color;
    x.fillText(o.t, pad, size * 1.4);
    d.addImage(
      c.toDataURL("image/png"),
      "PNG",
      X - pad,
      o.Y - size * 1.4,
      W + 2 * pad,
      size * 2,
      undefined,
      "FAST",
    );
    return;
  }
  // Follow the browser's kerning: start a new run wherever the plain advance drifts.
  let from = 0;
  for (let n = 1; n <= o.t.length; n++) {
    if (n < o.t.length && Math.abs(at(n) - at(from) - d.getTextWidth(o.t.slice(from, n))) < size * 0.004)
      continue;
    const end = n;
    d.text(o.t.slice(from, end), X + at(from), o.Y);
    from = end;
  }
}
async function pdf(ps) {
  let fonts;
  try {
    fonts = await getFonts();
  } catch (e) {
    fonts = null;
  }
  const g = page(),
    k = g.k,
    X = (v) => g.x + v * k,
    Y = (v) => g.y + v * k,
    d = new jspdf.jsPDF({ unit: "mm", format: [g.w, g.h], compress: true });
  fonts?.forEach(([w, f, data]) => {
    d.addFileToVFS(f, data);
    d.addFont(f, "f" + w, "normal");
  });
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (i) d.addPage([g.w, g.h]);
    if (ps.length > 1) say(`Preparing poster ${i + 1} of ${ps.length}…`);
    if (!fonts) {
      d.addImage((await full(p)).toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, g.w, g.h);
      continue;
    }
    const ops = [];
    await draw(document.createElement("canvas"), p, 420, ops);
    for (const o of ops)
      if (o.t === undefined) {
        if (o.alpha < 1) d.setGState(new d.GState({ opacity: o.alpha }));
        fill(d, o.color);
        d.rect(X(o.X), Y(o.Y), o.w * k, o.h * k, "F");
        if (o.alpha < 1) d.setGState(new d.GState({ opacity: 1 }));
      } else if (o.t) pdfText(d, { ...o, X: X(o.X), Y: Y(o.Y) }, k);
    const cv = await img(p.cover),
      cd = await img(p.code);
    if (cv) {
      const s = Math.min(cv.naturalWidth, cv.naturalHeight),
        n = Math.min(s, Math.round(((178 * k) / 25.4) * 400)),
        [c, x] = canvas(n, n);
      x.fillStyle = p.paper;
      x.fillRect(0, 0, n, n);
      x.drawImage(cv, (cv.naturalWidth - s) / 2, (cv.naturalHeight - s) / 2, s, s, 0, 0, n, n);
      d.addImage(c.toDataURL("image/jpeg", 0.96), "JPEG", X(16), Y(34), 178 * k, 178 * k);
    }
    if (cd) {
      const r = cd.naturalWidth / cd.naturalHeight || 4,
        h = Math.min(11, 46 / r),
        [c, x] = canvas(h * r * k * DPMM, h * k * DPMM);
      x.fillStyle = p.paper;
      x.fillRect(0, 0, c.width, c.height);
      if (lum(p.paper) >= 0.45) x.globalCompositeOperation = "multiply";
      x.drawImage(cd, 0, 0, c.width, c.height);
      d.addImage(
        c.toDataURL("image/png"),
        "PNG",
        X(194 - h * r),
        Y(268.5),
        h * r * k,
        h * k,
        undefined,
        "FAST",
      );
    }
    await new Promise((r) => setTimeout(r));
  }
  return d.output("blob");
}
function download(filename, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function out(filename, make, ps) {
  const B = ["pdf", "png", "all", "zip", "saveset"].map($);
  B.forEach((b) => (b.disabled = true));
  say("Preparing the file…");
  try {
    download(filename, await make());
    const n = ps.filter((p) => !p.cover).length;
    say("File ready." + (n ? ` ${n === 1 ? "One poster has" : n + " posters have"} no cover yet.` : ""));
  } catch (e) {
    say("The file could not be made: " + e.message);
  }
  B.forEach((b) => (b.disabled = false));
}
$("pdf").onclick = () => out(fileName(P()) + ".pdf", () => pdf([P()]), [P()]);
$("png").onclick = () =>
  out(
    fileName(P()) + ".png",
    async () => {
      const c = await full(P());
      return new Promise((ok, no) =>
        c.toBlob(
          (b) => (b ? ok(b) : no(Error("this page size is too large for a PNG here. Use PDF."))),
          "image/png",
        ),
      );
    },
    [P()],
  );
// One PDF per poster, in a single ZIP; posters with the same name get a number.
async function zip(ps) {
  const z = new JSZip(),
    used = new Set();
  for (let i = 0; i < ps.length; i++) {
    say(`Preparing poster ${i + 1} of ${ps.length}…`);
    const b = fileName(ps[i]);
    let f = b,
      n = 2;
    while (used.has(f.toLowerCase())) f = `${b} ${n++}`;
    used.add(f.toLowerCase());
    z.file(f + ".pdf", await pdf([ps[i]]));
  }
  return z.generateAsync({ type: "blob" });
}
$("zip").onclick = () => out("Album posters.zip", () => zip(list), list);
// Set files: every poster as JSON, with images as data URLs.
const toURL = (b) =>
  b
    ? new Promise((ok, no) => {
        const f = new FileReader();
        f.onload = () => ok(f.result);
        f.onerror = no;
        f.readAsDataURL(b);
      })
    : null;
const toBlob = (u) => {
  const m = /^data:(image\/[\w.+-]+);base64,(.*)$/s.exec(u || "");
  return m ? new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] }) : null;
};
const saveSet = async () =>
  new Blob(
    [
      JSON.stringify({
        kind: "album-posters",
        version: 1,
        size,
        posters: await Promise.all(
          list.map(async (p) => ({ ...p, cover: await toURL(p.cover), code: await toURL(p.code) })),
        ),
      }),
    ],
    { type: "application/json" },
  );
async function openSet(file) {
  let d;
  try {
    d = JSON.parse(await file.text());
  } catch (e) {}
  if (d?.kind !== "album-posters" || !Array.isArray(d.posters))
    return say("That is not a set file from this poster maker.");
  const hex = (h) => /^#[0-9a-f]{6}$/i.test(h),
    used = new Set();
  let added = 0,
    replaced = 0;
  for (const q of d.posters) {
    const p = blank();
    F.forEach((f) => {
      if (typeof q[f] === "string") p[f] = q[f];
    });
    if (hex(q.paper)) p.paper = q.paper;
    if (Array.isArray(q.sw) && q.sw.length === 5 && q.sw.every(hex)) p.sw = q.sw;
    p.cover = toBlob(q.cover);
    p.code = toBlob(q.code);
    const i = list.findIndex((o) => !used.has(o) && key(o) === key(p));
    if (i < 0) {
      list.push(p);
      added++;
    } else {
      list[i] = p;
      replaced++;
    }
    used.add(p);
  }
  if (added + replaced) list = list.filter((p) => used.has(p) || p.title || p.artist || p.tracks || p.cover);
  if (Object.hasOwn(SIZES, d.size)) size = d.size;
  cur = Math.min(cur, list.length - 1);
  openPoster();
  say(`Set opened: ${replaced} replaced, ${added} added.`);
}
$("saveset").onclick = () => out("Album posters set.json", saveSet, []);
$("openset").onchange = (e) => {
  const f = e.target.files[0];
  if (f) openSet(f);
  e.target.value = "";
};
$("all").onclick = () => out("Album posters.pdf", () => pdf(list), list);

(async () => {
  const s = await load();
  if (s?.list?.length) {
    list = s.list;
    cur = Math.min(s.cur || 0, list.length - 1);
    if (SIZES[s.size]) size = s.size;
  }
  openPoster();
  try {
    await Promise.all(
      ['800 20px "Sofia Sans Extra Condensed"', "500 20px Montserrat", "600 20px Montserrat"].map((f) =>
        document.fonts.load(f),
      ),
    );
  } catch (e) {}
  openPoster();
})();
