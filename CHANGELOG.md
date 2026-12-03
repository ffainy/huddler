# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.3.0] - 2026-12-03

### Added
- grouping: add built-in browser pages rule
- grouping: add domain groups and custom rules
- settings: improve copy and add window scope
- core: optionally dissolve single-tab groups
- core: auto-group new tabs into same-site groups
- ui: align popup and settings with Glimpser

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
