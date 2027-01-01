# Game landscapes

## Battle table

The [desktop](screenshots/battle-sr.png) and [phone](screenshots/battle-mobile-sr.png)
views show the same match. The desktop capture hides the optional battle log.
The cards, counts, controls and two arenas are live interface elements.

The built-in OpenAI image generator created two original textures from the
prompts below. Both are served locally as WebP. The [card back](../public/orbit-back.svg)
and [table trim](../public/orbit-trim.svg) are separate SVG drawings. The match
uses the selected ground and space landscapes from the sets described below.

<details>
<summary>Sandstone terrace · 1672 × 941</summary>

[terrace.webp](../public/terrace.webp)

> Use case: stylized-concept. Original 16:9 widescreen background painting for a premium digital collectible card game. Create ONLY THE ENVIRONMENT behind a future board, with no playmat, no game pieces, no frames, no user interface, no lettering. Directly overhead, looking down from high above at a sun-warmed ancient sandstone landing terrace in a desert jungle on a faraway planet, full bleed, floor filling the entire image edge to edge, no horizon. Large smooth imperfect worn ochre paving stones semi-buried by rich orange-gold drifting sand, chipped bevels, warm reddish rock at the edges, deep fine seams and scattered small engraved lines and subtle circular sun carvings. The middle 75% across the frame should be a very spacious continuous, quiet field of warm gently stippled sunlit amber sand and worn smooth stone. All interesting detail should be out at the outer edges, especially top edge, corners, bottom and far right. Gorgeous clusters of dark blue-green alien fern fronds, long tropical leaves and jade succulent showers hanging in from the extreme edges, small turquoise crystalline mineral chips among loose little rocks. Some small old bronze science fiction mechanical details sunk in the stone blocks at the far right among the plants, a little glowing turquoise light. Broad late afternoon sun from upper left hitting sand, dappled diagonal shadows from palm-like leaves out of frame, rim light on the edges of stone and plants, deeper muted brown-purple shadows along right edge. Have some strong bright golden patches at top and left for a beautiful warm contrast with the shadows. Lush, warm, adventurous, stylized painterly 3D fantasy environment art for a premium strategy game, broad deliberate brush strokes, hand-painted tactile stone and crisp graphic silhouettes, cinematic ambient occlusion. No figures, animals, text, letters, numbers, watermarks, cards, icons, dice, borders, logos, board, big circles or central objects.

</details>

<details>
<summary>Indigo playing surface · 1774 × 887</summary>

[orbit-mat.webp](../public/orbit-mat.webp)

> Use case: stylized-concept, game material texture. Very wide horizontal 2:1 image. Paint just the MATERIAL of a science-fiction game table, perpendicular orthographic close-up of a continuous flat plane, not an illustration of an object. A rich muted midnight indigo and dusty French navy blue hand-painted enamel surface with subtle satin sheen, brushed slightly irregular pigment and broad gestural diagonal streaks, a few extremely fine worn scratches. Very low-contrast, soft edge-to-edge lighting, a gentle cool periwinkle reflected highlight falling on the top left and centre-left of the blue; quiet, a little darker midnight blue at lower right. A faint pattern of elegant thin geometric inlaid muted blue-grey orbital arcs, astronomy navigation circles with fine short unnumbered markings and sparse tiny scattered stardust dots, engraved tone on tone and very faint. Arcs are sweeping, much larger than the image, running off the edges. Balanced stylized hand-painted technique, stylized painterly three-dimensional strategy game texture. Mid-value slate blue, not black. The surface continues uniformly past all four edges. No centrepiece or focal point. No symbols, no text, no letters or numbers. No props, objects, planets, logos, borders, margins, perspective, panels, divisions, cards or interface at all.

</details>

## Eclipse and Glacier outpost

The lobby and Glacier outpost use original landscapes made in Higgsfield.
Nano Banana 3 generated a [2K eclipse panorama](../public/eclipse.webp)
and the 1K [ground](../public/glacier.webp) and [space](../public/aurora.webp)
arenas. Muse Video 2.0 used the panorama as its only reference for the
[eight-second loop](../public/eclipse.webm). The locally encoded 1680 × 720
VP9 file is silent and about 294 KB. The browser displays the WebP when video
is unavailable, reduced motion is enabled or the browser reports Save-Data.

The video plays only while the lobby is visible. Switching to a match
unmounts it. The application serves these files locally and needs no
generation API key.

### Lobby art direction

A circular solar eclipse over a blue planet with a thin atmospheric rim,
three distant crescent ships and a dark star field on the left. The layout
keeps the eclipse between the heading and the two selected leaders.
The animation holds the camera steady while light moves along the corona.

### Arena art direction

The outpost sits on the left of a glacial valley under a violet aurora.
A ringed research station appears on the right in the orbital view. Both
landscapes keep important details near the horizontal midline so they remain
visible in wide, shallow arena rows.

## Canyon frontier and victory backdrop

The original three backgrounds were made with Nano Banana 3 in OpenArt, saved in
Personal Project / SW Unlimited and encoded locally as WebP. Each used a
single text prompt with prompt enhancement off. The victory backdrop uses a 2K, 21:9
image and each arena uses a 1K, 16:9 image. The application only needs the
files in `public`. It makes no requests to OpenArt.

### Victory backdrop

[horizon.webp](../public/horizon.webp)

Use case: stylized-concept. Ultra-wide 21:9 panoramic full bleed cinematic background illustration for a polished sci-fi card game's main menu, original world. A dramatic view across low orbit over an immense blue-black rocky planet seen from space, the planet curves diagonally from just off screen at bottom left up towards a very bright, thin electric ice-blue atmospheric rim across the middle-right of frame. A golden-white sun just rising over that rim at x=48%, y=48%, with rich amber light scattering through wisps of dust and cirrus and a thin natural horizontal lens flare, luminous golden city lights speckle the night side. Sweeping sheer scale. A sparse layer of sharp, jagged, varied dark asteroid rocks at different depths drifting across upper right reflecting orange light from the side, one small distant moon above the horizon at x=65%. High-fidelity painted realism of a film matte painting, intricate atmospheric details. Rich blue, cyan and deep midnight black space with distinct pinprick stars and fine billowing dust clouds. Keep leftmost third very dark indigo starfield and quiet negative space, with sparse faint stars, no big objects there, to allow overlay text later. Dark at bottom edge. Atmospheric, dramatic balanced contrast, rich colors. No text, borders, symbols, people, ships, game cards or interface elements. Landscape image as wide as possible.

### Ground arena

[ground.webp](../public/ground.webp)

Use case: stylized-concept. A panoramic cinematic science fiction environment illustration, landscape 16:9, full bleed edge-to-edge matte painting. Ground combat theater for an original sci-fi strategy card game, an atmospheric desolate canyon outpost on a remote planet, looking from a rocky ridge across a rough valley floor to a tiny futuristic checkpoint with antennae and a few glowing amber windows, slender distant industrial tower spires against the horizon. Jagged dark rocks frame the far left and right. Setting sun hidden behind layered silhouettes of mesas receding into a hazy, windswept dusk sky with two moons and thin layers of clouds. The horizon is exactly halfway up the image. A few specks of warm embers. Empty wide quiet composition in the middle. Dark moody low key, midnight navy blue shadows at bottom, rich muted coral and rust, copper-gold sunset at horizon, sky dark and dusty towards the top. Detailed textures with atmospheric depth, realistic and painterly, concept art. Seen straight-on from afar, no people, no weapons, no ships, no characters, no text, labels, logos, UI or borders.

### Space arena

[space.webp](../public/space.webp)

A full bleed 16:9 panoramic cinematic sci-fi environment matte painting for a tactical card game in an original space opera. From just above the icy rings of a deep blue gas giant, looking across a diagonal plain of bright fine ice and dust towards the vast planet in the upper right corner. Wisps of blue luminous nebula, hazy tiny pinprick stars, deep midnight navy. An icy turquoise sunrise glints through the planet's thin atmospheric limb at the right. A few jagged dark blue asteroids at left and right frame the image, with a few tiny lights of a distant orbital station on the left. Quiet dark negative space at center. Sense of immense scale, a clean sweeping silhouette, contrast in cool blues, indigo and cyan, a few specks of warm gold. Elegant painterly realism of a large-budget film matte painting, intricate atmospheric texture. No spacecraft, no characters, no text, labels, borders, logos or user interface elements.
