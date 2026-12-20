# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.3.4] - 2026-12-20

### Changed
- background: deduplicate settings-change auto-run triggers

### Fixed
- popup: honor www-prefixed exclusions in the site toggle
- core: degrade tabGroups.update failures without losing new groups
- core: skip incognito tabs and private windows
- background: trigger auto-group on title updates for title-keyword rules

## [0.3.3] - 2026-12-20

### Fixed
- core: ignore memberless groups from other workspaces

## [0.3.2] - 2026-12-04

### Fixed
- core: let a manual Huddle join a lone internal page
- wake the background on settings save and recheck fresh tabs
- core: keep off-site fresh tabs out of groups, repair the preview
- background: register listeners before the event page's first await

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
