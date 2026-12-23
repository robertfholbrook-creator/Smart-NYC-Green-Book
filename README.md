# Smart NYC Green Book

The Smart NYC Green Book is a public map of the officials who represent each location in New York City. It covers 157 legislative districts, 59 community districts and the five boroughs. Build Upstream Solutions prepared it and publishes the code so that others can reproduce it.

Website: https://robertfholbrook-creator.github.io/Smart-NYC-Green-Book/

![The map, showing 120 Broadway and its representatives](docs/screenshot.png)

## What the tool shows

The map draws City Council, State Assembly, State Senate, congressional and community districts, and the five boroughs. Moving the pointer over a district opens a pop-up with the official's name, official portrait, telephone, email and chief of staff. Community districts show the district manager, the board chair and the district office contact information.

The side panel finds an address or the visitor's location and lists every representative for that point. A second tab lists citywide officials, Borough Presidents, District Attorneys, deputy mayors and agency heads, with a search field. The year of the information appears at the top of the map.

A phone widget shows the same results on a home screen. Instructions for Android and iPhone are in [widget/README.md](widget/README.md). The iPhone instructions have not been tested.

## Sources

| Information | Source |
|---|---|
| Boundaries | NYC Department of City Planning, the publisher of ZoLa, through its public map services |
| City Council | council.nyc.gov district, member and staff pages |
| State Senate | nysenate.gov senator and contact pages |
| State Assembly | nyassembly.gov member directory |
| Congress | The public-domain `unitedstates/congress-legislators` project |
| Community boards | NYC Open Data, dataset `ruf7-3wgc` |
| Citywide, borough and agency officials | The City's Green Book, NYC Open Data dataset `mdcw-n682` |
| Address search | NYC GeoSearch, Department of City Planning |
| Street map | OpenFreeMap and OpenStreetMap |

## Known gaps

The map uses portraits from official government sources only. Where no official portrait is available, the pop-up and the side panel show the official's initials, and no other source is substituted.

As of December 22, 2026, four officials are shown by initials. They are the Public Advocate, the Bronx and Staten Island Borough Presidents, and the Brooklyn District Attorney.

Chiefs of staff appear only where an official source names them. The State Assembly and the congressional directory do not publish them. Six City Council members and four State Senators listed one as of December 22, 2026.

The City last updated the community board dataset on December 26, 2025. District managers who changed after that date will not appear until the City updates it. The page footer states the date of each source.

## Reproduce the project

1. Copy the repository with GitHub's Fork button.
2. Open Settings, then Pages, and set Source to "GitHub Actions".
3. Open Actions and enable workflows. Scheduled workflows are off in a new fork.
4. Run "Update officials and boundaries" once. The run retrieves the data, checks it and publishes the website.
5. Replace the name, logo and links in `site/index.html`, `site/assets` and `widget/android/widget.js`.

To work on a computer, Python 3.12 and Node are required:

```bash
pip install -r scripts/requirements.txt
```

```bash
python scripts/update_data.py --dry-run
```

```bash
python -m http.server 8000 --directory site
```

The page is then at http://localhost:8000. A full retrieval takes about 20 minutes because the City Council website asks automated visitors to wait 10 seconds between pages.

Two sets of tests check the project. The browser tests require Playwright with Chromium.

```bash
python -m unittest discover tests
```

```bash
node tests/site.test.js
```

## Annual update

The update runs automatically on January 1 and on the first of every other month. It publishes new data only when all checks pass. [docs/annual-update.md](docs/annual-update.md) describes the schedule, the checks and the response to a failure.

## How it was built

[docs/how-it-was-built.md](docs/how-it-was-built.md) records the research, the design decisions and the problems found in the source data.

## AI disclosure

Build Upstream Solutions built this website with Claude, an artificial intelligence (AI) system from Anthropic. Software collects the information from official sources and updates it automatically on January 1 each year, with a further check on the first of each month. The information may not be up to date, and no person has reviewed it for accuracy. Confirm details with the official's office before relying on them. The same statement appears at the bottom of the website.

## License

The code is available under the MIT License. The license does not cover the official portraits, which belong to the offices that published them. It also does not cover the name and logo of Build Upstream Solutions. The Instrument Sans typeface is under the SIL Open Font License, and MapLibre GL JS is under its own license in `site/vendor`.

This is not an official City of New York website.
