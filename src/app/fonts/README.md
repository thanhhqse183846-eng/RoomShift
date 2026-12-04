# Local font assets

These preserve the existing Be Vietnam Pro and JetBrains Mono families. They are served locally through next/font/local so production builds do not depend on parsing a Google Fonts CSS response. CI previously failed in the Google font loader when the downloaded font URL did not match its extension regexp.

Source: https://github.com/google/fonts/tree/main/ofl/bevietnampro and https://github.com/google/fonts/tree/main/ofl/jetbrainsmono, downloaded 2026-12-04. Original SIL Open Font License files accompany both families.

Be Vietnam Pro static normal weights: Regular 400, Medium 500, SemiBold 600, Bold 700, ExtraBold 800. JetBrains Mono normal is the upstream variable weight font. Assets include Vietnamese glyphs. Preloading is disabled so the browser requests the weights actually used by the current page.
