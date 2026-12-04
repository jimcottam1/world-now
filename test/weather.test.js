// Weather: Open-Meteo answers for many places at once. The saved answer is real (Dublin and New Delhi);
// the fake server repeats them for however many places a request asks for.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture, mockHttp, loadLayer } = require('./helpers');
const fs = require('fs');
const path = require('path');
const { COUNTRIES } = require('../scripts/lib/geo');

// Each test starts without a saved forecast
test.beforeEach(() => fs.rmSync(path.join(process.env.STATE_DIR, 'cache-weather-forecast.json'), { force: true }));

const API = /api\.open-meteo\.com\/v1\/forecast/;
const sample = () => JSON.parse(fixture('openmeteo-weather.json'));

/** Answer each request with one entry per requested place: Delhi for India, Dublin for everything else. */
function server({ edit = x => x, seen = [] } = {}) {
    return [[API, url => {
        seen.push(url);
        const lats = new URL(url).searchParams.get('latitude').split(',');
        const [dublin, delhi] = sample();
        return lats.map((lat, i) => edit({ ...(lat === '28.6' ? delhi : dublin), location_id: i }, i));
    }]];
}

test('every country gets weather, in batches, with times in UTC', async () => {
    const seen = [];
    mockHttp(server({ seen }));
    const d = await loadLayer('weather').fetchWeather();
    const batches = Math.ceil(COUNTRIES.length / 50);
    const now = seen.filter(u => /current=/.test(u)), ahead = seen.filter(u => /daily=/.test(u));
    assert.equal(now.length, batches);
    assert.equal(ahead.length, batches);
    assert.equal(seen.length, 2 * batches, 'the weather now and the forecast are asked for separately');
    assert.match(now[0], /timezone=auto/);
    assert.match(ahead[0], /timezone=auto/);
    assert.match(decodeURIComponent(now[0]), /current=[^&]*uv_index/);
    assert.doesNotMatch(decodeURIComponent(now[0]), /is_day/, 'day or night is worked out, not asked for');
    // Open-Meteo counts a place asked for more than 10 variables as more than one call
    for (const url of [now[0], ahead[0]]) {
        const asked = new URL(url).searchParams;
        const variables = ['current', 'daily'].flatMap(k => asked.get(k)?.split(',') || []);
        assert.ok(variables.length <= 10, `${variables.length} variables in one request`);
    }
    assert.equal(Object.keys(d.countries).length, COUNTRIES.length);

    const india = d.countries.IND;
    assert.equal(india.temp, 19.5);
    assert.equal(india.isDay, false);
    assert.equal(india.uv, 0);
    assert.equal(india.offset, 19800);
    assert.equal(india.tz, 'Asia/Kolkata');
    // 02:45 in India (UTC+5:30) is 21:15 UTC the day before
    assert.equal(india.time, '2026-11-08T21:15:00.000Z');
    assert.equal(india.daily.length, 3);
    assert.deepEqual(india.daily[0], { date: '2026-11-09', code: 3, max: 27.9, min: 18.1, rain: 0, sunrise: '2026-11-09T01:08:00.000Z', sunset: '2026-11-09T12:00:00.000Z' });
    assert.ok(d.sourceTime);
});

test('the forecast is asked for once every few hours; the weather now every run', async t => {
    const seen = [];
    mockHttp(server({ seen }));
    const { fetchWeather, DAILY_HOURS } = loadLayer('weather');
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-09T00:00:00Z') });
    const first = await fetchWeather();
    t.mock.timers.setTime(Date.parse('2026-11-09T00:00:00Z') + (DAILY_HOURS - 1) * 3600000);
    const second = await fetchWeather();
    const forecasts = () => seen.filter(u => /daily=/.test(u)).length;
    const batches = Math.ceil(COUNTRIES.length / 50);
    assert.equal(seen.filter(u => /current=/.test(u)).length, 2 * batches);
    assert.equal(forecasts(), batches);
    assert.deepEqual(second.countries.IND.daily, first.countries.IND.daily);

    t.mock.timers.setTime(Date.parse('2026-11-09T00:00:00Z') + (DAILY_HOURS + 1) * 3600000);
    await fetchWeather();
    assert.equal(forecasts(), 2 * batches);
});

test('forecast days already over where the place is are dropped, keeping 3', async () => {
    // The forecast starts a day before India's local date (2026-11-09), as one fetched yesterday would
    mockHttp(server({ edit: p => ({ ...p, daily: {
        time: ['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11'],
        weather_code: [1, 2, 3, 0], temperature_2m_max: [20, 21, 22, 23], temperature_2m_min: [10, 11, 12, 13],
        precipitation_sum: [0, 0, 0, 0],
        sunrise: ['2026-11-08T06:37', '2026-11-09T06:38', '2026-11-10T06:39', '2026-11-11T06:40'],
        sunset: ['2026-11-08T17:31', '2026-11-09T17:30', '2026-11-10T17:30', '2026-11-11T17:29']
    } }) }));
    const d = await loadLayer('weather').fetchWeather();
    assert.deepEqual(d.countries.IND.daily.map(x => x.date), ['2026-11-09', '2026-11-10', '2026-11-11']);
    // Dublin's local date is still 2026-11-08
    assert.deepEqual(d.countries.IRL.daily.map(x => x.date), ['2026-11-08', '2026-11-09', '2026-11-10']);
});

test('a failed forecast keeps the weather now, with the last forecast', async t => {
    mockHttp(server());
    const { fetchWeather, DAILY_HOURS } = loadLayer('weather');
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-09T00:00:00Z') });
    const first = await fetchWeather();

    t.mock.timers.setTime(Date.parse('2026-11-09T00:00:00Z') + (DAILY_HOURS + 1) * 3600000);
    const [now] = server();
    mockHttp([[/daily=/, { error: true, reason: 'nope' }], now]);
    const second = await fetchWeather();
    assert.equal(second.countries.IND.temp, 19.5);
    assert.deepEqual(second.countries.IND.daily, first.countries.IND.daily);

    // With no forecast ever fetched, the weather still shows, without one
    fs.rmSync(path.join(process.env.STATE_DIR, 'cache-weather-forecast.json'), { force: true });
    const third = await fetchWeather();
    assert.equal(third.countries.IND.temp, 19.5);
    assert.deepEqual(third.countries.IND.daily, []);
});

test('day or night comes from the sun at each place, at the time of the reading', async () => {
    // 12:00 UTC: midday in Ireland, 1 in the morning in New Zealand
    mockHttp(server({ edit: p => ({ ...p, utc_offset_seconds: 0, current: { ...p.current, time: '2026-11-08T12:00', uv_index: 1.25 } }) }));
    const d = await loadLayer('weather').fetchWeather();
    assert.equal(d.countries.IRL.isDay, true);
    assert.equal(d.countries.NZL.isDay, false);
    assert.equal(d.countries.IRL.uv, 1.25);
});

test('a broken UV reading is dropped, not the weather', async () => {
    mockHttp(server({ edit: p => ({ ...p, current: { ...p.current, uv_index: -3 } }) }));
    const d = await loadLayer('weather').fetchWeather();
    assert.equal(d.countries.IRL.uv, null);
    assert.equal(d.countries.IRL.temp, 7.8);
});

test('answers are matched by location_id, not just their order', async () => {
    mockHttp([[API, url => {
        const lats = new URL(url).searchParams.get('latitude').split(',');
        const [dublin, delhi] = sample();
        return lats.map((lat, i) => ({ ...(lat === '28.6' ? delhi : dublin), location_id: i })).reverse();
    }]]);
    const d = await loadLayer('weather').fetchWeather();
    assert.equal(d.countries.IND.tz, 'Asia/Kolkata');
    assert.equal(d.countries.IRL.tz, 'Europe/Dublin');
});

test('impossible temperatures are dropped, and too many gaps throw', async () => {
    mockHttp(server({ edit: (p, i) => i === 0 ? { ...p, current: { ...p.current, temperature_2m: 999 } } : p }));
    const d = await loadLayer('weather').fetchWeather();
    assert.equal(Object.keys(d.countries).length, COUNTRIES.length - Math.ceil(COUNTRIES.length / 50));

    mockHttp(server({ edit: p => ({ ...p, current: null }) }));
    await assert.rejects(loadLayer('weather').fetchWeather(), /usable weather/);
});

test('an answer for the wrong number of places throws', async () => {
    mockHttp([[API, () => sample()]]);
    await assert.rejects(loadLayer('weather').fetchWeather(), /different number/);
    mockHttp([[API, { error: true, reason: 'nope' }]]);
    await assert.rejects(loadLayer('weather').fetchWeather(), /Weather/);
});

test('toUtc', () => {
    const { toUtc } = loadLayer('weather');
    assert.equal(toUtc('2026-11-08T21:00', 0), '2026-11-08T21:00:00.000Z');
    assert.equal(toUtc('2026-11-09T06:00', -18000), '2026-11-09T11:00:00.000Z');
    assert.equal(toUtc('nonsense', 0), null);
});
