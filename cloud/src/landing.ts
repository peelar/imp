// What someone who has not signed in sees at Imp's cloud: one screen, as tall as the window, that says what Imp is,
// signs in on the web with Google, and downloads the Mac app. A wide window is a spread: the words on the paper to
// the left, the workshop engraving down the whole right side. A narrow one stacks them, and the engraving takes
// whatever height the words leave. It keeps the shell's look (client/app.forma: white paper, black ink, one cobalt
// action, square corners) and is drawn from the build's own fonts and art, which the Worker serves to anyone
// (worker.ts).

/** The latest release's Mac app (docs/updates.md). */
const MAC_APP =
  "https://github.com/peelar/imp/releases/latest/download/Imp-macos.zip";

export const LANDING = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="description" content="Imp is an assistant of your own: it runs errands in your apps and builds new ones for you.">
<title>Imp: an assistant of your own</title>
<link rel="icon" href="/assets/icons/app/favicon-64.png">
<style>
  @font-face { font-family: "Instrument Serif"; src: url(/assets/fonts/InstrumentSerif-Regular.ttf); font-display: swap; }
  @font-face { font-family: "Instrument Sans"; src: url(/assets/fonts/InstrumentSans.ttf); font-display: swap; }
  @font-face { font-family: "Pinyon Script"; src: url(/assets/fonts/PinyonScript-Regular.ttf); font-display: swap; }
  @font-face { font-family: "IBM Plex Mono"; src: url(/assets/fonts/IBMPlexMono-Medium.ttf); font-weight: 500; font-display: swap; }
  :root {
    --ink: light-dark(#111111, #f2f2f0);
    --muted: light-dark(#6b6b6b, #9b9b97);
    --page: light-dark(#ffffff, #0d0d0d);
    --strong-line: light-dark(#c9c9c5, #3d3d3a);
    --accent: light-dark(#2341d6, #5b74f2);
    --danger: light-dark(#c4262e, #ff6b6b);
    --edge: clamp(20px, 4vw, 56px);
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; }
  body {
    display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); height: 100svh; overflow: hidden;
    background: var(--page); color: var(--ink);
    font: 400 0.9375rem/1.45 "Instrument Sans", ui-sans-serif, system-ui, sans-serif;
  }
  main { display: flex; flex-direction: column; min-height: 0; padding: var(--edge); }
  .mono { font: 500 0.75rem/1.2 "IBM Plex Mono", ui-monospace, monospace; letter-spacing: 0.12em; text-transform: uppercase; }
  header { display: flex; align-items: center; }
  .mark { display: flex; align-items: center; gap: 10px; }
  /* The imp's face in the ink's colour, so it reads on dark paper too. */
  .face { width: 32px; height: 32px; background: var(--ink); mask: url(/assets/icons/imp.svg) center / contain no-repeat; }
  .wordmark { font: 400 1.75rem/1 "Instrument Serif", Georgia, serif; }
  .initial { font-family: "Pinyon Script", "Snell Roundhand", serif; font-size: 1.18em; line-height: 0.8; margin-right: 0.04em; }
  .pitch { margin: auto 0; padding: 24px 0; display: flex; flex-direction: column; gap: clamp(16px, 3svh, 32px); }
  h1 { margin: 0; font: 400 clamp(2.5rem, 5.4vw, 5.25rem)/0.98 "Instrument Serif", Georgia, serif; letter-spacing: -0.01em; text-wrap: balance; }
  h1 .initial { font-size: 1.12em; }
  p { margin: 0; }
  .lede { max-width: 30rem; color: var(--muted); font-size: clamp(1.0625rem, 1.3vw, 1.25rem); line-height: 1.5; text-wrap: pretty; }
  .actions { display: flex; flex-wrap: wrap; gap: 12px; }
  .action {
    display: inline-flex; justify-content: space-between; align-items: center; gap: 32px; padding: 18px 22px;
    text-decoration: none; cursor: pointer; border-radius: 0; transition: background-color 120ms, border-color 120ms;
  }
  .primary { background: var(--accent); color: #ffffff; border: 1px solid var(--accent); }
  .primary:hover { background: color-mix(in srgb, var(--accent), #000000 12%); }
  .secondary { background: transparent; color: var(--ink); border: 1px solid var(--strong-line); }
  .secondary:hover { border-color: var(--ink); }
  .action:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .error { color: var(--danger); }
  figure { margin: 0; min-height: 0; border-left: 1px solid var(--ink); }
  figure img { display: block; width: 100%; height: 100%; object-fit: cover; }
  @media (prefers-reduced-motion: no-preference) {
    .pitch > * { animation: rise 420ms ease-out both; }
    .pitch > :nth-child(2) { animation-delay: 60ms; }
    .pitch > :nth-child(n + 3) { animation-delay: 120ms; }
    figure img { animation: appear 700ms ease-out both; }
    @keyframes rise { from { opacity: 0; transform: translateY(8px); } }
    @keyframes appear { from { opacity: 0; } }
  }
  /* A narrow window: one column, and the engraving takes the height the words leave. */
  @media (max-width: 860px) {
    body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; }
    main { display: contents; }
    header { padding: 16px var(--edge); }
    figure { grid-row: 2; border-left: 0; border-block: 1px solid var(--ink); }
    .rest { grid-row: 3; padding: 0 var(--edge) max(16px, env(safe-area-inset-bottom)); }
    .pitch { margin: 0; padding: 20px 0; gap: 16px; }
    .action { flex: 1 1 100%; padding: 16px 20px; }
  }
  @media (min-width: 861px) {
    .rest { display: contents; }
  }
</style>
<main>
  <header>
    <span class="mark">
      <span class="face"></span>
      <span class="wordmark"><span class="initial">I</span>mp</span>
    </span>
  </header>
  <div class="rest">
    <div class="pitch">
      <h1><span class="initial">A</span>n assistant of your own</h1>
      <p class="lede">Your imp runs errands in your apps and builds new ones for you. Ask in the chat, and it gets to work.</p>
      <p class="error" id="error" hidden></p>
      <div class="actions">
        <button class="action primary mono" id="google">Sign in with Google <span aria-hidden="true">→</span></button>
        <a class="action secondary mono" href="${MAC_APP}">Download for Mac <span aria-hidden="true">↓</span></a>
      </div>
    </div>
  </div>
</main>
<figure>
  <img src="/assets/art/workshop.jpg" alt="An engraving of a workshop: a person at a desk among machines, papers flying overhead">
</figure>
<script>
  const error = document.getElementById("error");
  const said = new URLSearchParams(location.search).get("error");
  if (said) { error.textContent = said.replaceAll("_", " "); error.hidden = false; }
  document.getElementById("google").addEventListener("click", async () => {
    const response = await fetch("/api/auth/sign-in/social", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider: "google", callbackURL: "/", errorCallbackURL: "/" }),
    });
    const { url } = await response.json();
    if (url) location.href = url;
  });
</script>
</html>`;
