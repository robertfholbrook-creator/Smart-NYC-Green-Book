# How the tool was built

Build Upstream Solutions built this tool in December 2026 with Claude Code, an AI coding assistant from Anthropic. Build Upstream Solutions set the scope, the design system and the publication rules. Claude Code researched the sources and wrote the code, tests and graphics.

## Structure

| Folder | Contents |
|---|---|
| `site/` | The published website: one HTML page, one style sheet, one script and the data |
| `scripts/` | The update script, its configuration and the checks |
| `widget/` | The Android widget and the instructions for both phones |
| `graphics/` | The program that draws the banner, the square and the icons from the map data |
| `tests/` | Tests of the update script and the page |
| `.github/workflows/` | The scheduled update and the publication of the website |

The website is a set of static files and has no server or database. The map is drawn by MapLibre GL JS, which is included in the repository. The browser determines which district contains a point from the boundary files, so the page does not send a visitor's location to any service. On Android, the "Copy location for widget" button places the selected point on the clipboard. An earlier version used the Android share menu, which did not update the widget when tested on a phone. Every telephone number on the website is a call link. The widget's call buttons open `site/call.html`, because Claude widgets can open web addresses only. That page takes the office and district from the link and the number from the website's own data. An address typed in the search field is sent to the City's GeoSearch service.

## Boundary research

ZoLa is the City's Zoning and Land Use map. Its political boundaries come from the Department of City Planning, which also publishes them as public map services. The tool reads those services directly. It draws the lines within about five meters of the source to reduce the file size.

The service returns separate islands as if they were holes in one shape. Without correction, 120 Broadway appears to be outside its own Council district. `scripts/geometry.py` sorts the parts into land and holes, and seven control locations now test the result at each update.

## Official records

Each legislature is read from its own website or, for Congress, from a public-domain directory. Portraits come from those same sources or from an official's own government website. News, campaign and stock photographs are excluded. Where no official portrait is available, the map shows the official's initials.

The script identifies itself and follows each website's published limits, including the City Council's 10-second interval between pages. The State Senate website rejects the script's own identification. For that website the script uses the standard `curl` program under curl's own name. The Senate's published rules for automated visitors permit these pages.

The Staten Island Borough President's website refuses automated access, and the script does not attempt to avoid that restriction.

The Green Book dataset lists people and titles without marking who leads an agency. The script identifies the head by title, in a fixed order that begins with commissioner. Where no title qualifies, the agency is omitted and named in `update-report.md`.

## Design

The page uses the Build Upstream Solutions design system: its color palette, the Instrument Sans typeface, square corners and no shadows. Selected districts use the accent color, and optional outlines use different line patterns so that they do not depend on color.

## Tests completed

As of December 23, 2026, 22 browser tests and 5 data tests pass. The browser tests select all 221 districts and boroughs and confirm the official shown for each. They also test address search, location, refused permission, failed services and an Android-size screen.

The Android widget passed the platform's automated checks. It has been installed on an Android phone. Calling an official from the widget was tested there and reached the phone app. Pasting a copied location has not yet been tested there.
