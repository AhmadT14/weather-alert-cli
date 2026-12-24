# Weather Alert System

![CI](https://github.com/AhmadT14/weather-alert-cli/actions/workflows/ci.yml/badge.svg)

A TypeScript command-line tool that imports years of weather-station readings from a CSV file into MongoDB, detects dangerous or unusual weather from configurable rules, and lets you query the alerts it found.

## How it works

```mermaid
flowchart LR
    CSV["weather.csv"] -->|import| IMP["Import<br/>stream + validate"]
    IMP --> R[("readings")]
    CFG["config/alerts.json"] --> DET
    R -->|detect| DET["Detect<br/>evaluate rules"]
    DET --> A[("alerts")]
    A -->|alerts| OUT["Alert list"]
```

1. **Import** streams the CSV row by row, validates each row and stores it as a reading.
2. **Detect** walks through the readings in time order and checks every alert rule.
3. **Alerts** lists the stored alerts, with filters.

## Features

- **Streaming CSV import**: the file is never loaded into memory at once. Rows are validated with Zod and written to MongoDB in batches of 1,000.
- **Safe re-imports**: a unique index on `record_time` skips duplicate readings, so importing the same file twice inserts nothing the second time.
- **Import report**: rows read, inserted, duplicates, bad timestamps, and empty, non-numeric or out-of-range values per field.
- **16 alert rules** in four groups: single readings, rapid changes over a time window, a calculated wind chill, and combined storm conditions.
- **Events, not noise**: consecutive matching readings become one alert with a start, an end, a peak value and a message.
- **Configurable thresholds** in `config/alerts.json`, validated at startup. Changing a threshold needs no code change.
- **Alert queries** by code, severity and date range.

## Tech stack

TypeScript · Node.js · MongoDB · Zod · Commander · csv-parse · Vitest · mongodb-memory-server · ESLint · Prettier · Docker Compose · GitHub Actions

## Getting started

You need Node.js (an active LTS release) and MongoDB, either local or hosted.

```powershell
npm ci
cp .env.example .env
docker compose up -d
```

The included container starts a local MongoDB, and its named volume keeps the data between restarts. The example `.env` connects to it. For a hosted database, change `MONGODB_URI` in `.env`. The application uses the `weather_db` database.

Build and run the compiled CLI:

```powershell
npm run build
node dist/cli.js --help
```

Or run the TypeScript source directly with `npm run dev -- <command>`.

## Usage

Import a CSV file:

```powershell
npm run dev -- import path/to/weather.csv
```

Detect alerts for a date range (both dates are inclusive):

```powershell
npm run dev -- detect --from 2018-01-01 --to 2018-12-31
```

Running `detect` again for the same range replaces the alerts in that range instead of duplicating them.

List alerts, optionally filtered by code, severity or date:

```powershell
npm run dev -- alerts --code WIND_HIGH
npm run dev -- alerts --severity warning --from 2018-01-01 --to 2018-12-31
```

## Data import

Each CSV row has `record_time`, `air_pres`, `air_temp`, `water_temp`, `wind_dir` and `wind_speed`.

- `record_time` (`YYYY-MM-DD HH:MM:SS`) has no timezone, so it is treated as **UTC**.
- Temperatures are in °C, pressure in hPa and wind direction in degrees.
- Wind speed arrives in m/s and is converted to **km/h** (`× 3.6`). All wind thresholds use km/h.

| Situation                          | What happens                                               |
| ---------------------------------- | ---------------------------------------------------------- |
| Valid row                          | Stored as a reading                                        |
| Empty or non-numeric value         | The reading is kept and that field is set to `null`        |
| Value outside the valid range      | The reading is kept, the field is `null`, and it's counted |
| `record_time` already stored       | The row is skipped and counted as a duplicate              |
| `record_time` that can't be parsed | The row is skipped and counted                             |

<details>
<summary>Valid ranges (values outside them are treated as sensor errors)</summary>

| Field        | Range          |
| ------------ | -------------- |
| `air_temp`   | −90 … 60 °C    |
| `water_temp` | −5 … 40 °C     |
| `air_pres`   | 850 … 1090 hPa |
| `wind_speed` | 0 … 400 km/h   |
| `wind_dir`   | 0 … 360°       |

</details>

## Alert detection

Every alert has a **code** and a **severity**:

| Severity   | Meaning                         |
| ---------- | ------------------------------- |
| `warning`  | Dangerous: action is needed now |
| `advisory` | Caution: could become a problem |
| `info`     | Informational: not dangerous    |

**One event, one alert.** If the wind stays above 80 km/h for three hours, that is one alert lasting three hours, not one alert per reading.

- An alert starts at the first matching reading and ends at the last one.
- It ends when the next reading no longer matches, or when there are no readings for more than **2 hours**.
- A rule that needs a field whose value is `null` is skipped for that reading.

<details>
<summary>Example of a stored alert</summary>

```ts
{
  code: "WIND_HIGH",
  severity: "warning",
  startTime: new Date("2016-02-08T03:10:00Z"),
  endTime: new Date("2016-02-08T05:20:00Z"),
  readingsCount: 14,
  peak: { field: "wind_speed", value: 97.2, time: new Date("2016-02-08T04:00:00Z") },
  message: "Wind above 80 km/h for 2 h 10 min, peak 97.2 km/h"
}
```

</details>

<details>
<summary>All 16 alert rules</summary>

**Single-reading rules** use only the current reading.

| Code                | Severity | Condition                 |
| ------------------- | -------- | ------------------------- |
| `WIND_HIGH`         | warning  | wind > 80 km/h            |
| `WIND_STRONG`       | advisory | 40 ≤ wind ≤ 80 km/h       |
| `WIND_CALM`         | info     | wind < 2 km/h             |
| `TEMP_EXTREME_COLD` | warning  | air temperature < −10 °C  |
| `TEMP_EXTREME_HEAT` | warning  | air temperature > 40 °C   |
| `WATER_COLD`        | advisory | water temperature < 5 °C  |
| `WATER_HOT`         | advisory | water temperature > 30 °C |
| `PRESSURE_LOW`      | advisory | pressure < 980 hPa        |
| `PRESSURE_HIGH`     | info     | pressure > 1030 hPa       |

**Change rules** compare the current reading with the readings in a window before it. A drop is the highest value in the window minus the current value. With no readings in the window, the rule is skipped.

| Code                  | Severity | Condition                                           |
| --------------------- | -------- | --------------------------------------------------- |
| `TEMP_RAPID_DROP`     | advisory | air temperature dropped > 10 °C within 1 h          |
| `PRESSURE_RAPID_DROP` | warning  | pressure dropped > 6 hPa within 3 h                 |
| `WIND_DIR_SHIFT`      | info     | direction differs > 90° from any reading within 1 h |

Wind direction uses the shortest angle between two bearings, `min(|a − b|, 360 − |a − b|)`, so turning from 350° to 10° is 20°, not 340°.

**Calculated rule**

| Code         | Severity | Condition           |
| ------------ | -------- | ------------------- |
| `WIND_CHILL` | advisory | wind chill < −10 °C |

Wind chill is only evaluated when the air temperature is ≤ 10 °C and the wind is > 4.8 km/h:

```text
WC = 13.12 + 0.6215·T − 11.37·V^0.16 + 0.3965·T·V^0.16
T = air temperature (°C), V = wind speed (km/h)
```

**Combined rules** need two conditions at the same time.

| Code                   | Severity | Condition                                                                           |
| ---------------------- | -------- | ----------------------------------------------------------------------------------- |
| `HURRICANE_CONDITIONS` | warning  | wind > 120 km/h and pressure < 970 hPa                                              |
| `STORM_WARNING`        | warning  | wind > 60 km/h and pressure dropped > 3.5 hPa within 3 h                            |
| `STORM_APPROACHING`    | advisory | pressure dropped > 3.5 hPa and wind rose > 20 km/h within 3 h, while wind ≤ 60 km/h |

A wind rise is the current wind speed minus the lowest wind speed in the previous 3 hours.

</details>

## Testing

```powershell
npm run lint
npm run typecheck
npm test
```

- **Unit tests** cover row parsing and validation, every alert rule with its boundary values, the angle math, wind chill and event grouping.
- **Fixture:** [`fixtures/all_alerts.csv`](fixtures/all_alerts.csv) is a small hand-made dataset that triggers every alert code at least once, including the edge cases: exactly 40 and 80 km/h, 350°→10° versus 30°→200°, a gap of more than 2 hours, and empty or invalid values. The expected result is in [`fixtures/all_alerts.expected.json`](fixtures/all_alerts.expected.json).
- **Integration test:** import and detection run against an in-memory MongoDB, so no database setup is needed.
- **CI:** GitHub Actions runs lint, typecheck, formatting, build and tests on every push and pull request.

## What I learned

- How to stream a large CSV, validate rows, and insert them into MongoDB in bounded batches.
- How to use Zod to validate and safely parse CSV rows.
- How to organize application logic using classes that work together.
- How to create MongoDB indexes and write queries to store and verify readings and alerts.

## Challenges

- Designing how the classes interact while processing readings and generating alerts.
- Writing MongoDB queries to inspect and verify stored readings and alerts.
- Handling messy CSV values correctly while validating them with Zod.

---

This project was built during my backend development internship at ASAL Technologies (2026).
