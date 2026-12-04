# Backlog

Ideas waiting to be built, roughly in priority order. Agents pick from here; the owner decides what's next. Move an item to **Done** with the commit when it ships.

## Not checked yet
- **Disaster alerts (GDACS):** cyclone, flood and volcano alert levels. Its `robots.txt` only allows visits 04:00–06:45 UTC, one page a minute, so at most a once-a-day fetch in that window. Checked 8 Nov 2026.
- **More cities:** weather for the biggest few cities per large country, if Open-Meteo's daily allowance leaves room (about 8,700 of 10,000 calls a day if a run happens every hour; fewer at the current two-hourly runs).
- **Volcano activity:** Smithsonian Global Volcanism Program weekly report.
- **Daily rates for more currencies:** a source that allows passing rates on (ExchangeRate-API's free tier doesn't).

## Quality
- Tests for the front end's summary rankings and the aurora rule of thumb.
- Smaller countries file: simplify shapes rather than only rounding (now about 1.5 MB, 400 KB compressed).
- Check on a real phone: two-finger map moving, popups near the date line.

## Done
- First version: weather, forecast, air quality, earthquakes, natural events, webcams, World Bank facts (af6d261).
- UV index (in place of Open-Meteo's `is_day`, now worked out from the sun), Day length, Humidity and Wind map views, a live population estimate (World Bank growth rate) and public holidays (Nager.Date).
- Night shading on the map (on by default), day length and tomorrow's change, and a Moon card, all worked out in the browser by `public/sky.js` (no data source).
- Northern and Southern Lights (NOAA Kp), exchange rates (ECB daily, World Bank yearly for the rest), electricity mix (Our World in Data) and a "Clean electricity" map view.
