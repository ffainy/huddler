# Third-party notices

Huddler ships no runtime dependencies: the extension is plain JavaScript and CSS, and every
icon is inline SVG generated from the local icon set in `src/ui/icons.js`.

Some icon geometry is derived from [Lucide](https://lucide.dev), used under the ISC license
below. The gear, layers, eye, check, plus, close, spark, shield and code glyphs are scaled or
recomposed versions of Lucide's `settings`, `layers`, `eye`, `check`, `plus`, `x`,
`sparkles`, `shield` and `code`. The Huddler logo (a stack of offset rounded cards with an
accent dot) is original to this project.

## Lucide

ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

## Build and release tooling

`archiver`, `crx` and `vitest` are development dependencies used by `scripts/`. They are not
included in the packaged extension. Their licenses are listed in their respective packages
under `node_modules/`.
