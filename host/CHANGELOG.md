# @imp/host

## 0.35.0

### Minor Changes

- b4435c6: Meetings recorded in the Mac app are transcribed with an open speech model that runs on your Mac, picked for your Mac's language and downloaded for you once the app is set up. Settings → Your Mac → Transcription shows the download and lets you pick another model, or Apple's built-in recognizer.

### Patch Changes

- 09e3a38: Meetings on the Mac are transcribed even when macOS can't download its newest speech model for your language: Imp falls back to the Mac's other on-device recognizers instead of stopping with an error.

## 0.34.0

### Minor Changes

- a1d4f9b: Settings has a new Providers tab for the ChatGPT account (or API key). General drops the version, Notifications is now a switch you can turn off, and Log out is easier to find.

## 0.33.0

### Minor Changes

- 2174c1f: Drafts of your data, behind a flag in Settings: when the imp changes many rows of an app at once, the changes wait above the app's screen, each row before and after with the imp's reason. Save, revert a row, or discard the draft; a row you changed meanwhile waits for you to look at it again.

## 0.32.0

### Minor Changes

- a3c2181: Upgraded the Mac app with a Menu Bar tray and Dock menu, global Quick Ask (`⌥Space`), native notifications with call-offer actions, inline cloud computer viewing, pop-out windows, interactive screen-region capture, native right-click menus with spellcheck, persistent window bounds, fullscreen traffic-light polish, drag-and-drop shared folders, Open at login, `imp://` deep links, and macOS 26 `SpeechAnalyzer` dictation.

## 0.31.4

### Patch Changes

- cd372cb: When you ask your imp for a new app, it now starts from one of eight finished ones (runs, reading, budget, habits, people, journal, planner, collection) and shapes it into what you asked for, following a design guide: the answer first, one main button, forms in a side panel, charts for what changes over time. Apps can also use a wider page for dashboards.
- 6a3a7df: Apps your imp builds can look much better: the kit gains headers, stats, cards, tables, timelines, sheets, menus and charts (bars, lines, sparklines and a calendar heatmap), screens can use date-fns and d3 for dates and numbers, and an app may lay itself out with its own stylesheet in Imp's colours and type. Your imp now also takes pictures of each preview, on a desktop and a phone, and checks how it looks before it shows you.

## 0.31.3

### Patch Changes

- 74ff6ca: In Imp's cloud your imp now builds and changes apps for you on its computer: you try each version in the app's tab, then Save, Discard or Undo it, as on your own host. Apps there can't read other services yet.

## 0.31.2

### Patch Changes

- 32369c8: In Imp's cloud, Settings now has Secrets: add your API keys and logins there, or when your imp asks for one in the chat. They're encrypted in your own Imp and never shown again.

## 0.31.1

### Patch Changes

- 556f608: In Imp's cloud, Settings now shows the account you signed in to Imp with, with Log out, apart from the ChatGPT account your imp thinks with. The web app also offers the Mac app from the foot of the sidebar.

## 0.31.0

### Minor Changes

- 854ad02: Your imp now builds each app's screen on its own, in seconds, so a preview shows without rebuilding Imp. Apps are written in TSX against Imp's app kit, and Todos and GitHub come in the new form.
- 95ef31e: The Mac app is rebuilt and updates itself as before. Signing in to ChatGPT now happens in a window of its own, and "Your Mac" in Settings lists the folders you share with the imp. Meetings and dictation keep working as they did.
- 52d46bc: Imp's screens are rebuilt in React: the same look, the chat beside every page, onboarding, Settings and the keyboard shortcuts, now opening faster. Each app runs in a frame of its own, so an app the imp is building can't break the rest of Imp.

### Patch Changes

- 561f660: In Imp's cloud, your apps open in the new screens too, and a page you reload or bookmark opens where you left it.
- 3f87678: The Mac app's menu bar lists what you can do on the screen you're on, with its keys: New chat, Settings, each of your apps, Save, Stop and the rest. ⌘R runs a routine again instead of reloading the window.
- fab26ce: Imp's page, on the web and in the Mac app, now loads only its own scripts and talks only to your host, so a link or text that slips into a page can't run code there.
- 5634079: Small fixes across Imp: typing in Japanese, Chinese or Korean no longer sends a message before you finish a word, controls read out properly to screen readers, and a few slow steps now run side by side.

## 0.30.0

### Minor Changes

- 17d806e: In Imp's cloud, your imp now has a computer of its own: it runs commands and keeps its files there. Each computer runs up to two hours a day; once it has used them, your imp tells you, and it works again the next day.

### Patch Changes

- d638af3: In Imp's cloud, the Computer tab shows your imp's computer's screen, and says when it rests for the day or is switched off. In the Mac app, its screen opens in a browser window.

## 0.29.3

### Patch Changes

- 7ceccaf: Imp's screens line up and read more easily: every page and its title share one left edge, Tricks and the App directory are laid out like Settings, small labels and paths are darker, counts no longer show zero, the message box outlines while you type, and lists that run under the message box or past the edge fade instead of being cut off.

## 0.29.2

### Patch Changes

- 879b2bb: The E2B computer is now called "Cloud computer", so it isn't confused with Imp's cloud, and Settings and the computer's messages no longer say "host" or "tailnet" where they mean your Imp or your computer.
- 40d1758: Your imp now says in plain words where it is working, avoids technical words, and asks you to connect GitHub or use a website login rather than make an API key.

## 0.29.1

### Patch Changes

- fa04e33: Imp's cloud answers clicks faster: it no longer checks your sign-in against a faraway database on every request.

## 0.29.0

### Minor Changes

- 848c22f: Imp signs in to ChatGPT with OpenAI's official Sign in with ChatGPT for apps: Open ChatGPT, allow Imp, and you're in. The Mac app finishes it by itself; in a browser on a device other than the host's computer, paste the address the page sends you to. Imp shows up in ChatGPT's settings, where you can cap how much of your plan it uses. A ChatGPT sign-in from before this release no longer works, so sign in again once.

### Patch Changes

- 3263fa6: When the model's service sends back a web page instead of an answer (a block page or an outage page), the chat says so in a sentence instead of showing the page's HTML.

## 0.28.0

### Minor Changes

- 58dbbc1: Imp's cloud runs on your ChatGPT plan too: Continue with ChatGPT shows a code to approve at OpenAI, as on your own host. An API key still works.

## 0.27.0

### Minor Changes

- 54c0eb9: The Mac app signs in to Imp's cloud. When the cloud asks, the app shows a code, you allow it in your browser, signed in with Google, and the app opens your Imp. Before, it kept saying your Imp wasn't answering and flickered back to loading.

## 0.26.0

### Minor Changes

- 64c3f44: The Mac app records and transcribes meetings on your Mac. When a call starts in Zoom, Teams, Slack, FaceTime or a browser, Imp asks whether to transcribe it, or you start one with Record a meeting. When you stop, the transcript goes to your imp in a thread of its own, which summarizes it and lists what was promised. The audio stays on your Mac and is deleted once transcribed.

## 0.25.0

### Minor Changes

- a6613a6: An app now knows who made each call: you on its screen, the imp, another assistant over MCP, or its sync. Ask your imp to show who added or changed what.

### Patch Changes

- d283c82: Imp now runs on the newest Pi packages, Exact and agent-browser. The imp retries more of a model provider's passing failures on its own, and the imp's browser handles keyboard shortcuts, iframes and form fields more reliably.

## 0.24.0

### Minor Changes

- a0bbaea: Your imp can now hand the same work to several rows of an app at once, such as every pull request waiting for you. Each row gets a thread of its own, where the work runs alongside the others, and the sidebar lists them under Threads, marking each one while it works and once it is ready for you.

  What your imp does on a schedule is now one of those threads too: the Routines page is gone, and the imp confirms such a request in plain words, such as "I'll check your pull requests every weekday at 8".

## 0.23.1

### Patch Changes

- 1e1aa5e: Apps your imp builds now ask GitHub for less at a time. A sync that sent one big GitHub query could fail every time with "GitHub returned 502" because GitHub stops a query after about 10 seconds. The imp now keeps each request small and words a failed sync by its cause: the key, an organization's SSO, or the service itself.
- f61c4d0: An app your imp built or changed now opens straight away in the Mac app, instead of asking for your Imp's address inside the app's page.

## 0.23.0

### Minor Changes

- 1ac5c6b: Copy to GitHub in Settings → Backup now asks before it creates a repository: it names the repository and your GitHub account, and lets you make it private (the default) or public.

## 0.22.0

### Minor Changes

- 77044b4: The Mac app now shows your apps as your Imp has them, the same as the browser. An app your imp changed or built, or one you are previewing, opens in the Mac app with its new screen, and you no longer need to open it in the browser to see it.

## 0.21.0

### Minor Changes

- 4fdd380: The GitHub app can now remember filters: the organizations you want to see and the repositories you want hidden. They are kept on your host, survive reloads and work on every device. Ask your imp to add filter controls to the GitHub screen, or just tell it which repositories to hide.

## 0.20.6

### Patch Changes

- 35e83b9: Settings → General now shows which version of Imp is running. When a Mac app update is ready, **Restart for vX.Y.Z** sits at the bottom of the left sidebar instead of every page's header and Home, and the sidebar's Settings item no longer looks selected while Settings is open.

## 0.20.5

### Patch Changes

- 147ddf8: **Build it**, the onboarding's last step, now has your imp build a new app from scratch instead of changing Imp's GitHub app. You watch it work in the chat, and its preview opens by itself, with that chat beside it. **Skip** still gives you Imp's GitHub app. A chat in which you ask for a new app now stays beside that app.

## 0.20.4

### Patch Changes

- 90baf41: A key or login your imp asks for now shows only in the chat that asked for it, not in every chat, and its notification opens that chat. Settings → Secrets still lists every open request.
- 485a7bf: Connecting GitHub now shows its code the way the ChatGPT sign-in does: the code with Copy first, then Open GitHub, then that it's waiting for your approval.
- eea27b8: While you hold ⌘ in the Mac app, the ⌘1 and ⌘2 hints on the sidebar's apps now sit on their own rows, inside the sidebar, lined up with New chat's ⌘N and Settings' ⌘,.

## 0.20.3

### Patch Changes

- dcb99e3: The message box's attach button is now a paperclip, lined up with the text above it, and the "Your first app" note above GitHub is gone.
- ad635e1: In the Mac app, the window's toolbar no longer covers the top of the page: the chat, Tricks, Routines, Settings and every other page, the sidebar and the chat beside a page now start below it, on a wide window and a narrow one.

## 0.20.2

### Patch Changes

- 0b607f5: Connect GitHub shows its code again on a Mac, where it used to wait at "Asking GitHub for a code…" forever. When your imp needs GitHub in the chat, its request now offers the same Connect GitHub sign-in as Settings and the GitHub app's page, not a box to paste a token into.

## 0.20.1

### Patch Changes

- 1fa67cc: On a wide window the message box on Home stays at the bottom, where the chat has it, so it no longer jumps when you send your first message. The greeting, suggestions and your apps scroll above it.

## 0.20.0

### Minor Changes

- f280533: On a wide window Imp has a new layout. The sidebar is tinted and lists your apps, so the bar of tabs along the bottom is gone. Home fills the window: a larger greeting, the message box right under it, and your apps as a grid that says how each one stands (a preview, a key it waits for, its last sync), and a green, orange or red mark on your imp's computer says whether it is ready. The chat beside an app is tinted too, and the GitHub app's filters and rows are easier to scan.

## 0.19.0

### Minor Changes

- a5c6da6: While your imp uses the browser, the chat shows its computer's screen live above the message box, so you can watch it work without opening the Computer tab. Press the preview to open the Computer tab and take over.

## 0.18.0

### Minor Changes

- 225a53a: When your imp needs a key or a login, it fills in the whole form itself (hosts, header and variable for another API, or the site and username for a login) and asks in the chat: you paste the value into the card above the message box and press Save. The value goes straight to your vault, and your imp never sees it. A key's hosts can now be written as addresses, such as https://www.example.com.

### Patch Changes

- 3b00661: Images you send now reach a model you use with an API key too, not only ChatGPT's. A text-only model refuses a message with images, and the chat says so.

## 0.17.0

### Minor Changes

- aaa1774: You can send your imp images. Attach up to four to a message with the image button beside the message box, paste a screenshot into it, or drop images on it. The imp sees them with your words, and the chat shows them above what you wrote.

### Patch Changes

- 8de3e41: On a Mac, the host now finds Tailscale when you set up Your Computer, including the Tailscale app's own CLI. Before, it said "the tailscale command is missing" even with Tailscale installed. Run the installer again to pick up the fix.
- d9c9ce4: While Imp is opening, the mark and the name now sit side by side on one line.

## 0.16.3

### Patch Changes

- c4e2c71: Setup has a Back button, so you can return to an earlier step and change your model or computer, or keep it and carry on. Installing your first app no longer waits for your computer to start, so Skip and Build it move on within seconds, and if Imp doesn't answer in time the screen now says so instead of quietly going back.

## 0.16.2

### Patch Changes

- da1d3ef: Connect GitHub now works on an installed host without installing anything: the host downloads its own GitHub CLI the first time you connect, instead of asking you to install `gh`.
- 5698363: Discarding a preview or undoing a save answers at once instead of waiting for Imp to rebuild itself, so the Mac app no longer gives up on it when the rebuild is slow.
- ff250dc: An app's page has one bar: its name, then its controls. A preview shows "Preview" beside the name, with Save and a back arrow that discards it, in place of the big blue banner, and the back arrow undoes your last save. Sync now and Uninstall moved to a Manage dialog behind the gear. A preview now shows as soon as it's ready, so you don't have to press Save to see it.
- ae2b441: Buttons, links, switches and menus show the pointing hand when you hover them, and a button you can't press yet keeps the arrow.
- 8b0f2f6: Every Settings tab now has the same layout: a line saying what the tab is for, then sections with the same headings, rows and empty states, and their actions in the same places. Backup on Connections says plainly that your host always keeps every version of your apps' code, and that **Copy to GitHub** only adds a copy there.
- 1c92976: A chat your imp is still working in now shows a small pulsing mark beside its name in the sidebar, so you can tell it is busy after you move to another chat. Pointing at a chat in the sidebar now darkens the whole row evenly, with Archive sitting on it.

## 0.16.1

### Patch Changes

- ca0c6d6: The Mac app shows Imp's own mark beside its name instead of a smiley face. In the message box, the model picker and the send button now line up with the text you type. Your imp now knows which details an app's action needs, so it no longer fails its first try when it leaves an optional one out. Building your first app during setup starts the imp at once, instead of waiting for Imp to rebuild itself first.

## 0.16.0

### Minor Changes

- a2fee85: Your imp can now use your MCP servers, such as Linear's, Notion's or Sentry's. Add one in Settings → Connections by its address, then sign in to it or paste its key: the sign-in stays in Imp's vault. Your imp finds a server's tools the same way it finds your apps' actions, reads what a server answers as data rather than instructions, and asks you before it changes anything there.

## 0.15.0

### Minor Changes

- 38733a8: Claude Code, Cursor and other assistants on your tailnet can now use your apps over MCP, at your host's `/mcp`. Choose which apps they may use in Settings → Assistants; none are shared until you turn them on, and what a shared app answers goes to that assistant's model.

## 0.14.8

### Patch Changes

- ba9b464: The card above an app (your first app, and what the app is waiting for) now lines up with the app's own column instead of sitting in a narrower one of its own.

## 0.14.7

### Patch Changes

- 68ffdc8: The three-column layout, with the sidebar and the chat beside the page, now starts at 1280px wide instead of 1100px, so the page between them has room. Narrower windows get the tab bar and drawer.

## 0.14.6

### Patch Changes

- ab97a9b: On a wide window each app keeps its own chat beside it: opening an app shows the latest chat you started beside it, or a new one until you write in it, and reloading the page shows the same chat instead of an empty one.
- 0f5d042: The first-app step of onboarding now asks one thing: what to build. You connect GitHub afterwards, right on the GitHub app's page, where a failed sign-in (such as a host without the GitHub CLI) now says why. The first-app note closes with an ×, and Connect GitHub looks the same everywhere.
- dcfaa57: An app's preview builds again on a host where Bun is installed in `~/.bun/bin`, instead of failing with "/usr/local/bin/bun: No such file or directory".

## 0.14.5

### Patch Changes

- 1f098b2: On a wide window the sidebar is now as wide as the chat beside an app, and New chat is an ordinary entry at the top of it, beside Home, Routines and Tricks, instead of a boxed button. ⌘N still starts one.

## 0.14.4

### Patch Changes

- 7814fd9: Opening another of Imp's pages in a tab that already showed one no longer sticks on the Imp splash screen. A page the browser puts away, in a background tab or for Back and Forward, now lets go of its connections to Imp and picks them up again when it comes back.
- 972a9c7: You can try Imp's newest code before it is released: `curl -fsSL https://github.com/peelar/imp/releases/download/unreleased/install-host.sh | IMP_VERSION=unreleased sh` installs the build of `main`, which stays put until you run it again. `IMP_VERSION=v0.14.2` installs a given release.

## 0.14.3

### Patch Changes

- 6e3371b: Imp builds on the newest Exact, whose design system is now called Forma. A link to a page Imp doesn't have now answers "not found" instead of looking like a working page, and the shell's script files are cached for good, so pages open faster after an update. The GitHub app says "1 review waiting" rather than "1 reviews", and its filter buttons are a plain group you can Tab through.

## 0.14.2

### Patch Changes

- 28f3c74: An app waiting for GitHub now points you to Settings → Connections instead of showing the sign-in inside the app, and the note above your first app has a soft accent tint.
- e5d0712: Imp's screens share one design system: one type scale, spacing on a 4px grid, and one set of buttons, so sizes and spacing are consistent from screen to screen.

## 0.14.1

### Patch Changes

- e69de0f: Connect GitHub right from the onboarding or the GitHub app's page, while your imp builds. Until it's connected, the app waits calmly instead of saying its sync is failing, and the note above your first app is a small card.
- ea55dd4: The Mac app no longer restarts over and over after you install or build an app.

## 0.14.0

### Minor Changes

- 5b896e3: You can archive a chat: point at it under Recent in the sidebar and press the archive button that appears. It moves to Archived at the foot of the sidebar, where you can still open it, and its restore button puts it back under Recent. Archiving the chat you have open takes you to Home.
- 0a49e38: The onboarding ends by building your first app: describe the GitHub app you want, such as one that shows only the pull requests waiting for your review, and watch your imp build it over Imp's GitHub app. Or skip, and have Imp's as it ships. The GitHub app no longer needs a feature flag. Any app can now be uninstalled from the bar on its page, which deletes it and all its data once you confirm. Todos moved to the App directory; a host that already has Todos keeps it, with its todos. Confirmations, such as Sign out and Uninstall, now look like the rest of Imp. Settings has a new Connections section: connect GitHub once with a device code, and the GitHub app, your imp and Backup all use it. Backup moved there, below the connection, and turns on with one click. A host already backing up to GitHub keeps its sign-in.

### Patch Changes

- 5b896e3: Imp opens faster: it no longer waits for Tailscale and Docker to answer before showing anything. While it opens it shows its mark instead of the first onboarding step.
- 5b896e3: Imp opens on Home with a new chat instead of the conversation you last had open. Your earlier chats stay in the sidebar.

## 0.13.0

### Minor Changes

- 40ba379: Choose which ChatGPT model your imp runs on, right next to the message box. Your choice stays after Imp restarts.

## 0.12.2

### Patch Changes

- 5212a46: The rows under Your apps on Home are padded on the left, so their icons no longer touch the edge of the highlight when you point at one.
- 134a98b: When Imp is still installing the tools it builds apps with, a preview now waits for them to finish instead of failing, so the imp no longer gives up on a new app before trying it.

## 0.12.1

### Patch Changes

- ce64818: A step your imp couldn't finish now shows an alert icon instead of its tool's icon, and the line under the message box is gone.

## 0.12.0

### Minor Changes

- 9a6c74d: Each part of the window now has one job. The sidebar holds Imp's own pages (Home, Routines, Tricks, the app directory and Settings) and your recent chats. The bar along the bottom holds only your apps, and an app is highlighted only while it is open, with ⌘1 to ⌘9 in the bar's order. The chat stays beside every page except its own. Routines, Tricks and the app directory have their own addresses, so Back works, and **Ask for a routine** types straight into the chat beside the page.
- 9a6c74d: Dictation works in the Mac app too: the microphone button in the message box listens with Apple's speech recognition, on your Mac. In the sidebar, Settings now lines up with the bar of apps beside it.
- a4cc339: The Mac app no longer quits by itself to update. When a new version is ready, the page header shows a Restart button, and Imp restarts into the new version when you press it. A Mac that already has Imp gets this after you run the Mac install command (`curl -fsSL https://<your host>/install-mac.sh | sh`) once more.

### Patch Changes

- 770262b: Chat and the rest of the app's prose are set in Instrument Sans instead of Newsreader, which is easier to read on screen.
- 9a6c74d: The Mac app has a proper macOS icon: the imp fills a rounded tile instead of sitting small on a white square, in the Dock and when you switch apps with ⌘Tab, and it turns white on black in Dark mode.
- 08cac69: Your imp can preview the apps it builds on an installed Imp again. Previews used to fail with "no such file or directory … shell/app.contract", because Imp had nothing to build them with. Now the first start after this update sets up those tools by itself, which takes a few minutes and about 6 GB of disk. Until it finishes, the imp says a preview has to wait.

## 0.11.1

### Patch Changes

- 73aa926: Settings is split into sections (General, Computer, Memory, Secrets and Backup) with shorter descriptions, instead of one long page. A notification asking for a key opens Secrets, and the Computer tab's setup button opens Computer.

## 0.11.0

### Minor Changes

- 2d5f4db: On a wide window your apps are back in a bar along the bottom of the page, and the sidebar holds New chat, Routines, Tricks, the app directory, your recent chats and Settings. Routines get a page of their own, with a button to ask for a new one, and the sidebar no longer shows empty lists or a zero count. An app that a feature flag keeps off, such as GitHub, no longer shows a tab, and its address opens the chat instead.
- 2d5f4db: Settings has an Experimental section that lists the features still being tried out, each with a switch. A change takes effect the next time Imp starts. The app directory is now one of them, and it is off unless you turn it on there.

## 0.10.0

### Minor Changes

- 80125f8: Every page now has the same layout on a wide window: the sidebar with your apps, Settings and conversations is always there, and the chat column stays on the right, so nothing moves when you switch apps. The Imp logo takes you home, and the greeting no longer guesses your name from your email. Icons come from one set (Phosphor), with a GitHub logo for GitHub and a checklist for Todos. The E2B key hint in onboarding links to e2b.dev/dashboard, and the home page no longer ends with the workshop picture.
- 0bd8fc3: The GitHub app is now behind the `github-app` feature flag, off by default. To keep using it, add `{ "github-app": true }` to `flags.json` in the host's data directory and restart the host; its data is still there.
- c18fab6: On a Mac, the install command now installs the Mac app too and opens it and the web app in your browser, instead of leaving the Mac app as an extra step. On Linux it opens the web app when you run it in a desktop session. Either way it ends with the web app's link and where the logs are.

### Patch Changes

- 0bd8fc3: When ChatGPT says your plan can't use Imp's default model, Imp now answers on the next model your account can use (gpt-6-sol, then gpt-6-luna) instead of showing an error, and if none works it tells you why in plain words.

## 0.9.0

### Minor Changes

- 2bc7157: Onboarding is now a short wizard. It takes an OpenAI-compatible API key as well as a ChatGPT sign-in, then asks for your imp's computer: Imp cloud, a computer of yours, or skip them and use a container on the machine Imp runs on. To set up a computer of yours, Imp gives you a prompt to copy into a coding agent on that computer, instead of commands and a policy to paste by hand. Opening Imp without a computer no longer shows an empty Computer page over the home screen and blocks every click.
- 2bc7157: Your imp can now work on this machine: a free container on the machine Imp runs on, through Docker, OrbStack or Podman, with no account or other computer needed. It is the fallback for when you have neither an E2B account nor a spare computer, offered after those two, and Settings says what is missing when no container engine answers.

## 0.8.0

### Minor Changes

- 617f561: An app's sync can watch URLs that say when a service has something new, such as your GitHub notifications. The host asks them about once a minute without waking your computer, and runs the sync only when something changed, so the app stays current even while you are away. Apps Imp ships keep Imp's server code: you can change their screen, and Imp's updates still reach the rest.
- 00c1013: Imp ships a GitHub app: what needs you on GitHub in one inbox, with the pull requests waiting for your review, your own, what's assigned to you and your unread notifications. Filter it, search it, and mark items done or snooze them; a done item comes back when it changes on GitHub. It reads GitHub with your key named github (notifications need a classic token with the notifications scope), stays current by watching your notifications, and your imp can act on any item from the chat beside it. Its screen is yours to change.
- 292402e: Apps can read your services and keep a copy current. An app names the hosts it reads and the key each one needs, and the preview says so before you save ("Reads api.github.com with your github key, every 15 min."). Its server code reads with `app.fetch`, which only reads and which the host sends with your key, so the app never holds it, and Recent use names the app. Its sync runs when you open the app, on Sync now, and on schedule while your computer is awake, never waking it; the app's bar says how the last sync went.

### Patch Changes

- 837611d: The egress proxy on the imp's computer takes requests only from the imp's commands, which carry its password in `HTTPS_PROXY`. Apps' server code runs with no environment, so it no longer sees agentd's token, and the proxy refuses its requests.

## 0.7.0

### Minor Changes

- b730f4f: Imp now tells you when something needs you: a routine's run that found something, a key or login your imp asks for, and a reply it finished while you were elsewhere. Turn notifications on in Settings; a browser tab or the Mac app shows them while Imp is open there, and clicking one opens the conversation. The app's badge counts the routine runs and requests waiting for you.

## 0.6.0

### Minor Changes

- b79f386: ⌘L puts the cursor in the message box from anywhere: the chat beside an open app, or the chat tab's, which it opens.

## 0.5.1

### Patch Changes

- d71c701: When the host cannot reach ChatGPT to sign in, it now says why (such as a name that does not resolve or a connection that timed out) instead of "fetch failed". On macOS, running the installer again no longer fails with launchd's "Bootstrap failed: 5: Input/output error" while the old host is still stopping, and when launchd does refuse, the installer says what to do.

## 0.5.0

### Minor Changes

- 76dd7db: Drive Imp from the keyboard: ⌘N starts a new chat from any page, ⌘1 to ⌘9 open the chat, your apps and the Computer, ⌘, opens Settings, ⌘. stops the imp, and ⌘S saves an app's preview. In the Mac app they are in the menu bar too, and holding ⌘ shows each control's keys on the screen.

## 0.4.0

### Minor Changes

- 080488b: The imp's computer opens in the app as a Computer tab: its live screen, with the chat beside it on a wide window, so you can ask the imp for something and watch it work or take over. New window still opens the screen on its own.

## 0.3.1

### Patch Changes

- 6a36afb: Enter now sends a chat message (Shift+Enter starts a new line), and a message that can't reach your host comes back to the box with an error instead of disappearing. A step the imp couldn't finish now says so and why. Deleting a secret or forgetting everything about someone asks first, todos can be renamed and deleted, the home screen shows your apps before the workshop picture, and lots of copy is clearer.
- 7496d4a: Imp no longer freezes once you have a second app. Each app now keeps its live connection open only while you have it open, so pictures load and actions finish again.

## 0.3.0

### Minor Changes

- 23fd004: Dictate a message: the microphone button beside Send writes what you say into the composer, using your browser's speech recognition.

## 0.2.0

### Minor Changes

- 0ca17fe: Add an app directory to the sidebar: paste a link to an app on GitHub, or pick one from the directory (sample entries for now), and the imp installs it as a preview to try before saving.
- 0ca17fe: The imp uses the web with agent-browser in the Chrome on its computer's screen, and keeps browser tasks it may repeat as tricks that later run without the page. You can have several conversations: a sidebar on the Chat tab starts a new chat, lists the latest three with the older ones folded, and shows your tricks.
- 9f10ac6: The imp keeps routines: instructions it carries out on a schedule while you are away, each in a conversation of its own that you can open and reply in. Ask for one in the chat; the sidebar lists them under Routines, marks new runs, and lets you run one now, pause it or delete it.
- 0ca17fe: The imp builds apps in a studio with previews, Save, Discard and Undo, and keeps every version of their code in git, backed up to GitHub. It gets a computer you pick in Settings, whose screen you can watch. It keeps a memory about you and itself, shown in Settings, and learns from each chat. A vault holds API keys the imp uses without ever seeing them.

### Patch Changes

- 0ca17fe: A damaged file in the data directory no longer stops the host from starting. The vault keeps a secret's value out of large and chunked responses too, programs the host starts stop with it, and two hosts can download their tools into one folder at once.
