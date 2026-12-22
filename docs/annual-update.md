# Annual update

The update is a scheduled GitHub Actions workflow, `.github/workflows/update-data.yml`. It runs on GitHub's servers and requires no computer to be left on.

## Schedule

| Run | Purpose |
|---|---|
| January 1 | Changes the information year and retrieves all officials and boundaries |
| January 4, 8, 15 and 22 | Adds newly elected members after their official pages are posted |
| First of every other month | Records vacancies and staff changes, and keeps the schedule active |

New terms do not all begin on January 1. Congressional terms begin on January 3, so the January 1 run still lists the members then in office. The later January runs replace them. In January of an odd year, the page footer names any legislature whose list has not yet changed.

GitHub stops scheduled workflows in a public repository after 60 days without activity. The monthly run prevents that. Scheduled runs start from the default branch only and can begin later than the stated time.

## Checks before publication

The script retrieves everything into a temporary folder and applies the checks in `scripts/validate.py`. These are the principal checks:

- Each layer has the expected number of districts: 51 Council, 59 community, 65 Assembly, 28 Senate, 13 congressional and 5 borough.
- Each district has an official or a recorded vacancy, and no layer has more than four vacancies.
- At least 95 percent of legislators have a telephone number or email address.
- At least 90 percent of State Senators, 94 percent of Council and Assembly members and 60 percent of House members have a portrait.
- No more than 75 percent of the names in a legislature changed since the previous update.
- Seven known locations fall in exactly one district of each layer, and in the correct borough and community district.

If all checks pass, the workflow saves the data and publishes the website. If one fails, the published map does not change, and the workflow opens an issue in the repository with the reason. GitHub emails that issue to people who watch the repository.

## Portraits after an election

An official's website can show the previous officeholder's portrait for a period after a change. The script compares each new image with the previous one. When the name has changed and the image has not, the map omits the portrait.

Portraits of citywide and borough officials are listed by name in `scripts/config.json`. After an election for one of those offices, a person may add the address of the new official portrait there. Use an image from the official's own government website only. If none is available, leave the entry out, and the map shows the official's initials.

## Run or correct an update by hand

Open Actions, select "Update officials and boundaries" and select "Run workflow". The file `update-report.md` lists the officials who changed and any item the script could not find.

A failure usually means that an official website changed its page layout or that a district count changed. Page readers are in `scripts/update_data.py`, and the expected counts are in `scripts/config.json`.
