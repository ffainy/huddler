# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.2] - 2026-12-05

### Fixed
- background: register listeners synchronously so Firefox/Zen event pages handle the tab event that woke them, then wait for the initial settings load before acting
- popup: include the plan list in the preview payload, fix the hidden preview button, and explain when only auto mode could join a lone tab
- core: in auto mode, take a just-opened off-site tab back out of the group the browser dropped it into
- background: recheck a fresh tab once after the browser attaches it to its opener's group
- settings: save through the background message so an MV3 event page wakes and schedules an auto run
- core: let a manual Huddle join a lone internal page to the existing browser-pages group

## [0.3.1] - 2026-12-03

### Fixed
- i18n: use Chrome-valid message keys

## [0.3.0] - 2026-12-03

### Added
- core: auto-group new tabs into same-site groups
- core: choose focused-window or all-window auto-grouping (default focused window)
- settings: optional auto-dissolve of single-tab groups (off by default)
- rules: merge chosen domains into one named group, with exact-host and *.suffix matching
- rules: custom cross-site rules matching hostnames, URL substrings and title keywords, with priority and JSON import/export
- rules: built-in, disable-only browser-pages rule that collects about:/chrome:// tool pages into one group
- settings: domain-group editor with reorder, enable/disable, optional color and duplicate warnings
- settings: custom-rule editor with reorder, enable/disable, optional color and per-rule priority
- ui: align popup and settings with Glimpser

### Changed
- core: skip hidden and split-view tabs
- core: only join existing groups whose members all belong to the same site; mixed/manual groups are never pulled into
- settings: clearer hints for every option, including the four auto triggers
- settings: Zen note explains it is a Firefox-based browser and links the official site
- settings: Chinese General is now “通用”, matching Glimpser
- settings: a pinned/Zen Essentials warning and General/Grouping notes

### Fixed
- core: keep manual and special tabs out of auto-grouping

## [0.1.0] - 2026-12-03

### Added
- popup: huddle the current window into native tab groups, with a preview of the plan
- core: domain grouping engine split into planner, applier and reconcile stages
- settings: draft/save flow, normalization options, host and URL-prefix exclusion rules
- ui: Glimpser-derived theme tokens, popup and options page, English and Simplified Chinese
- build: zero-bundling ESM build, per-browser manifest merge, icon rendering script
- tests: 37 unit tests covering planner, applier, reconcile and the tab invariants

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.2] - 2026-12-05

### Fixed
- background: register listeners synchronously so Firefox/Zen event pages handle the tab event that woke them, then wait for the initial settings load before acting
- popup: include the plan list in the preview payload, fix the hidden preview button, and explain when only auto mode could join a lone tab
- core: in auto mode, take a just-opened off-site tab back out of the group the browser dropped it into
- background: recheck a fresh tab once after the browser attaches it to its opener's group
- settings: save through the background message so an MV3 event page wakes and schedules an auto run
- core: let a manual Huddle join a lone internal page to the existing browser-pages group

## [0.3.1] - 2026-12-03

### Fixed
- i18n: use Chrome-valid message keys

## [0.3.0] - 2026-12-03

### Added
- core: auto-group new tabs into same-site groups
- core: choose focused-window or all-window auto-grouping (default focused window)
- settings: optional auto-dissolve of single-tab groups (off by default)
- rules: merge chosen domains into one named group, with exact-host and *.suffix matching
- rules: custom cross-site rules matching hostnames, URL substrings and title keywords, with priority and JSON import/export
- rules: built-in, disable-only browser-pages rule that collects about:/chrome:// tool pages into one group
- settings: domain-group editor with reorder, enable/disable, optional color and duplicate warnings
- settings: custom-rule editor with reorder, enable/disable, optional color and per-rule priority
- ui: align popup and settings with Glimpser

### Changed
- core: skip hidden and split-view tabs
- core: only join existing groups whose members all belong to the same site; mixed/manual groups are never pulled into
- settings: clearer hints for every option, including the four auto triggers
- settings: Zen note explains it is a Firefox-based browser and links the official site
- settings: Chinese General is now “通用”, matching Glimpser
- settings: a pinned/Zen Essentials warning and General/Grouping notes

### Fixed
- core: keep manual and special tabs out of auto-grouping

## [0.1.0] - 2026-12-03

### Added
- popup: huddle the current window into native tab groups, with a preview of the plan
- core: domain grouping engine split into planner, applier and reconcile stages
- settings: draft/save flow, normalization options, host and URL-prefix exclusion rules
- ui: Glimpser-derived theme tokens, popup and options page, English and Simplified Chinese
- build: zero-bundling ESM build, per-browser manifest merge, icon rendering script
- tests: 37 unit tests covering planner, applier, reconcile and the tab invariants
