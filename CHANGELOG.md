# Changelog

## v1.0.0

Theme-agnostic release. Existing YAML keeps working; the look changes.

- Colours come only from standard Home Assistant theme variables; Fluvy-specific variables are no longer read. Card background, border, radius and shadow are left to the theme.
- Header is tinted with the status colour by default; new `header` option (`tint`, `solid`, `plain`).
- New `colors` option for per-card overrides, accepting theme colour names, CSS variables or CSS colours.
- New summary line (`show_summary`, `show_countdown`): next-train countdown, platform and average journey time.
- New `show_duration` option for journey time and stops per service.
- New `icon` and standard `tap_action` options. The more-info button is removed; use `tap_action: {action: more-info}` to keep that behaviour.
- Title defaults to the sensor's route codes instead of Audley End → Liverpool Street.
- Delay figures are shown as small chips in the warning colour.
- Visual editor.

## v0.5.0

First public release of the card developed on a live Home Assistant dashboard.

- Compact departure board with optional arrival and platform details.
- Expected times and inline delay figures, plus cancellation handling.
- Header severity colours with matching Fluvy foreground/background tokens.
- Status typography aligned with expected and arrival times.
- Local delay and cancellation demonstrations.
- Public installation guide, HACS metadata and dependency-free rendering checks.
