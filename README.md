# RTT Departures Card

A compact Home Assistant departure board for the [RealTimeTrains integration](https://github.com/chrisgamblen/ha_realtime_trains_api), that follows your Home Assistant theme.

## Features

- Scheduled departure, expected departure, arrival and status columns.
- Small inline delay figures beside predicted times.
- Works with any theme through standard Home Assistant theme variables, with optional per-card colour overrides.
- Summary line with a live countdown to the next train, its platform and the average journey time.
- Header colour reflects the worst status among the displayed services: accent for on time, warning for delays, danger for cancellations, neutral for unavailable or unknown data.
- Cancelled departures are struck through; predicted times are replaced by dashes.
- Optional platform, arrival and journey-time displays.
- Visual editor.
- Local delay and cancellation previews that do not modify Home Assistant state.
- One JavaScript file, no build step or runtime dependencies; no direct requests to RTT.

## Requirements

Install and configure the RealTimeTrains integration first. This card reads a sensor's `next_trains` attribute, not RTT directly. It is designed around that integration's data format; it is not a general-purpose card for every rail integration.

A modern browser with CSS container-query support is required.

## Install with HACS

1. In HACS, open **Custom repositories** from its menu.
2. Add `https://github.com/chrisgamblen/rtt-departures-card` with type **Dashboard**.
3. Download RTT Departures Card and reload the frontend.
4. If a resource was not added automatically, add `/hacsfiles/rtt-departures-card/rtt-departures-card.js` as a **JavaScript module** under dashboard resources.

This repository can be added as a custom repository; it has not been submitted to the default HACS catalogue.

If migrating from a manual installation, remove the old resource registration so that only one copy of this custom element is loaded. Your dashboard YAML can stay the same.

## Manual installation

1. Download `rtt-departures-card.js` from a [release](https://github.com/chrisgamblen/rtt-departures-card/releases).
2. Copy it to `/config/www/rtt-departures-card/rtt-departures-card.js`.
3. Register `/local/rtt-departures-card/rtt-departures-card.js?v=1.0.0` as a **JavaScript module** in dashboard resources.
4. Reload the frontend. Update the version query when replacing the file.

## Configuration

The card has a visual editor. In YAML:

```yaml
type: custom:rtt-departures-card
entity: sensor.your_rtt_departures
title: Audley End → Liverpool Street
rows: 3
show_details: true
show_platform: false
```

| Option | Default | Meaning |
| --- | --- | --- |
| `entity` | Required | RealTimeTrains `sensor` with a `next_trains` attribute. |
| `title` | Route codes, such as `AUD → LST` | Header text. |
| `icon` | `mdi:train` | Header icon. |
| `rows` | `3` | Maximum services to display, an integer from 1 to 10. The integration determines how many are available. |
| `show_summary` | `true` | Show the line under the title: next train countdown, platform and average journey time. |
| `show_countdown` | `true` | Include "Next train in N min" in the summary line. |
| `show_details` | `true` | Show the arrival column. |
| `show_platform` | `true` | Show the departure platform beneath the scheduled time, independently of `show_details`. |
| `show_duration` | `false` | Show journey time and number of stops under each arrival time. |
| `header` | `tint` | `tint` washes the header in the status colour, `solid` fills it, `plain` leaves it uncoloured with a coloured icon. |
| `tap_action` | None | A standard Home Assistant action, for example `{action: more-info}` or `{action: navigate, navigation_path: /trains}`. |
| `colors` | None | Per-card colour overrides; see below. |
| `demo` | Unset | `delays` or `cancellations` to use clearly labelled local test fixtures. |

### Themes and colours

The card uses only standard Home Assistant theme variables, so it follows whatever theme the dashboard uses:

| Card element | Theme variable |
| --- | --- |
| Header when all on time, focus | `--primary-color` |
| On time / early | `--success-color` |
| Delayed, delay figures | `--warning-color` |
| Cancelled | `--error-color` |
| Text, secondary text | `--primary-text-color`, `--secondary-text-color` |
| Row dividers | `--divider-color` |
| Card background, border, radius, shadow | `ha-card`'s own theme variables |
| Text on a `solid` header | `--text-primary-color` |

Override any of them on one card with `colors`. Each value can be a Home Assistant colour name (`cyan`, `amber`, `purple` and so on, which use your theme's version of that colour), a CSS variable (`--my-colour`) or any CSS colour (`#22d3ee`):

```yaml
type: custom:rtt-departures-card
entity: sensor.your_rtt_departures
header: plain
colors:
  accent: purple
  on_time: cyan
  delayed: amber
```

Keys: `accent`, `on_time`, `delayed`, `cancelled`, `unknown`, `text`, `secondary_text`, `divider`, `header_text`.

### What the times mean

**Departs** is scheduled departure. **Expected** is predicted departure. **Arrival** is the integration's `estimate_arrival` value. A positive offset such as `(+14)` describes how late that displayed prediction is; do not add it to the displayed time again. The card does not itself calculate arrival predictions or identify whether a supplied time originated from a timetable fallback.

### Preview delays and cancellations

```yaml
type: custom:rtt-departures-card
entity: sensor.your_rtt_departures
title: Test · Delays
demo: delays
show_platform: false
```

Use `demo: cancellations` for a cancellation preview. Both modes show **TEST DATA**, use fixed synthetic times and ignore `tap_action`. They do not call services or RTT.

## Data contract and limitations

Each `next_trains` item can contain:

- `scheduled`, `estimated`, `estimate_arrival`: `DD-MM-YYYY HH:MM` strings.
- `delay`, `arrival_delay`: numeric minute offsets.
- `status`: for example `OK`, `On time`, `Early`, `Delayed` or `Cancelled`.
- `is_origin_cancelled`: boolean cancellation flag.
- `platform`: platform label or number.

Times are displayed as the supplied London wall-clock time without browser timezone conversion. The countdown is worked out in the browser from the expected departure time and London's current time, and refreshes every 30 seconds; there is no freshness badge for the sensor's data. Explicit unknown/unavailable sensor states suppress retained departure data. Arrival is hidden in containers narrower than 300px; very narrow cards may still need a wider dashboard column.

## Development

Edit the root JavaScript file directly. Run the dependency-free checks with Node.js 22 or later:

```sh
node --test test/card.test.cjs
```

The checks use a small DOM stub to exercise rendering and data handling; they do not replace browser visual checks. Changes to styling should also be checked in a light and a dark theme.

## Licence

MIT. This is an independent community card, not an official RTT product.
