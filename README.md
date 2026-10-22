# Weather Alert System

A TypeScript CLI that imports weather readings into MongoDB, detects configured weather alerts, and lists saved alerts.

## Requirements and setup

- Node.js (use an active LTS release)
- MongoDB, local or hosted

Install dependencies and create a local environment file:

```powershell
npm ci
```

For local MongoDB, start the included container. Its named volume keeps database files between restarts:

```powershell
docker compose up -d
```

The example environment connects to this local database. For a hosted database, change `MONGODB_URI` in `.env`. The application uses the `weather_db` database.

Build the CLI:

```powershell
npm run build
node dist/cli.js --help
```

The `dev` script runs the TypeScript CLI directly:

```powershell
npm run dev -- --help
```

## Commands

Import a CSV file:

```powershell
npm run dev -- import path/to/weather.csv
```

Detect alerts for a date range (both dates are inclusive):

```powershell
npm run dev -- detect --from 2018-01-01 --to 2018-12-31
```

List alerts, optionally filtering by code, severity, or date:

```powershell
npm run dev -- alerts --code WIND_HIGH
npm run dev -- alerts --severity warning --from 2018-01-01 --to 2018-12-31
```

The current CLI implements `import`, `detect`, and `alerts`.

## Data assumptions

- Timestamps are treated as UTC.
- Temperatures are in °C, pressure is in hPa, and wind direction is in degrees.
- The importer treats source wind speed as m/s and converts it to km/h (`m/s × 3.6`). Alert thresholds use km/h.
- The importer streams the CSV, validates readings with Zod, and writes batches of 1,000.
- A unique index on `data.record_time` prevents duplicate readings and supports time-range queries.
- Alert thresholds are in `config/alerts.json`.

## Development checks

```powershell
npm run lint
npm run typecheck
npm run prettier:write
npm run test
```

GitHub Actions runs lint, typecheck, formatting, and tests for pushes and pull requests.
