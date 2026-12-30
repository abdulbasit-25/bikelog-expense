# BikeLog loader

The loader is isolated in this folder. `index.html` supplies the empty `#loader`
element and includes the stylesheet and scripts; `loader.js` selects and displays
one design, waits for the React app and minimum display time, then fades it out.

## Edit a design

1. Open `designs.js` and edit the HTML string for the named design. The four
   current names are `redline`, `motorcycle`, `gearShift`, and `corner`.
2. Use `ld-` on every CSS class and animation name to avoid collisions with the
   application.
3. Add or edit that design's styles in the matching design section of
   `loader.css`.
4. Keep IDs and artwork markup scoped to the loader; do not put application
   content in the templates.

## Add or remove a design

To add a design, add a named HTML string to `designs.js`, add its matching style
section to `loader.css`, and add its name to `ENABLED_DESIGNS` near the top of
`loader.js`. To remove or temporarily disable one, remove its name from
`ENABLED_DESIGNS`; its template and CSS can remain for later use.

Selection is random among enabled designs and avoids the last design saved in
local storage when there is more than one enabled option.

## Change display timing

Change `MINIMUM_SCREEN_TIME_MS` at the top of `loader.js` to adjust the minimum
time before the loader can fade. The fade starts only after the app has rendered
inside `#root` and that minimum has elapsed. The CSS `ld-gone` animation hides a
loader that has not been dismissed by JavaScript after 8 seconds; keep that
safety net in `loader.css`.

## Loader sound

Replace `loader.mp3` with another MP3 at the same path to change the opening
sound. Keep it short; playback starts once when the loader script runs and is
never replayed if the app takes longer to load. Set `SOUND_ENABLED` near the top
of `loader.js` to `false` to disable it, or adjust `SOUND_VOLUME` to a value
from `0` to `1`. Browsers that block autoplay continue silently. Audio loading
and playback never delay the app; the sound fades with the loader when possible.
The service worker caches a full audio response opportunistically, so a missing
or slow sound cannot prevent the app shell from being cached for offline use.

The loader respects `prefers-reduced-motion`. Keep the reduced-motion rule and
the reduced-motion handling for SVG `animateMotion` if you edit the scripts.
