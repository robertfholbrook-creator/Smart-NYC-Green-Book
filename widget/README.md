# Phone widget

The widget shows who represents a New York City location. It is built by the Claude app from the instructions below and reads its data from this repository, so the annual update also reaches the widget.

| | Android | iPhone |
|---|---|---|
| Status | Passed automated checks | **Not tested** |
| Phone location | Read by the map, which can copy it for the widget | Read by the widget |
| Address entry | In the widget | On the map |
| Requirement | Android 12 or later and the current Claude app | iOS 26.4 or later and the current Claude app |

Widgets require a Claude account whose plan includes them.

## Android

Claude widgets on Android cannot read the phone's location. The widget therefore has two controls. The search button accepts an address and shows its representatives on the home screen. The arrow button opens the map, which reads the phone's location and lists the representatives for it.

### Build it

1. Open the Claude app on the phone and start a new chat.
2. Attach `widget/android/widget.js` and `widget/android/widget.json` from this repository.
3. Send this message:

> Make an Android home screen widget from the attached widget.js and widget.json. Keep the code, name, hosts and address input as they are. Run your checks and publish it to my account.

4. On the card that Claude returns, select "Add to home screen" and approve the listed websites.
5. Select the search button and enter an address. The widget starts at City Hall.

### Use the phone's location

1. Select the arrow button and approve the link.
2. When the browser asks, allow the website to use the location. The map lists the representatives.
3. To show the same place in the widget, select "Copy location for widget" on the map.
4. Return to the home screen and select the widget's orange search button.
5. Paste the copied line and send it.

The widget keeps that place until another address or location is entered. It does not follow the phone as it moves.

The map can also be placed on the home screen as an app. Open the website in Chrome, open the menu and select "Add to Home screen". That icon opens the map at the phone's location.

### Call an official

Select the telephone number or the phone icon beside an official. Claude widgets can open web addresses only, so the button opens a call page on the website. The Claude app asks for approval before it opens the page. A widget that accepts typed addresses cannot turn this request off. That page opens the phone app with the number entered, or shows a "Call" button if the browser requires a tap. No call is placed until the caller confirms it in the phone app.

The smallest widget sizes have no room for the phone icon. Select the official's name there to open the map, where the telephone number is a call link.

## iPhone

**Disclaimer: Build Upstream Solutions has not tested these iPhone instructions.** The project was developed for and tested against Android tools. The steps follow the published capabilities of Claude widgets on iPhone, and the result may require correction.

### Build it

1. Open the Claude app on the iPhone and start a new chat.
2. Send this message:

> Make an iPhone home screen widget named NYC Green Book. It shows who represents my current location in New York City.
>
> Read the location with location.current, with precise set to true. For each service below, request https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/arcgis/rest/services/SERVICE/FeatureServer/0/query with geometry=LONGITUDE,LATITUDE, geometryType=esriGeometryPoint, inSR=4326, spatialRel=esriSpatialRelIntersects, outFields=FIELD, returnGeometry=false and f=json. Try a request a second time if the reply has no features list.
>
> Services and fields: NYC_City_Council_Districts, CounDist. NYC_Community_Districts, BoroCD. NYC_State_Assembly_Districts, AssemDist. NYC_State_Senate_Districts, StSenDist. NYC_Congressional_Districts, CongDist. NYC_Borough_Boundary, BoroCode.
>
> Then read https://raw.githubusercontent.com/robertfholbrook-creator/Smart-NYC-Green-Book/HEAD/site/data/widget.json. It has the keys council, community, assembly, senate, congress and borough. Each holds records by district number with name, title, phone and url. The key year is the information year.
>
> Show one row for each office with the district number, name and office. The small size shows the Council member. Larger sizes add the other offices and the information year. If the location is outside New York City, say so. A row opens https://robertfholbrook-creator.github.io/Smart-NYC-Green-Book/ with layer, lat and lng in the address.
>
> Use ground #1B2632, box #2C3B4D, text #EEE9DF, secondary text #C9C1B1 and accent #FFB162.

3. Add the widget from the card that Claude returns, and allow location access.
4. Turn on "Exact location" for the widget if the app offers it. Without it the location is rounded to about one kilometer, which can return the wrong district.

## Use your own copy

Change `REPO` and `SITE` at the top of `widget.js`, or the two project addresses in the iPhone message, to your own repository and website.
