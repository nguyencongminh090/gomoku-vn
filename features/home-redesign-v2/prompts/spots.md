<task>Create four small matching spot illustrations for the light-themed homepage of a Gomoku (five-in-a-row) website. They introduce four sections: Learn, Tournaments, Rankings, Clubs.</task>
<output_folder>features/home-redesign-v2/assets/</output_folder>
<rules>Use your built-in image generation tool. Write ONLY the four files named in deliverables, inside the output folder (create the folder if needed, create nothing elsewhere). Do not touch any other file and do not run git. No text, no letters, no numbers, no logos, no faces, no watermark. Encode with sharp from the repo node_modules (require it from the repo root) if needed. Finish by printing each file with its dimensions and byte size.</rules>
<style>One consistent hand-drawn style for all four: confident dark ink line (#2b2926), slightly uneven like a brush pen, with ONE flat soft olive-green wash (#4d7c1f at about 25 percent strength) as the only colour, plus solid black stones and white stones outlined in ink. Generous empty space. The background is a perfectly flat, untextured #FAFAF8 over the whole image, edge to edge, so it blends into a page of that colour. Subject centred, filling about 70 percent of the width. Calm and friendly, not childish, not 3D, no gradients, no drop shadows.</style>
<subjects>
1. learn.webp: a small square piece of a Go-style board (5 by 5 lines) seen from above with a few black and white stones, one empty intersection circled by a loose green ink ring, a pencil lying diagonally beside it.
2. tournaments.webp: a simple elimination bracket drawn as ink lines (eight entries narrowing to one), each entry a small black or white stone, ending at a small plain trophy cup filled with the green wash.
3. rankings.webp: a three-step podium (middle step highest) drawn in ink with the green wash on the middle step, a black stone on the top step and white stones on the two lower steps.
4. clubs.webp: a round wooden table seen from above with four stone bowls around a small board in the middle and two tea cups, suggesting friends gathered; no people.
</subjects>
<deliverables>Each file 960x640, WebP quality about 80, at most 45 KB: learn.webp, tournaments.webp, rankings.webp, clubs.webp.</deliverables>

<!-- 2026-12-11 round 2: owner asked for a new Clubs spot (the round table read like a plate/clock).
     Prompt: /features/home-redesign-v2 clubs redraw, two variants via `codex exec` (built-in image_gen):
     A = pennant beside a 5x5 board with tea cups (too close to the Learn spot); B = three 4x4 boards in an arc
     inside one green loop, pennant above the middle board. B chosen → assets/clubs.webp = clubs-b.webp cropped (105,52,750×500 → 960×640, so the subject matches the set) and re-encoded WebP palette 32 colours, 19.7 KB.
     Old picture kept as assets/clubs-v1.webp. -->
