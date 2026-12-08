# World Explorer passport landing

The landing reads the Game Room selection at entry. The shared avatar manifest specifies the rider asset directory. Each of the 126 current and legacy avatar IDs has a matching seated WebP. The browser fetches one rider, applies saved appearance settings, and uses the Game Room figure if its seated artwork fails to load. The gameplay rig continues to supply the moving player inside levels.

## Atlas and travel

The globe uses the project's bundled Natural Earth polygons. The surface shows blended, illustrative biome regions, coastal shallows and separate cloud cover. Rebuild the textures with `node tools/build-explorer-globe.cjs`. The 13 three-dimensional landmark groups are merged by site and share a material. The original Natural Earth data is public domain. [Natural Earth terms](https://www.naturalearthdata.com/about/terms-of-use/)

Pins use the playable destination catalog. A pin selects the quick-start destination. A continent card centers its region, and **Start your journey** opens its country picker. On entry the quick-start destination is the latest dated stamp, or Japan for a new passport. An explicitly chosen country takes precedence until a different continent is chosen. Routes connect dated completions in order. Antarctica is counted separately as one expedition.

Reduced motion stops automatic rotation, cloud drift, pulsing, and flight animation. The globe redraws on changes in reduced-motion mode and suspends rendering when offscreen. When WebGL is unavailable, the static globe and existing country picker remain available.

## Illustration sources

The built-in ImageGen tool produced the seven continent illustrations, painted sky, passport, corner props and seated riders. The project's 21 original Game Room sheets supplied the rider references. The outputs were split along transparency into individual figures and encoded as WebP. The male sheets use a wider seated stance with staggered feet.

The public assets are in `public/world-explorer/landing/`. The exact generation prompts are recorded in the [illustration prompt set](./passport-illustration-prompts.md).
