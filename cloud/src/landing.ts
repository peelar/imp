// What someone who has not signed in sees at Imp's cloud: one screen that says what Imp is, signs in on the web with
// Google, and downloads the Mac app. It is drawn in the shell's look (client/app.forma: white paper, black ink, one
// cobalt action, square corners, the workshop engraving) from the build's own fonts and art, which the Worker serves
// to anyone (worker.ts).

/** The latest release's Mac app (docs/updates.md). */
const MAC_APP =
  "https://github.com/peelar/imp/releases/latest/download/Imp-macos.zip";

export const LANDING = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Imp</title>
<link rel="icon" href="/assets/icons/app/icon-512.png">
<style>
  @font-face { font-family: "Instrument Serif"; src: url(/assets/fonts/InstrumentSerif-Regular.ttf); font-display: swap; }
  @font-face { font-family: "Instrument Sans"; src: url(/assets/fonts/InstrumentSans.ttf); font-display: swap; }
  @font-face { font-family: "Pinyon Script"; src: url(/assets/fonts/PinyonScript-Regular.ttf); font-display: swap; }
  @font-face { font-family: "IBM Plex Mono"; src: url(/assets/fonts/IBMPlexMono-Medium.ttf); font-weight: 500; font-display: swap; }
  :root {
    --ink: light-dark(#111111, #f2f2f0);
    --muted: light-dark(#6b6b6b, #9b9b97);
    --page: light-dark(#ffffff, #0d0d0d);
    --line: light-dark(#e4e4e1, #262625);
    --strong-line: light-dark(#c9c9c5, #3d3d3a);
    --accent: light-dark(#2341d6, #5b74f2);
    --danger: light-dark(#c4262e, #ff6b6b);
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; }
  body {
    display: grid; place-items: center; height: 100svh; padding: 24px; overflow: hidden;
    background: var(--page); color: var(--ink);
    font: 400 0.9375rem/1.45 "Instrument Sans", ui-sans-serif, system-ui, sans-serif;
  }
  main { width: 100%; max-width: 28rem; display: flex; flex-direction: column; gap: 24px; }
  .mark { display: flex; align-items: center; gap: 12px; padding-bottom: 16px; border-bottom: 1px solid var(--ink); }
  .mark img { width: 44px; height: 44px; }
  .wordmark { font: 400 2.25rem/1.05 "Instrument Serif", Georgia, serif; }
  .initial { font-family: "Pinyon Script", "Snell Roundhand", serif; font-size: 1.18em; line-height: 0.8; margin-right: 0.04em; }
  .art { display: block; width: 100%; height: min(13rem, 28svh); object-fit: cover; border: 1px solid var(--line); }
  h1 { margin: 0; font: 400 1.75rem/1.15 "Instrument Serif", Georgia, serif; }
  p { margin: 0; }
  .lede { color: var(--muted); font-size: 1.0625rem; line-height: 1.5; margin-top: 8px; }
  .actions { display: flex; flex-direction: column; gap: 12px; }
  .action {
    display: flex; justify-content: space-between; align-items: center; width: 100%; padding: 20px 24px;
    font: 500 0.8125rem/1.2 "IBM Plex Mono", ui-monospace, monospace; letter-spacing: 0.12em; text-transform: uppercase;
    text-decoration: none; cursor: pointer; border-radius: 0;
  }
  .primary { background: var(--accent); color: #ffffff; border: 1px solid var(--accent); }
  .secondary { background: transparent; color: var(--ink); border: 1px solid var(--strong-line); }
  .action:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .error { color: var(--danger); }
</style>
<main>
  <div class="mark">
    <img src="/assets/icons/app/icon-512.png" alt="">
    <span class="wordmark"><span class="initial">I</span>mp</span>
  </div>
  <img class="art" src="/assets/art/workshop.jpg" alt="An engraving of a workshop: a person at a desk among machines">
  <div>
    <h1>An assistant of your own</h1>
    <p class="lede">Your imp runs errands in your apps and builds new ones for you. Ask for something in the chat, and it does it.</p>
  </div>
  <p class="error" id="error" hidden></p>
  <div class="actions">
    <button class="action primary" id="google">Sign in with Google <span aria-hidden="true">→</span></button>
    <a class="action secondary" href="${MAC_APP}">Download for Mac <span aria-hidden="true">↓</span></a>
  </div>
</main>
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
