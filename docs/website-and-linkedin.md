# Website link and LinkedIn post

## Files

| Use | File | Size |
|---|---|---|
| LinkedIn banner | `site/assets/linkedin-banner.png` | 2400 x 1254 |
| Website landing page square | `site/assets/landing-square.png` | 2400 x 2400 |

## LinkedIn post

New York City residents are represented by a City Council member, an Assembly Member, a State Senator, a member of Congress, a Borough President and a community board. Those records sit on separate government websites.

Build Upstream Solutions has published the Smart NYC Green Book, a public map that places them in one view. Enter an address, or select a point on the map, to see each representative's name, contact information and official portrait where one is available. For community districts, the map lists the district manager and the district office.

The boundaries come from the Department of City Planning, and the records come from official City, State and federal sources. The map states the year of its information and is scheduled to update each January 1.

The code is public, with documentation of how the tool was built, for others who want to reproduce it.

Map: https://robertfholbrook-creator.github.io/Smart-NYC-Green-Book/
Code: https://github.com/robertfholbrook-creator/Smart-NYC-Green-Book

## Link for the landing page

In a website builder, upload the square, set its link to the map address and use this alternative text: "Smart NYC Green Book, a map of New York City representatives". For a custom HTML block, use this code:

```html
<a href="https://robertfholbrook-creator.github.io/Smart-NYC-Green-Book/" style="display:block;max-width:480px">
  <img src="https://robertfholbrook-creator.github.io/Smart-NYC-Green-Book/assets/landing-square.png"
       alt="Smart NYC Green Book, a map of New York City representatives" style="display:block;width:100%;height:auto">
</a>
```
