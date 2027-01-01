# Decisions: Product scope and principles

What Gramstock is and isn't: the principles every feature follows, and what stays out of scope. Part of the [decisions log](README.md). Newest first.

---

## 2026-12-31: The first account is made from a link printed on the server
- **Decision:** a command run on the server prints a one-time link for the household's first organiser, on which they choose a username and password. The same command makes a new-password link for an organiser who is locked out.
- **Alternatives:** a "create the first account" page, open to anyone until the account exists; a username and password in the server's settings.
- **Why:** whoever opens such a page first owns the household, and on a home network that needn't be the host. Someone who can run a command on the server can already read the database, so the link gives them nothing new. A password in the settings stays there as readable text.
- **Given up:** the first start needs one step in a terminal.
- **Affects:** A1, J1, J3; replaces what [people sign in with a username](#2026-12-23-people-sign-in-with-a-username-and-gramstock-sends-no-email) gives up for a locked-out organiser.

## 2026-12-31: An invitation link is shown only once
- **Decision:** a link is shown, with a button to copy it, when it is made. Afterwards the Members card says that an unused link exists, and an organiser can withdraw it or make a new one. It works once, for 7 days.
- **Alternatives:** keep the link readable so that it can be copied again, as the settings design has it.
- **Why:** a link that can be shown again has to be stored readable, and then a copy of the database or a backup holds a way into the household. A lost link costs one tap to replace.
- **Given up:** a link lost before it is sent can't be looked up, and the design's "Copy link" on an unused one isn't built.
- **Affects:** A1, A2, `identity_invite`; [web/docs](../../web/docs/README.md#when-a-design-and-the-requirements-disagree).

## 2026-12-31: A password has at least 8 characters, and a device stays signed in for 90 days
- **Decision:** the only rule for a password is its length, at least 8 characters. After five wrong tries for a name, each further try waits longer, up to a minute. A device is signed out 90 days after it was last used.
- **Alternatives:** no minimum, as the design's hint "Anything you'll remember" suggests; rules about digits and symbols; signing out after days or hours; blocking an account after wrong tries.
- **Why:** a very short password can be guessed even when tries are slowed, and rules about symbols make passwords harder to remember. Phones and a kitchen screen are used with food in hand, so signing in often would get in the way. A block would let anyone on the network lock someone else out.
- **Given up:** a lost phone stays signed in until its owner changes their password. A short password someone likes is refused.
- **Affects:** A1, `identity_session`.

## 2026-12-31: A person's username is their name, stored once
- **Decision:** the name on the person is what they sign in with, capitals ignored. There is no separate username field.
- **Alternatives:** a username on the user as well, kept equal to the name; a username that may differ from the name shown.
- **Why:** A1 makes them the same, and two copies can drift apart. Names are already unique among current people and free again when someone is removed, which is what a username needs.
- **Given up:** an organiser who renames someone changes what that person signs in with, so the rename says so.
- **Affects:** A1, A2, `identity_user`, `identity_person.display_name`.

## 2026-12-31: A step imported with AI holds no ingredient amounts
- **Decision:** AI leaves the amounts of ingredients out of a step's text, and says "half of the butter" where only part goes in. Temperatures, times, lengths and the size of one piece stay ([K7](../features/k-ai-helpers/prd.md#k7-import-a-recipe-with-ai)).
- **Alternatives:** convert the amounts in the text to g or ml; scale the numbers in the text along with the ingredients.
- **Why:** a recipe is made to be scaled, and its text isn't: at 2 x, "add 250 g flour" contradicts the 500 g beside it. Each step already lists its ingredients with their amounts, so the text loses nothing by leaving them out. Finding which numbers in a text to scale is a guess.
- **Given up:** a step's text can't be followed without the ingredients beside it.
- **Affects:** K7, E1, E7.

## 2026-12-30: A screen has no links that only repeat the navigation
- **Decision:** a link to a screen in the navigation bar is left out unless it takes something along, such as a filter, a day or a recipe. So Home has no "Log a meal", "Open the week plan" or "See all in stock", and Settings and the food form have no "Back to stock".
- **Alternatives:** keep them as shortcuts, as Home's designs draw them; leave out only those in a screen's header.
- **Why:** the navigation is on every screen, and the browser goes back. Each extra link is one more thing to read, and one more path to keep in mind when a screen changes. A link that carries something saves the person work the navigation can't.
- **Given up:** on a phone, Log a meal and Stock are two taps from Home, behind More, except through a line that needs attention or a meal's "Cooked".
- **Affects:** H1, H2, F15; [principle 1](../../web/docs/principles.md#1-one-place-for-each-job); [navigation.md](../../web/docs/navigation.md); [user-flows.md](../user-flows.md).

## 2026-12-30: AI imports and converts a whole recipe
- **Decision:** the first AI helper takes a link or any text and fills in the whole recipe form, amounts in g or ml included ([K7](../features/k-ai-helpers/prd.md#k7-import-a-recipe-with-ai)). It may give amounts and propose new categories. The person saves the form, and the recipe is stored as converted but not verified. Every category name is sent, with its measure. With AI off the way in isn't shown.
- **Alternatives:** (1) **Let AI fill in only part,** such as foods, and convert the rest by hand. (2) **Save it as an ordinary recipe,** with nothing to say that AI worked out the amounts. (3) **Treat it as unconverted,** out of stock checks and nutrition until verified. (4) **Send only the lowest-level categories, or none.** (5) **Show the way in with AI off,** with a hint to turn it on.
- **Why:** the value is importing and converting in one go: what is left by hand is what takes the time. AI's weights are estimates, so they are marked until someone has weighed them, which costs least while measuring out for the first cook. An estimate is still far better than nothing for planning and shopping. AI must know a category's measure to give an amount in it, and flour or butter often has categories inside it. A choice that can't be used is clutter.
- **Given up:** until verified, stock and nutrition rest on amounts that may be off. With a hosted provider, a recipe and all category names leave the server. The same recipe imported twice can come out slightly different.
- **Affects:** K7, E3, E9c, B20, J5, `recipes_recipe.unverified`.

## 2026-12-30: The AI provider opens a recipe's link, not the host
- **Decision:** a link is given to the provider, whose own tool reads the page: Anthropic's [web fetch](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool). Text is always the other way in.
- **Alternatives:** the host fetches the page and sends its text.
- **Why:** a host that opens any address typed into it can be made to reach the home network, and guarding against that has to be right every time. The provider's tool is outside that network and adds only the page's tokens to the cost.
- **Given up:** links over 250 characters, pages built by JavaScript and sites that refuse robots can't be opened (the tool's documentation, read 2026-12-30); the text is pasted instead. A provider without such a tool, such as a local model, imports from text only.
- **Affects:** K7, `modules/ai/adapters`.

## 2026-12-30: AI doesn't match foods for pasted lines
- **Decision:** there is no "Suggest foods", with AI or without. A pasted line whose food isn't found by its name waits for a person to choose it (E9a).
- **Alternatives:** (1) **Keep it as it was designed:** AI, or a second look by name, fills in the foods and leaves the amounts empty. (2) **Keep only the part without AI.**
- **Why:** the slow part of an imported recipe is working out its weights, and matching foods leaves all of that to the person. The gain is a few taps in a food box that already searches by name. The second look by name helps only when a food was added since the paste, which the same box finds. A button that does so little makes the editor harder to read.
- **Given up:** a food written differently from the household's name for it is picked by hand.
- **Affects:** E9a, K; supersedes [AI matches pasted lines](#2026-12-30-ai-matches-pasted-lines-from-their-text-and-the-category-names-superseded-by-ai-doesnt-match-foods-for-pasted-lines).

## 2026-12-30: Anthropic's API, through its SDK, with its retention stated
- **Decision:** the Anthropic adapter uses `@anthropic-ai/sdk` 1.25.0 (Apache-2.0, with `LICENSE-MIT` for versions before 1.0; no NOTICE file), only in that adapter. The model is `claude-sonnet-5-6` until a model has been chosen by a test on real recipes. It asks at low effort, with one retry and 2 minutes for the whole call, as a long recipe takes a while to write; all to be tuned by that test. A refusal is reported as one; no second model is asked. The settings card states Anthropic's policy, read on 2026-12-30: API inputs and outputs are deleted [within 30 days](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), kept up to 2 years if flagged under its usage policy, and [by default not used for training](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training).
- **Alternatives:** (1) **Call the HTTP API directly.** (2) **Fall back to another model** on a refusal. (3) **A zero-retention agreement.**
- **Why:** the SDK has the typed errors, retries and output schema, and a local model needs its own adapter anyway. Questions about food are unlikely to be refused. A household can't be assumed to have such an agreement, and Claude Opus 5.6 [requires 30-day retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention) in any case.
- **Given up:** a dependency to keep up to date. What is sent stays with the provider for up to 30 days. The card's statement can fall behind the policy, so it carries its date.
- **Affects:** K; `modules/ai/adapters/anthropic`.

## 2026-12-30: AI matches pasted lines from their text and the category names (superseded by [AI doesn't match foods for pasted lines](#2026-12-30-ai-doesnt-match-foods-for-pasted-lines))
- **Decision:** the first AI helper suggests foods for pasted recipe lines (K6). It sends the lines still unmatched and the lowest-level category names. It answers with a plain name and a category, and the server matches the name against every food first. The first provider is Anthropic's API, behind an adapter so that a local model can be added. The host's settings name the provider, model and key. Suggestions aren't stored.
- **Alternatives:** (1) **Send the whole food list**, products and parent categories included. (2) **Category list only**, without the name. (3) **A local model first.** (4) **Store the suggestions** in `ai_suggestion`. (5) **Offer it on the paste screen.**
- **Why:** matching by name costs nothing and is private, so AI gets only what that leaves. Products and brands say what a household buys; category names say less. Many common foods (flour, butter, rice) have categories inside them, so a list of lowest-level categories alone would push "sesame seeds" to "black sesame seeds"; the returned name reaches the parent. A hosted model needs no hardware. The editor already shows each food box beside its original line, and the paste preview is [read-only](recipes.md#2026-12-26-the-paste-screen-previews-the-recipe).
- **Given up:** a product spelled unlike its ingredient, in no lowest-level category, is missed and picked by hand. With a hosted provider, lines and category names leave the server. Suggestions are lost if the form is left.
- **Affects:** K6, E9a, B20.

## 2026-12-29: Home belongs to no module, and works without a planner
- **Decision:** Home is a UI package of its own, `modules/today/ui`. It draws the date and "Needs attention", and the shell puts each module's part into it. A household with catalog and stock but no planner has Home too, without meals.
- **Alternatives:** make Home the planner's screen, and send a household without a planner to the stock view.
- **Why:** what needs using up matters most to a household that only keeps stock, and a module can be left out without taking the home screen with it (ERD section 10).
- **Given up:** one more package.
- **Affects:** H1, H2; [H's ERD](../features/h-today/erd.md).

## 2026-12-29: An open package is on Home only once it is due or past
- **Decision:** "opened products to use up" are the opened packages that are expiring soon, overdue or expired. Their line says how much is open ([H2](../features/h-today/prd.md#h2-what-needs-attention)).
- **Alternatives:** list every opened package.
- **Why:** opening moves a package's date closer (D5), so one that needs using soon gets there by itself. A list of every open jar would be long and mostly fine.
- **Given up:** a package opened with no shelf life for the opened state can be forgotten.
- **Affects:** H2, D5, D14.

## 2026-12-29: "Check stock" is a line under "Needs attention"
- **Decision:** a shortfall is a line like the others, naming the food, the recipe and the date. Home's design draws none.
- **Alternatives:** a card of its own; leave it off until it is drawn.
- **Why:** H2 and D11 require it, and it is one more thing that needs attention.
- **Given up:** its words and place are not designed.
- **Affects:** H2, D11.

## 2026-12-26: Claude redraws the changed design pictures when asked
- **Decision:** when the owner says the designs changed, Claude follows [web/docs/design/README.md](../../web/docs/design/README.md): it downloads the changed files from Claude Design, and a script (`bun run designs`) draws them in the browser of the end-to-end tests and replaces only the pictures that differ. A committed list, `designs.json`, holds a fingerprint of what each picture was drawn from. This replaces refreshing the pictures by hand, in the [decision on designs](#2026-12-23-screens-are-designed-in-claude-design-and-kept-as-pictures-in-webdocsdesign).
- **Alternatives:** (1) **Export every design by hand** and paste the files in. (2) **Update on a schedule** or in CI. (3) **Commit the HTML** and let readers open it. (4) **Share the Claude Design project** with readers.
- **Why:** exporting by hand is slow and changed files whose picture was the same, so git history didn't show which designs had changed. Of 76 files changed by one export, 28 had identical pixels. Drawn by a script under fixed conditions, an unchanged design gives an unchanged file, and a picture in a commit means the design changed. Asking for it keeps half-finished designs out: the owner knows when one is ready. CI can't open the owner's private project. HTML needs the design tool's own runtime, whose licence to redistribute is *unverified*. Readers need to see the designs, not a way into the project.
- **Given up:** the pictures are behind Claude Design until someone asks. Only someone logged in as the owner can update them. The script relies on the design tool's file format and runtime, which can change without notice. Another computer's fonts or a new browser can draw the same design slightly differently, so redrawing everything then changes many files at once.
- **Affects:** `web/docs/design/`, `e2e/designs/`.

## 2026-12-24: The household's name and time zone have a card in household settings
- **Decision:** a "Household" card above Members holds the household's name and time zone, which an organiser changes.
- **Alternatives:** the name only, the time zone fixed at the first start; neither until a design shows them.
- **Why:** the first-run design says everything can be changed in settings, and the time zone decides what "today" is for stock and the plan, so a wrong one must be fixable.
- **Given up:** a card no design shows; a later design may move it.
- **Affects:** A2; [web/docs](../../web/docs/README.md#when-a-design-and-the-requirements-disagree).

## 2026-12-24: Nobody chooses the colour of a person without a login
- **Decision:** someone new gets a colour nobody has, and only that person changes it, in their own settings. A person without a login keeps the one given.
- **Alternatives:** an organiser chooses it from the person's menu on the Members card.
- **Why:** one rule, "your colour is yours", and one control fewer. The colour only has to tell people apart, which the automatic one does.
- **Given up:** a child's colour can't be picked for them.
- **Affects:** A11, `identity_person.colour`.

## 2026-12-24: No two people in a household have the same name
- **Decision:** a name is refused if a current person has it, capitals ignored, whether they have a login or not.
- **Alternatives:** unique usernames only (A1), so a person without a login could share one.
- **Why:** the plan shows names and initials, and two "Sam"s can't be told apart there.
- **Given up:** two people who are both called Sam need to be told apart in the name typed.
- **Affects:** A1, A5, `identity_person.display_name`.

## 2026-12-24: The household and its people are built before sign-in, then the planner, then templates
- **Decision:** the next things built are the household and the people in it (part of A), the week planner without nutrition (F), and then template recipes (E12, F14), in that order. Sign-in, invitations and passwords (A1, A2) wait, and development mode stays until they are built.
- **Alternatives:** all of A first, sign-in included; the template editor first, before a meal can be planned from a template.
- **Why:** a template is useful once a meal can be planned from it, and a plan needs to know who eats, not who is signed in. Whether the sign-in library fits is still *unverified* (settled since: [our own code](architecture.md#2026-12-31-sign-in-is-our-own-code-on-buns-password-hashing)), and nothing here depends on the answer. A person without a login is a requirement of its own (A5), so none of it is thrown away.
- **Given up:** until sign-in exists, everyone who can open the app acts as the one development person, so what is recorded per person says who eats, never who tapped.
- **Affects:** A, E12, F; the order of the build, not what is required at launch.

## 2026-12-24: A person without a login is added from the Members card
- **Decision:** the Members card in household settings has a button to add someone without a login (A5), beside "Invite someone". It asks for a name. Until sign-in is built it is the only one of the two.
- **Alternatives:** invite everyone and let a login go unused; wait for a design.
- **Why:** a child has no use for a login or an invitation, and the plan needs their portion.
- **Given up:** a control no design shows; a later design may move it.
- **Affects:** A5; [web/docs](../../web/docs/README.md#when-a-design-and-the-requirements-disagree).

## 2026-12-24: Recipes are built before the shelf-life table and sign-in
- **Decision:** after the pantry (catalog, stock, scanning), the next thing built is recipes and cooking from stock (E), without nutrition. The shelf-life table from FoodKeeper (C3, C4, C7, C8) and sign-in with the household (A) wait.
- **Status:** the table is no longer to be built ([no built-in shelf-life table](stock.md#2026-12-28-there-is-no-built-in-shelf-life-table)).
- **Alternatives:** the shelf-life table next, so that dates fill themselves; sign-in next, so that a second person can use the app under their own name; recipes with their nutrition.
- **Why:** priorities changed. Recipe nutrition waits because the foods don't have the nutrient values it needs yet, and little has been done to make sure they will.
- **Given up:** until the table exists, a food's date type and shelf lives are typed by hand. Until sign-in exists, Gramstock runs in development mode only and nothing can be recorded per person.
- **Affects:** A, C, E; the order of the build, not what is required at launch.

## 2026-12-23: Light or dark follows the device's setting
- **Decision:** the web app is shown light or dark according to the operating system's setting, and changes with it. There is no choice in the app.
- **Alternative:** a light, dark or automatic setting of each person's own.
- **Why:** it is chosen automatically. The device already holds the person's preference, so there is nothing to set or store (product principle "good defaults over data entry").
- **Given up:** nobody can have Gramstock dark on a light device, or the other way round.
- **Affects:** every screen; [web/docs/principles.md](../../web/docs/principles.md) rule 14.

## 2026-12-23: People sign in with a username, and Gramstock sends no email
- **Decision:** a person signs in with a username and a password; the username is also the name others see (A1). Invitations are links, one per person, on which they choose their username and password (A2). A forgotten password is replaced through a new link an organiser makes for that person. Gramstock never sends email. Drawn in the [designs](../../web/docs/README.md#the-designs).
- **Alternatives:** (1) **Email and password,** with invitations sent by email. (2) **Email as the login, with a reset link sent by email.**
- **Why:** an instance holds one household (A6), whose members know each other and can pass a link on by hand, so email adds nothing an organiser can't do. Without email, a self-hoster doesn't have to set up outgoing mail before anyone can join or reset a password, and the app stores no email addresses.
- **Given up:** a person who forgets their password can't reset it alone: they need an organiser. An organiser who forgets theirs is locked out unless another organiser makes them a link. Nothing can notify a person outside the app.
- **Affects:** A1, A2, L1; [A's ERD](../features/a-accounts-and-households/erd.md) (`identity_user`, `identity_invite`); [L's ERD](../features/l-languages-and-regions/erd.md); [erd.md](../erd.md) sections 10 and 13.

## 2026-12-23: Screens are designed in Claude Design and kept as pictures in web/docs/design
- **Decision:** how each screen looks and behaves is drawn by the product owner in Claude Design, before the screen is built. A PNG of every design is committed in `web/docs/design/`, and every design is settled: an agent builds what it shows and asks before going beyond it. Shared principles, patterns and navigation stay as text in `web/docs/`; the reasons for UI choices stay in `decisions/`. Product questions a design raises go to the feature PRDs.
- **Alternatives:** (1) **A text file per screen in `web/docs/screens/`** (layout, controls, order, reasons, status marks), how screens were designed before. (2) **Leave layout to whoever builds a screen,** guided by the requirements alone, how the first screens were built. (3) **Commit the designs' HTML** instead of pictures.
- **Why:** requirements say what a person can do, not where on screen, and screens built from them alone came out redundant (an expiry page repeating the stock view's filters) or unlike what was pictured, so screens are designed before they are built. The text screen files were hard to read: a picture shows a layout at a glance that took a page of prose to describe. PNGs are committed so the repository can be understood without access to the owner's Claude Design project; the HTML is the editing tool's format, so it stays out of the repository and agents download it only to read or draw it.
- **Given up:** a picture doesn't say why: reasons must be written in `decisions/` or `principles.md`, or they are lost. The PNGs can fall behind the Claude Design project until they are [redrawn](#2026-12-26-claude-redraws-the-changed-design-pictures-when-asked). A design shows one example of each state, so the rule behind it is inferred. Agents can't edit a picture beside the code; they propose changes to the owner instead.
- **Affects:** every screen; `web/docs/`, `docs/contributing/docs.md`, `CLAUDE.md`.

## 2026-12-22: The web app is designed for a desktop browser first, and still works on a phone
- **Decision:** the web app's screens are designed for a desktop browser first (about 1280 px wide), then adapted down to a phone browser (360 px), where every job must still work. The jobs done with a phone in hand (scanning, ticking off the shopping list, checking today's meals) keep working one-handed at phone width and get the most care there. Phones are expected to be served best by the native app (J10), when it exists.
- **Alternatives:** (1) **Phone first for the web app:** design at 360 px, then let wider screens use the room, as the screens were designed until now. (2) **Desktop only,** leaving phones to the native app.
- **Why:** the web app is being built mostly for desktop browsing, and other households are expected to want an app on their phone rather than a phone browser. Desktop only is ruled out because the native app doesn't exist yet and the phone camera is the only scanner at launch ([Phone camera only at launch](#2026-12-19-phone-camera-only-at-launch)), so the scan screen and the shopping list must work on a phone now. Principle for the next layout question: **lay it out for a desk first; at phone width, make sure the job still works, and polish it only where the job happens with a phone in hand.**
- **Given up:** the phone layouts are adaptations, so they may be less polished than phone-first screens would be; members and nutrition trackers, who use a phone ([personas](../personas/README.md)), get those layouts until the native app exists.
- **Affects:** PRD section 4 (the "Phone first" principle), J10, D1, G1, H1; [web/docs/principles.md](../../web/docs/principles.md) rule 4, [navigation.md](../../web/docs/navigation.md), the [designs](../../web/docs/README.md#the-designs).

---

## 2026-12-22: The Open Food Facts User-Agent names the app and its version, with no contact
- **Decision:** every lookup to Open Food Facts (D3) sends `User-Agent: Gramstock/<version>`, and nothing that names a person, a household or an address.
- **Alternatives:** (1) **A project address** in every instance's User-Agent (`Gramstock/<version> (<contact>)`, the form Open Food Facts asks for): it can reach the project about a misbehaving instance, but it needs an address the project doesn't yet have and puts one maintainer's contact in every install. (2) **A contact the instance's owner sets,** empty by default: more to build, document and keep working for a field that most installs would leave empty.
- **Why:** an instance sends the barcode and nothing else, so nothing about the people using it leaves their server, and a generic client name is what the project's rules ask for when a service asks automated clients for contact details. The lookup is made once per barcode and queued under Open Food Facts' 15 reads a minute per IP address, so an instance can't plausibly overload it; the contact is for reaching the owner of a client that does.
- **Given up:** Open Food Facts can't write to the owner of an instance that misbehaves, and may block its address instead. If Open Food Facts asks for a contact, add the owner-set setting (alternative 2).
- **Affects:** D3, `sources/open-food-facts/`.

## 2026-12-22: A native phone app will be needed eventually
- **Decision:** Gramstock launches as a web app only, but a native phone app (J10) will be needed later, so that a household with no technical knowledge can connect a phone to its server without installing a certificate or changing a setting. It isn't built or designed yet; UI code keeps what a native app could reuse apart from web-only components, as the [Next.js decision](architecture.md#2026-12-20-the-reference-web-app-uses-nextjs-with-server-side-rendering-and-tanstack-query) already asks.
- **Alternatives:** the web app forever ("no native app needed", the earlier principle), with a domain or Tailscale for households that can't face the certificate step; building the native app now, before the web app has been used.
- **Why:** even the one-time step of trusting the local certificate ([the HTTPS decision](#2026-12-22-phones-reach-gramstock-over-https-with-a-local-certificate-by-default)) is too scary for non-technical people. An app can choose for itself which certificate it trusts for one server, for example by pairing with a QR code that carries the server's certificate fingerprint, so the phone's own settings never change. That way of pairing is a possibility, not a choice; whether it fits the iOS and Android app store rules is *unverified*.
- **Given up:** a second client to build, distribute (app stores or installing the app by hand) and keep in step with the API, for one maintainer. Until it exists, households that can't trust a certificate need someone to set up a domain or Tailscale for them, or can't use the camera.
- **Affects:** J10, J9, D1; PRD principles ("A desktop-first web app, a phone app later") and section 7 (native apps stay out at launch only).

## 2026-12-22: Phones reach Gramstock over HTTPS with a local certificate by default
- **Decision:** the default install puts **Caddy** (Apache-2.0; v2.11.9 checked 2026-12-22, pinned when the install is built) in front of the web app with its own local certificate authority (`tls internal`). Over plain HTTP the server shows only a **setup page**: the certificate to download, a QR code for the `https://` address, and short Android and iPhone steps to trust it; everything else redirects to HTTPS (J9). Gramstock's own processes stay plain HTTP and handle no certificates; the host listens on 127.0.0.1 behind the web app. The self-hosting docs describe two upgrades that need no step on each phone: **a domain the household owns** with a Let's Encrypt certificate through its DNS provider's API, and **Tailscale**, which also works away from home. Anyone who already runs a reverse proxy points it at the web app.
- **Alternatives:** (1) **A domain and Let's Encrypt as the default:** nothing to do on the phones, but it needs a bought domain, a DNS provider with an API, a token and a Caddy build with that provider's plugin, and some routers and DNS filters refuse a public name that points at a private address (DNS rebinding protection; *unverified* for any given router). (2) **Tailscale as the default:** real certificates, but an outside account and an app on every phone. (3) **Plain HTTP**, with Chrome's developer flag `unsafely-treat-insecure-origin-as-secure` set on each phone: no certificate, but a developer setting every member has to find, and Safari has no such flag. (4) **Grocy's app or a separate scanner app**, which avoid the browser's rule ([scanning is built into the web app](#2026-12-22-scanning-is-built-into-the-web-app-not-borrowed-from-the-grocy-app-or-a-small-scanner-app)).
- **Why:** the camera works only on a secure origin (the browser's rule; `localhost` is the only exception), and HTTPS is needed anyway: Chrome installs a web app only over HTTPS, the daily reminder (D14) needs a service worker, and passwords arrive with sign-in (A1). Not every self-hoster owns a domain, and the [host](../personas/generic/host.md) expects an install that opens in under 10 minutes with few moving parts (goal 8, J3), so the default must need nothing bought or signed up for. A local certificate authority needs nothing outside the house, and the setup page turns its one hard step into a normal settings action instead of a developer flag. Principle: **the default install needs no account and no purchase; anything that removes a step but costs one is a documented upgrade.**
- **Given up:** every phone has to trust the certificate once, including each new member's; Android then shows a "network may be monitored" notice, which can look alarming; it works only on the home network unless the household adds Tailscale or similar. Whether Chrome on current Android trusts a certificate authority a person installs is *unverified* until it is tried on a real phone ([ERD section 11](../erd.md#toolchain)). Even this one step is too much for non-technical households ([a native app will be needed eventually](#2026-12-22-a-native-phone-app-will-be-needed-eventually)).
- **Affects:** J3, J9, D1, D2, A1, D14; [erd.md](../erd.md) section 11.

## 2026-12-22: Scanning is built into the web app, not borrowed from the Grocy app or a small scanner app
- **Decision:** camera scanning (D1, D2) is a screen of Gramstock's web app, using the browser's built-in barcode detection where it has one and zxing-wasm where it doesn't. It is built in two steps: first known barcodes and the date entry (unknown ones open the food form with the barcode filled in), then the Open Food Facts lookup (D3).
- **Alternatives:** (1) **A Grocy-app bridge:** imitate the part of Grocy's API that the [Grocy Android app](https://github.com/patzly/grocy-android) (GPL-3.0) uses, so its scanner talks to Gramstock. The maintainer has used that app over HTTP on the home network. Its purchase screen alone needs about 15 to 20 of Grocy's endpoints (`/system/info` with a Grocy version from 3.2.0 to 4.0.0, `/objects/` for products, barcodes, quantity units, conversions, stores and locations, then `/stock/products/{id}/add`), with Grocy's whole-number IDs, units and locations faked over Gramstock's model (checked in the app's `GrocyApi.java`, `VersionUtil.java` and `PurchaseViewModel.java`, 2026-12-22). (2) **A small native Android app** that only scans and sends barcodes.
- **Why:** the bridge breaks "no compatibility with Grocy/Tandoor APIs" (PRD section 7), shapes Gramstock around an app it doesn't control (an app update can break it), and is thrown away once scanning exists. A scanner app is a second toolchain for one maintainer, and "only send the barcode" isn't enough: a scan-in needs a date, a loose product an amount, an unknown barcode the food form, so it needs real screens; it too would be thrown away. The web scanner has to be built anyway. Principle for the next similar question: **prefer the work that stays over a shortcut that is thrown away**, even when the shortcut is a little faster to try.
- **Given up:** scanning needs HTTPS on the phone (see [the local certificate decision](#2026-12-22-phones-reach-gramstock-over-https-with-a-local-certificate-by-default)), where the Grocy app worked over plain HTTP; and a scanner as polished as the Grocy app's isn't guaranteed until the web one is tried on real phones.
- **Affects:** D1, D2, D3, D8; PRD section 7 (Grocy API compatibility and native apps stay out at launch).

## 2026-12-21: Later requirements stay, but are re-checked before they're built
- **Decision:** every **L** requirement is kept, and marked "re-check before building": before its implementation starts, the product owner confirms it's still wanted.
- **Alternatives:** cut the later requirements that look least likely to be wanted (the AI helpers in K, offline use J7, the target helper I4 and others were proposed); keep them as plain "later" items that would be built as written.
- **Why:** they record ideas worth keeping, but many were written before anyone used Gramstock; whether they're still wanted is best judged when the time comes, with real use behind it.
- **Given up:** the requirement list stays longer than what will be built, and each later item costs a question before work starts.
- **Affects:** every L requirement; [contributing/docs.md](../contributing/docs.md#requirements); PRD section 5.

## 2026-12-21: Hosting for other households isn't a goal
- **Decision:** Gramstock is built for a household that self-hosts it. Hosting it for other households, whether by the author, a friend or a paid provider, is out of scope, along with the goal that a provider can set up an instance per household (goal 8).
- **Alternatives:** keep provider hosting as a goal, so the docs and the design keep a provider in mind (the earlier goal 8, the host persona and "No hosted service at launch").
- **Why:** it's far enough away that Gramstock may never get there, and whether anyone wants it should be learned from real households first. Designing for it now would add work for a user who may not exist.
- **Given up:** households that can't self-host can't use Gramstock, and nothing is shaped to make a hosted offer easier later. If one is wanted, it's a new decision.
- **Affects:** PRD goal 8 and section 7; A6's reasoning; the [host](../personas/generic/host.md) and [Jamie](../personas/named/jamie.md) personas; README; [erd.md](../erd.md) section 12 wording. Extends "No hosted service at launch" below. "Open source; money only from convenience" in [licensing-and-reuse.md](licensing-and-reuse.md) still names hosting as a possible convenience; that stays a possibility, not a goal.

## 2026-12-21: Passwords only: no magic links, no external sign-in
- **Decision:** people log in with a username and a password (A1). Magic links and signing in with Google or another OIDC provider (A10) are removed.
- **Alternatives:** keep magic links at launch and external sign-in for later, as the earlier A1 and A10 had them.
- **Why:** to keep Gramstock focused and avoid building more than one household needs. One sign-in method is also less to build, test and secure, and magic links would need the host to set up outgoing email before anyone could log in.
- **Given up:** everyone has one more password to remember, and a self-hoster who already runs an OIDC provider can't use it.
- **Affects:** A1, A10 (removed), L1; [A's ERD](../features/a-accounts-and-households/erd.md) (`identity_credential`); [erd.md](../erd.md) section 12.

## 2026-12-21: No sign-up setting and no household purge; joining is by invitation only
- **Decision:** with one household per instance, the multi-household leftovers go: the sign-up setting (A7: open, invite-only or closed) is removed and joining is only by invitation (A2); the admin's archive and purge of a household, and its purge workflow, are removed; the export (J4) is the household's data, and the host backs up the whole instance; contributing shelf-life overrides (C10) goes to the project's table only, since an instance-wide table would just be the household's own overrides; the person named Kim, who ran a second instance for a parent, is removed from the personas.
- **Alternatives:** keep A7 with "open" removed (invite-only or closed); keep archive and purge for a household that wants to start again.
- **Why:** each of these only made sense with several households in one instance. Open sign-up on a one-household instance would let a stranger into the household. A household that wants to start again can install a fresh instance. Someone who looks after a second household isn't a core user: the case can be explained in user documentation, not built around.
- **Given up:** a host can't close an instance to everyone, short of not inviting anyone; there's no in-app way to wipe a household and keep the instance.
- **Affects:** A2, A7 (removed), C10, J4, K; [A's ERD](../features/a-accounts-and-households/erd.md) (`identity_instance.signup_mode`, `identity_household.archived_at`, the archived event, purging); [J's ERD](../features/j-onboarding-and-hosting/erd.md) (`purge_household`); [erd.md](../erd.md) section 12; [personas](../personas/README.md). Settles the "not decided" part of "One household per instance" below.

## 2026-12-21: One household per instance
- **Decision:** an instance holds one household. A second household runs its own instance. A person can't belong to several households, and the app has no household switcher, household list or admin that removes households. The reasoning is in [A's requirements](../features/a-accounts-and-households/prd.md#one-household-per-instance).
- **Alternatives:** many households per instance with admin controls (the earlier A6 and A7), so a hosting provider could run one server for many customers; letting one person belong to several households (A9).
- **Why:** each household is expected to have its own app and database, whether self-hosted or set up by a provider, and few people to want several households on one account. Each of those cases has a cheaper answer in a second instance, and keeping many households apart is where a mistake costs the most (nutrition data may be health data). Principle for the next similar question: **don't build something to run many customers in one place until someone hosts for others**; one instance per customer household is the default.
- **Given up:** a provider can't share one server and one database between customers, so each household costs a deployment. Someone in two households needs two logins.
- **Settled later:** the sign-up setting (A7) and the archive and purge of a household were removed (see the entry above).
- **Affects:** A2, A6, A7, A9 (removed), J; PRD sections 2, 3 and 7; [erd.md](../erd.md) section 6.

## 2026-12-19: No custom fields or custom entities
- **Decision:** Gramstock has no generic user-defined fields or entities. Every field has a stated meaning and a feature that uses it.
- **Alternatives:** Grocy's userfields and userentities; a free-form key–value list per food.
- **Why:** a Grocy pain point: the UI didn't make clear what userfields and userentities were for. Data with no defined meaning can't drive stock, recipes or nutrition, and makes the app harder to learn. Extending Gramstock is done with a new module that points at foods by ID (ERD section 10).
- **Given up:** households can't record ad-hoc data (a store, a price, a note) without a code change.
- **Affects:** PRD principles and section 7.

## 2026-12-19: Phone camera only at launch
- **Decision:** scanning is done with the phone camera only, in the web app or in a scanner app that sends what it reads ([D17](stock.md#2026-12-24-a-scanner-app-can-send-scans-and-the-host-acts-on-them-in-the-mode-chosen-last)). Bluetooth/USB scanners and a kitchen kiosk stay out of scope at launch.
- **Alternatives:** support a keyboard-style Bluetooth scanner on a shared kitchen tablet (the author's current plan for their household, so a partner can scan items out without an app).
- **Why:** phone only to start, fewer features first.
- **Given up:** members who won't use the app on their phone can't scan packages out, and scan-outs are what correct stock drift (D8). Expect more drift in households where only one person scans.
- **Affects:** D1, D8, PRD section 7.

## 2026-12-19: Non-food items stay out
- **Decision:** Gramstock tracks food only. The author's household stops tracking non-food items rather than keeping Grocy for them.
- **Alternatives:** products with no nutrition measured in pieces; a separate non-food module.
- **Why:** everything in Gramstock is grams or millilitres with nutrition, shelf life and food groups; non-food items fit none of that and would bend the food list.
- **Given up:** foil, cleaning products, toiletries and medicine (in the author's Grocy today) aren't tracked anywhere; running out of them is noticed the old way.
- **Affects:** PRD goal 1 and section 7.

## 2026-12-19: Worldwide from the start: languages and regions are must-haves
- **Decision:** translation, locale formats and regional differences are part of the launch (section L), not a later add-on. Translations (formerly J6, "later") are now L1, a must-have. Every contract carries codes instead of sentences, every string is a typed message, and CI runs the UI in a pseudo-locale and a right-to-left pseudo-locale.
- **Alternatives:** English only at launch with translations later (the earlier plan); translate screens but leave regional data (labels, week start, energy units) for later.
- **Why:** Gramstock is meant for people all over the world. Adding languages later means revisiting every screen, message and API error, and contracts that send English sentences would need breaking changes. Regional data matters as much as words: a carbohydrate value from a US label and one from an EU label mean different things.
- **Given up:** more work before launch on every screen (no inline text, message files for each module, extra test runs), and a dependency on a message-compiling tool.
- **Affects:** L (all), J1, J5, J6, A, B7, C3, F1, I1, the ERD overview (sections 1, 6, 11, 12, 13).

## 2026-12-19: Launch in English and Dutch
- **Decision:** the first release ships two complete languages, English and Dutch.
- **Alternatives:** English only, with the translation machinery built but unused; more languages at launch.
- **Why:** a second language proves the machinery in real use (untranslated strings, longer words, decimal commas, a Monday week). Dutch fits the author's household, which buys Dutch-labelled products.
- **Given up:** every string is written twice before launch.
- **Affects:** L1, goal 7.

## 2026-12-19: Metric everywhere, also for international users
- **Decision:** going worldwide doesn't bring imperial units back: every country uses g, kg, ml and L.
- **Alternatives:** imperial display and entry for the US (and cups and ounces in recipes).
- **Why:** follows the earlier "metric only" choice (J5), which applies worldwide, US households included. Weights are the core of the app (stock, finished weights, portions), and one unit system keeps every calculation and contract simple.
- **Given up:** US households must weigh in grams and convert cup-based recipes, which will put some of them off.
- **Affects:** J5, L, PRD section 7.

## 2026-12-19: No hosted service at launch (extended by [Hosting for other households isn't a goal](#2026-12-21-hosting-for-other-households-isnt-a-goal))
- **Decision:** the author doesn't run a hosted service at launch. If one is offered, it runs one instance per household (see "One household per instance" above), and the question is decided after the author's household and a few test households have used Gramstock.
- **Alternatives:** a hosted service at launch; a free, invite-only hosted trial without billing.
- **Why:** "fewer features first": all effort goes into the app itself, with no servers to run, no support duty and no billing. A hosted service would store other households' nutrition targets and eating records (and later body weight), which may count as health data under UK/EU GDPR, with stricter rules; that needs checking before offering hosting.
- **Given up:** no income at launch, and households that can't self-host can't use Gramstock yet.
- **Affects:** PRD sections 7 and 8; J.

## 2026-12-19: Strict, and loud about errors
- **Decision:** a product principle: when something is ambiguous or inconsistent, refuse it and say exactly why rather than guess or quietly work around it. When in doubt, start with fewer features and stricter rules and widen them when real use shows the need.
- **Alternative:** be forgiving: accept inconsistent input and handle it with hidden rules.
- **Why:** it's easier to add than to take away.
- **Given up:** users sometimes meet a refusal where a forgiving app would have carried on, and some features arrive later than they could have.
- **Affects:** all features; PRD section 4.

## 2026-12-19: Named Gramstock
- **Decision:** the app is called **Gramstock**: stock kept in grams, with a pun on soup stock. It replaces the working name "Vittles".
- **Alternatives:** Vittles (also a well-known London food newsletter); Demeter (a food certification mark since 1928, printed on real packaging, so confusing in a food app); Provender, Gramfare, Grampot (all clear); Tare, Grammage, Gramwise (already used by kitchen or nutrition tools, or close to one).
- **Why:** focusing on metric food gives the name a clear idea, and Gramstock says the core of the app in one word. No app by that name was found (2026-12-19).
- **Given up:** "gram" is common in cannabis apps and Instagram-style names, and Gramstock sounds less warm than Gramfare. The search was only for existing apps; a trademark check is still needed before a public release.
- **Affects:** all docs.

## By 2026-12-19: The plan is the record (setting a day up by logging is superseded by [one page to log a meal](recipes.md#2026-12-29-logging-a-meal-is-one-page-and-stock-changes-when-it-is-saved))
- **Decision:** what was planned, with each person's portions, is the nutrition history. No separate food diary: a meal that wasn't planned is logged into today's plan as late planning (F15), so it is counted like any planned meal.
- **Alternative:** a diary of what was actually eaten, beside the plan; or leaving unplanned eating uncounted.
- **Why:** one record instead of two, and no daily logging chore for meals that were planned. Logging a meal is the same act as planning one, done on the day, whether to set the day at its start or to add a snack that happened.
- **Given up:** eating that nobody logs isn't counted. A logged meal has the plan's shape (a slot, a dish, who eats), so a quick "a handful of nuts" is still a meal in a slot.
- **Affects:** F10, F15, section 7.

## By 2026-12-19: AI only suggests
- **Decision:** AI helpers are optional, off by default, and never change stock, plans or recipes without the user confirming. Every feature works without AI.
- **Alternative:** let AI act directly (e.g. plan the week, fix stock).
- **Why:** the core stays deterministic and predictable, and households that don't want AI lose nothing.
- **Given up:** helpers that save the most effort by acting on their own.
- **Affects:** all of K.
