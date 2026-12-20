# Third-Party Notices & Attribution

This repository distributes the Vedic Jyotish web app, which includes the
`jyotish-wasm` binary built from the companion Rust repository
[Dhruvil-8/vedic-jyotish](https://github.com/Dhruvil-8/vedic-jyotish)
(AGPL-3.0-or-later). That shared Rust interpretation layer
(`jyotish-interpret`) is also used by the REST/MCP API, desktop and Android
FFI builds, so the attributions below apply to all platforms that consume it.

## 1. PyJHora — Classical interpretation reference texts

- **Source**: [naturalstupid/PyJHora](https://github.com/naturalstupid/PyJHora),
  specifically the English language resources
  `src/jhora/lang/prediction_msgs_en.json`,
  `src/jhora/lang/yoga_msgs_en.json`,
  `src/jhora/lang/raja_yoga_msgs_en.json` and
  `src/jhora/lang/dosha_msgs_en.json`.
- **Attribution**: "Jagannatha Hora" logic and resources by Sundar Sundaresan,
  © Open Astro Technologies, USA. PyJHora credits P. V. R. Narasimha Rao's book
  *Vedic Astrology: An Integrated Approach* and the Jagannatha Hora software.
- **License**: GNU Affero General Public License v3.0 (AGPL-3.0), the license of
  the PyJHora repository. The extracted excerpts are redistributed under
  AGPL-3.0 within the AGPL-3.0-or-later Rust engine and its compiled WebAssembly
  binary.
- **What was adopted**: The curated dataset
  `crates/jyotish-interpret/data/classical_interpretations.json` in the Rust
  repository contains:
  - `planets_in_houses` — classical planet-in-house reference passages (9 grahas
    × 12 houses);
  - `house_lords` — `lord_of_a_house_joining_lord_of_another_house` placement
    references (12 houses × 12 lord houses);
  - `janma_rasi` — `janma_raasi_1` Moon-sign general tendencies
    ("Mental Tendencies", "Physical Tendencies", "General Tendencies");
  - `yogas` — yoga formation rule and result text from `yoga_msgs_en.json`
    (284 classical entries) and `raja_yoga_msgs_en.json` (3 Raja Yoga entries);
  - `doshas` — dosha reference and house-specific text from
    `dosha_msgs_en.json`;
  - `_meta.caution` — PyJHora's `general_prediction_caution`.
- **Modifications**: Selection of the required tables, normalization of HTML
  tags and known typos, and indexing by house/planet name. The Rust engine
  combines these general references with the chart's actual planet, sign,
  house, dignity, strength, house-lord, varga, dasha and yoga/dosha context;
  they are presented as educational tendencies, not verdicts.
- **Full license text**: See the AGPL-3.0 text in the
  [companion repository LICENSE](https://github.com/Dhruvil-8/vedic-jyotish/blob/main/LICENSE)
  and the upstream PyJHora `LICENSE`.

## 2. VedAstro — Sign metadata

- **Source**: [VedAstro/VedAstro](https://github.com/VedAstro/VedAstro),
  `Library/Data/Enum/SignProperties.cs`.
- **Attribution**: Copyright (c) 2014–2022 VedAstro @ VedAstro.org.
- **License**: MIT License (full notice below).
- **What was adopted**: Sign metadata fields adapted into `sign_properties` in
  `classical_interpretations.json`: `abbreviation`, `quality`, `element`,
  `direction`, `guna`, `symbol`, `lord`, `mode_of_rising`, `body_part`,
  `positive_trait`, `purushartha`, `growth_area`, `constitution`,
  `fruitfulness`. They are used to characterize signs in planet, house-lord
  and Moon-sign interpretations across API, web, desktop and Android.
- **Modifications**: Extraction of the metadata fields into JSON; wording is
  presented alongside dynamically composed chart-specific interpretation.

```
The MIT License

Copyright (c) 2014–2022 VedAstro @ VedAstro.org

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## 3. Swiss Ephemeris

- **Source**: Astrodienst Swiss Ephemeris C library and ephemeris data, bundled
  as `public/swisseph.wasm`, `app/lib/ephemeris/swisseph.js` and redistributed
  data files through the Rust engine build.
- **Attribution**: © Astrodienst, Alois Treindl et al.
- **License**: Dual-licensed AGPL-3.0-or-later (open source) or commercial
  from Astrodienst. This project uses the AGPL-3.0 terms. See
  <https://www.astro.com/swisseph/>.

## 4. Rust Engine Repository

The shared calculation and interpretation engine is licensed under
AGPL-3.0-or-later. Its authoritative notice, including the full adapted
third-party license texts, is maintained at
[Dhruvil-8/vedic-jyotish/NOTICE](https://github.com/Dhruvil-8/vedic-jyotish/blob/main/NOTICE).
