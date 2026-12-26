# Album poster maker

Makes a matching set of album posters, at page sizes from A5 to 50 × 70 cm. It runs in your browser
straight from this folder: no server, no install, no build step and no API keys.

## Setup

There is nothing to install. You need a recent browser; Chrome and Edge are the best tested.

1. Get the files: on the repository page, click **Code → Download ZIP** and unzip it, or clone it
   with `git clone`.
2. Open `index.html` in your browser, as described for your system below.

Posters are saved in the browser per address, so stick to one way of opening the app, or move your
posters between them with a set file (see [Make a poster](#make-a-poster)).

### macOS

Double-click `index.html`, or drag it onto a Chrome or Edge window.

To give the app its own window, open Terminal in the folder (right-click the folder in Finder →
**New Terminal at Folder**) and run:

```sh
open -na "Google Chrome" --args --app="file://$PWD/index.html"
```

### Windows

Double-click `index.html`. If it opens in a browser you don't want, right-click it →
**Open with** → Chrome or Edge.

To give the app its own window, open Command Prompt in the folder (type `cmd` in File Explorer's
address bar and press Enter) and run:

```bat
start msedge --app="file:///%cd:\=/%/index.html"
```

Use `start chrome` instead of `start msedge` for Chrome.

### Linux

Open `index.html` from your file manager, or run this in the folder:

```sh
xdg-open index.html
```

To give the app its own window, run whichever of these matches your browser:

```sh
google-chrome --app="file://$PWD/index.html"
chromium --app="file://$PWD/index.html"
```

### If the page doesn't work from disk

Some browsers are strict about pages opened from files. If buttons don't respond or lookups fail,
serve the folder with Python and open <http://localhost:8000> instead. Run this in the folder:

| System | Command |
|---|---|
| macOS, Linux | `python3 -m http.server` |
| Windows | `py -m http.server` |

On macOS, the first run may offer to install the command line developer tools, which include
Python. On Windows, install Python from <https://www.python.org> if `py` isn't found. Press Ctrl+C
to stop the server.

## Make a poster

1. **Look up the album** (or type the details in yourself): album, artist, year, release date,
   length, an optional label, and the tracks, one per line. Track numbers are added for you, and
   long lists split into columns.
2. **Add the cover art**: drop an image on the poster or click **Choose cover**. The app doesn't
   fetch covers. For a sharp print, use about 2200 × 2200 px or larger for A4 and 3000 × 3000 px
   for A3; the note under the cover says what the chosen page size needs.
3. **Pick the colours**: swatches are taken from the cover, and you can choose the paper colour.
4. **Optionally add a Spotify code**: download it with a white background and black bars, then
   choose it as the code image.
5. **Export**: a PDF of one poster, a 300 dpi PNG, the whole set as one PDF, or the whole set as
   separate PDFs in a ZIP. PDF is best for printing, because its text stays sharp at any size.

The page size applies to the whole set. **Save set file** writes every poster to one file you can
load again later or in another browser.

## Look up an album

- **Search MusicBrainz** finds the album, then lists its official editions. The first one is a
  guess: the usual track count, then the artist's home country, then a full date, then the
  earliest. Look through the list before you accept it, because promos and reissues are in there
  too.
- **Check this poster against 3 databases** compares the open poster with MusicBrainz, Deezer and
  Apple Music. It only reports differences and never changes the poster.

Finished lookups are kept in your browser for 30 days, so repeating one is instant. **Clear saved
lookups** makes the app ask the databases again, for example after an album's page has been
corrected.

Lookups need the internet. Editing and exporting work offline.

## The databases

| Source | Good for | Watch out for |
|---|---|---|
| MusicBrainz | Editions, original dates, labels | One request a second per IP address, and it is often busy, so the app retries. Volunteer edited |
| Deezer | Track names, running times | Dates and labels are often a reissue's |
| Apple Music | Track names, running times | The label comes from the copyright line, so it can be the current owner |

Discogs is good for vinyl but needs a personal token. Spotify needs a developer account and a
secret, which can't be kept safe in a page like this. Neither is included.

Deezer and Apple don't let pages opened from disk read their data directly, so `databases.js` loads
their answers as scripts (JSONP). That means trusting those two companies' servers while you use
the check. Remove them from `sources` at the end of `databases.js` if you would rather not.

## The files

| File | What it is |
|---|---|
| `index.html`, `style.css` | The page |
| `app.js` | Layout, drawing, swatches, saving, and PDF, PNG and ZIP export |
| `databases.js` | The three lookups, with no page code in it |
| `lookup.js` | Connects the lookups to the page |
| `fonts/` | Montserrat and Sofia Sans Extra Condensed; `fonts.js` holds the same files as base64 |
| `lib/` | jsPDF 2.5.1 and JSZip 3.10.1 |

The app starts empty: no albums are stored in the code.

## Changing it

- **Add a page size**: add a line to `SIZES` near the top of `app.js`, with the width and height in
  millimetres.
- **Change the layout**: edit `draw()` in `app.js`. Its numbers are millimetres on an A4 page, and
  other sizes scale from that.

## Licence

The app's own code is under the MIT License; see `LICENSE`.

## Third-party licences

- Montserrat and Sofia Sans: SIL Open Font License 1.1 (`fonts/Montserrat-OFL.txt`,
  `fonts/SofiaSans-OFL.txt`)
- jsPDF and JSZip: MIT (`lib/jspdf-LICENSE.txt`, `lib/jszip-LICENSE.txt`)

Album details and cover art belong to their owners.
