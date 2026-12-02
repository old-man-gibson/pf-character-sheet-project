# Noto fonts

The fonts the languages of the game are written in (`app/js/tongues.js`): one
file for each script that a device is unlikely to have a font for. They are the
Noto Sans families, from the Noto Project, under the SIL Open Font License 1.1
(see `OFL.txt`, which also lists each family's copyright line). Each file is
copied unmodified out of its `@fontsource` npm package, and is that family's
subset for its own script alone: no Latin, no punctuation.

They are here rather than on a font service so that the sheet fetches nothing
from anybody, and none of them is in any stylesheet. `app/js/ui/tongues-box.js`
loads a file the first time a line is shown in a language that wants it, so a
player who never opens *Speak and understand* downloads none of this, and one
who only ever speaks Dwarven downloads seven kilobytes of it. Together they
come to 1941 KB.

| File | Package | Version | Subset | Size |
|---|---|---|---|---|
| `anatolian-hieroglyphs.woff2` | `@fontsource/noto-sans-anatolian-hieroglyphs` | 5.3.0 | anatolian-hieroglyphs | 156 KB |
| `bengali.woff2` | `@fontsource/noto-sans-bengali` | 5.3.0 | bengali | 43 KB |
| `brahmi.woff2` | `@fontsource/noto-sans-brahmi` | 5.3.0 | brahmi | 26 KB |
| `braille.woff2` | `@fontsource/noto-sans-symbols-2` | 5.3.0 | braille | 5 KB |
| `carian.woff2` | `@fontsource/noto-sans-carian` | 5.3.0 | carian | 5 KB |
| `caucasian-albanian.woff2` | `@fontsource/noto-sans-caucasian-albanian` | 5.3.0 | caucasian-albanian | 12 KB |
| `coptic.woff2` | `@fontsource/noto-sans-coptic` | 5.3.0 | coptic | 19 KB |
| `cuneiform.woff2` | `@fontsource/noto-sans-cuneiform` | 5.3.0 | cuneiform | 456 KB |
| `deseret.woff2` | `@fontsource/noto-sans-deseret` | 5.3.0 | deseret | 8 KB |
| `devanagari.woff2` | `@fontsource/noto-sans-devanagari` | 5.3.0 | devanagari | 49 KB |
| `egyptian-hieroglyphs.woff2` | `@fontsource/noto-sans-egyptian-hieroglyphs` | 5.3.0 | egyptian-hieroglyphs | 389 KB |
| `elbasan.woff2` | `@fontsource/noto-sans-elbasan` | 5.3.0 | elbasan | 8 KB |
| `ethiopic.woff2` | `@fontsource/noto-sans-ethiopic` | 5.3.0 | ethiopic | 73 KB |
| `georgian.woff2` | `@fontsource/noto-sans-georgian` | 5.3.0 | georgian | 16 KB |
| `glagolitic.woff2` | `@fontsource/noto-sans-glagolitic` | 5.3.0 | glagolitic | 16 KB |
| `gothic.woff2` | `@fontsource/noto-sans-gothic` | 5.3.0 | gothic | 5 KB |
| `linear-a.woff2` | `@fontsource/noto-sans-linear-a` | 5.3.0 | linear-a | 45 KB |
| `linear-b.woff2` | `@fontsource/noto-sans-linear-b` | 5.3.0 | linear-b | 42 KB |
| `lycian.woff2` | `@fontsource/noto-sans-lycian` | 5.3.0 | lycian | 1 KB |
| `ogham.woff2` | `@fontsource/noto-sans-ogham` | 5.3.0 | ogham | 3 KB |
| `ol-chiki.woff2` | `@fontsource/noto-sans-ol-chiki` | 5.3.0 | ol-chiki | 4 KB |
| `old-hungarian.woff2` | `@fontsource/noto-sans-old-hungarian` | 5.3.0 | old-hungarian | 21 KB |
| `old-italic.woff2` | `@fontsource/noto-sans-old-italic` | 5.3.0 | old-italic | 5 KB |
| `old-permic.woff2` | `@fontsource/noto-sans-old-permic` | 5.3.0 | old-permic | 7 KB |
| `old-south-arabian.woff2` | `@fontsource/noto-sans-old-south-arabian` | 5.3.0 | old-south-arabian | 4 KB |
| `osmanya.woff2` | `@fontsource/noto-sans-osmanya` | 5.3.0 | osmanya | 7 KB |
| `runic.woff2` | `@fontsource/noto-sans-runic` | 5.3.0 | runic | 6 KB |
| `shavian.woff2` | `@fontsource/noto-sans-shavian` | 5.3.0 | shavian | 6 KB |
| `sinhala.woff2` | `@fontsource/noto-sans-sinhala` | 5.3.0 | sinhala | 34 KB |
| `symbols.woff2` | `@fontsource/noto-sans-symbols` | 5.3.0 | symbols | 56 KB |
| `symbols-2.woff2` | `@fontsource/noto-sans-symbols-2` | 5.3.0 | symbols | 373 KB |
| `tifinagh.woff2` | `@fontsource/noto-sans-tifinagh` | 5.3.0 | tifinagh | 17 KB |
| `vithkuqi.woff2` | `@fontsource/noto-sans-vithkuqi` | 5.3.0 | vithkuqi | 7 KB |

Scripts with no file here are ones every device already draws: katakana,
Hangul, and the plain symbols Goblin, Aboleth and Vegepygmy are written in.

To update one: `npm pack @fontsource/<package>@<version>`, copy
`files/<package>-<subset>-400-normal.woff2` over the file here, and change its
row above. To add one, also name it in `FONTS` in `app/js/ui/tongues-box.js`;
`tests/tongues.test.mjs` fails if a script has no entry or an entry has no file.
