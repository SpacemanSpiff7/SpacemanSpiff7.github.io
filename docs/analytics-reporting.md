# Reading the site's analytics

What each number in Google Analytics (property `G-P9G5CS83DZ`) means, how to get it
out, and what it cannot tell you. Update this file whenever an event is added, renamed
or removed.

There are two sources. Sections 1 to 6 describe Google Analytics, which only sees
visitors who accept the banner. Section 7 describes the site's own play counter, which
keeps plain totals of play in The SL Cut without cookies and reaches most visitors.

## 1. Who is counted (Google Analytics)

Only visitors who have accepted the cookie banner, on this visit or an earlier one.
Until a visitor accepts, the Google tag is not on the page at all, so nothing is sent
to Google.

- A visitor who clicks Reject, ignores the banner, or whose browser sends Global Privacy
  Control is never counted, and Google does not estimate them. Google's own wording for
  this setup: "When tags are blocked due to consent choices, no data is collected", and
  you "will not get modeled data in your Google Analytics property to fill in the gaps".
- So **every number is a floor**: "at least this many". The real audience is larger by
  an amount Analytics cannot see. Ad blockers lower it further.
- A "user" is a browser holding the Analytics cookie, not a person. The same person on a
  phone and a laptop is two users; someone who clears cookies, or who withdraws consent
  and accepts again later, comes back as a new user.
- Your own visits count like anyone else's once you accept. A test you run yourself is a
  test, not audience growth. Use a private window and reject, or note the date and
  discount it.

## 2. Play in The SL Cut

A page view of `/sl-cut/` only says the page was opened. These three events say that
somebody actually played.

| Event name | It means | Parameter | Counted at most |
|---|---|---|---|
| `slcut_new_game` | The player entered play for the first time in this page load, and it was a fresh game: they pressed New game on the title (or had no usable save). | none | once per page load |
| `slcut_resume_game` | The player entered play for the first time in this page load by continuing a saved game from the title. | none | once per page load |
| `slcut_mission_complete` | The game recorded a story mission as completed: the moment the reward is paid. | `mission_id`: the mission's id in the game (`delicate`, then `dirty-money`) | once per mission per page load |

Exactly one of the two start events can occur in a page load, never both.

### Status: live since 2026-12-22

Counting needs two halves. Both went out in one push, and the Pages deploy for it
finished on 2026-12-22 at 10:10 Mountain time (17:10 UTC):

1. this website's `js/analytics.js` (the listener), commit `e560663`, and
2. a build of the game that contains `src/play-signals.js`, first staged into
   `sl-cut/` as build `503cc1e` (commit `8568c28`).

There are no play events before then. Earlier dates show page views of `/sl-cut/`
only, which is what a test on the live site on 2026-12-21 showed, so do not compare
play across that boundary. If a later game build ever drops `src/play-signals.js`, the
play events stop and page views carry on: a week with page views and zero starts is
more likely a broken build than an audience that stopped playing.

### How the game tells the page

The game measures nothing and stores nothing. It dispatches one event on the window,
`slcut:play`, whose detail is `{kind:'new'}`, `{kind:'resume'}` or
`{kind:'mission', mission:'<id>'}`. The website's consent module listens and decides
whether to count it. From that event it reads the kind and a mission id that looks like
an id (lower-case letters, digits and single hyphens, 40 characters at most); anything
else the event carries is ignored, so no name, position, money, timing or save content
can leave the page from here, to Google or to the site's own counter.

### Exactly what is and is not counted

- **Loading the page, or sitting on the title screen, is not play.** Neither sends a
  play event, with or without a saved game.
- **One start per page load.** Starting over, or "Load last save" from the pause menu,
  later in the same page load sends nothing more. A reload and a new start is a new
  page load and counts again.
- **A mission counts when it completes**, not when it is started, failed or retried, and
  not for the steps after the reward. Loading a save in which a mission is already done
  sends nothing. The game refuses to complete the same mission twice in one save.
- **Consent decides everything Google sees.** (The site's own counter follows the rules
  in section 7.) Accepted before playing: counted as it happens. Banner
  still open: the play is held in the page's memory and sent only if the visitor then
  accepts, on this page or in another tab of the site; Reject discards it and a later
  change of mind does not bring it back.
  Rejected, withdrawn or Global Privacy Control: never sent. After a withdrawal,
  counting resumes only for what happens after the visitor accepts again.
- **Not measured at all:** time played, distance, where in the city, money, choices,
  failures, side work, and anything in the save.

### Edge cases worth knowing

- The once-per-page-load rule does not depend on consent. A start or a mission that
  happens while consent is refused uses up its one count for that page load: if the
  visitor accepts later without reloading, it is not sent afterwards, and neither is a
  later Start over or Load last save. A mission can therefore appear without a start,
  or a start without its missions, for a visitor who changed their answer mid-game.
- Play is held only while the banner has never been answered in this page load. A
  banner reopened from Cookie settings after a refusal holds nothing: play during it is
  dropped even if the visitor then accepts.
- If a visitor clears the site's stored data in another tab while a game tab is open,
  the open tab keeps counting until it is reloaded, when the banner asks again.
- A player who finishes a mission, starts a new game after a reload and finishes it
  again is counted twice in Event count. Use Total users to count people.

## 3. Getting the numbers out of GA4

- **Realtime** (Reports > Realtime) covers the last 30 minutes and has a card "Event
  count by Event name". Use it to check your own test: open `/sl-cut/`, accept, press
  New game, and `slcut_new_game` should be listed within a few minutes. Google's help
  page does not promise that parameter values (which mission) are shown there.
- **Events report**: Reports > Engagement > Events. One row per event name, with Event
  count ("how many times") and Total users ("how many browsers"). This is the place to
  read the three play events. Google says this report can lag by up to 24 hours and
  that processing can take 24 to 48 hours, so yesterday's numbers may still move.
- **Per mission**: `mission_id` is a custom parameter and appears in reports only after
  it is registered once. In Admin, under Data display, click Custom definitions, open
  the Custom dimensions tab, click Create custom dimensions, and fill in: Dimension name
  `Mission`, Scope `Event`, Event parameter `mission_id`. Save. Scope and parameter
  cannot be changed afterwards. Google says to allow 24 to 48 hours, and does not say
  that a new dimension covers events collected before it was created, so register it
  before the numbers matter.
- **A play table**: Explore > blank exploration > Free-form. Add the dimensions Event
  name and Mission, and the metrics Event count and Total users. Put the dimensions in
  Rows and the metrics in Values, then filter Event name to the ones beginning
  `slcut_`. Explorations only reach back as far as the data-retention setting, which
  defaults to 2 months (Admin > Data collection and modification > Data retention; 14
  months is the longest for a standard property). Standard reports are not affected.
- **The weekly email**: the scheduled Reports snapshot shows a card of event names, and
  the play events will appear there once they occur. A card shows only its top rows, so
  on a busy week they can be pushed off by `page_view`, `scroll` and the rest; Google
  does not document how many rows a scheduled PDF includes. For a dependable weekly play
  number, also schedule the Events report (open it, Share this report > Schedule Email;
  weekly; PDF or CSV). A schedule runs for 1 to 12 months and then stops: renew it.
  Realtime cannot be scheduled, and the snapshot has no per-mission breakdown.

### Three numbers to read each week

Read them from the Events report for the same date range.

- **People who played**: Total users of `slcut_new_game` and of `slcut_resume_game`.
  Do not add the two: someone who starts on Monday and continues on Tuesday is in both.
- **Page loads that turned into play**: Event count of `slcut_new_game` plus
  `slcut_resume_game`, compared with Views of `/sl-cut/` (Reports > Engagement > Pages
  and screens). At most one start is counted per page load, so this ratio cannot exceed
  1, apart from the timing noise of a period boundary.
- **How far people get**: Total users of `slcut_mission_complete` for each Mission,
  against Total users of `slcut_new_game`. Players who started before the period and
  finished in it make this approximate over short ranges.

## 4. Approximate geography

Country, region and city come from the visitor's IP address at the moment of the hit.
Google describes this as "coarse geo-location data" and states that Analytics "does not
log or store IP addresses". Google does not publish how accurate City is.

- Read City as "roughly where this internet connection appears to be". Mobile carriers,
  office networks and VPNs routinely place a visitor in a different city.
- City is never who somebody is. Do not attach a row to a person, a household or an
  employer, however few rows there are.
- With few users, Analytics may withhold rows ("thresholding"); the data-quality icon at
  the top of a report says when it has. Thresholds cannot be adjusted.
- City can be switched off per region in Admin > Data collection and modification >
  Data collection ("Granular location and device data collection").

## 5. The rest of the site's events

Every event below is sent by the site's own code through `sa()` in `js/analytics.js`,
only with consent, and at most once per 500 ms per event name. Audited on 2026-12-23:
none of them sends text a visitor typed, a file name, a position or a coordinate.
Values are fixed labels, ids and titles from the site's own data, or numbers.

| Event | Page | Fires when | Sends |
|---|---|---|---|
| `nav_click` | Homepage | A nav link, the logo or a subnav link scrolls to a section | `link_target` (section id), `nav_type` (`main`, `logo`, `subnav`) |
| `section_visible` | Homepage | A different section has been the active one for 500 ms | `section_id`, `section_type`, `section_index` |
| `featured_click` | Homepage | Any link inside a featured project is clicked | `project_id`, `action_type` (`primary`, `secondary`), `action_url` (the link's address) |
| `project_card_click` | Homepage | Any link inside a workbench card is clicked | `project_id` (the card's title), `action_url` |
| `contact_click` | Homepage | A link in the contact list is clicked | `link_type` (`email`, `github`, `linkedin`, `instagram`, `other`); never the address |
| `progress_dot_click` | Homepage | A progress dot is clicked | `target_section` |
| `back_to_top` | Homepage | The Top button is clicked | nothing |
| `panel_toggle` | Homepage | The controls panel is opened or closed | `panel_state` (`open`, `closed`) |
| `panel_reset` | Homepage | Reset in the controls panel | nothing |
| `rainbow_activate` | Homepage | The colour slider is held at maximum until rainbow mode starts | nothing |
| `game_start` | Running Game | A run starts or restarts | nothing |
| `game_over` | Running Game | A run ends | `score` |
| `level_start` | Traffic Therapy | A level begins | `level_id`, `level_number` (always 0: use `level_id`) |
| `level_end` | Traffic Therapy | The player wins a level (a loss sends nothing) | `level_id`, `level_number` (always 0), `star_rating`, `move_count`, `success` (always true) |
| `level_reset` | Traffic Therapy | Reset inside a level | `level_id`, `move_count` (always 0) |
| `board_create` | Fake Jira | A board is added | nothing |
| `ticket_create` | Fake Jira | A ticket is created | `status` (the column) |
| `ticket_move` | Fake Jira | A ticket is dragged to another column | `from_column`, `to_column` |
| `board_export` | Fake Jira | The project is exported | `ticket_count`; not the title or file name |
| `board_import` | Fake Jira | Tickets, a project or boards are imported | `import_mode` (`add_to_board`, `new_project`, `add_boards`) |
| `month_navigate` | Seasonal produce | A month is chosen on the ring or with an arrow | `month_name` (a number 1 to 12, despite the name), `method` (`ring`, `arrow`) |
| `produce_select` | Seasonal produce | A produce row is clicked | `produce_name` (the item's id in the site's data), `category` (always empty) |
| `filter_toggle` | Seasonal produce | The filter panel is opened or closed | `filter_type` (`accordion`), `filter_value` (`open`, `closed`) |
| `search_perform` | Shopping research | The form is submitted and valid | `query_length` (a number of characters; the text itself is not sent) |
| `preset_change` | Monte Carlo | The preset dropdown changes | `preset_name` (one of a fixed list) |
| `sim_start` | Monte Carlo | Start is clicked | `particle_count` |
| `collision_select` | LA collisions | A collision point is clicked on the map | `collision_type` (a category); no coordinate or report number |
| `filter_apply` | LA collisions | The filter reset button is clicked | `filter_type` (`reset`), `filter_value` (`all`). Despite the name, only resets are recorded |
| `shape_export` | Spine editor | The copy button is clicked | nothing; the exported shape is not sent |

The two Seasonal produce pages `privacy-policy.html` and `support.html` do not load the
analytics module, so they are never counted. Traffic Therapy keeps level progress in a
first-party cookie, `tt_progress`; it is not analytics and is sent nowhere.

Analytics also records, by itself, `page_view`, `session_start`, `first_visit`,
`user_engagement`, `scroll` (90 percent of a page), and `click` for links that leave
the site. These are Google's "enhanced measurement" events, not code in this
repository; they are switched on and off in the data stream's settings in Admin.

**A click is not an install.** `featured_click`, `project_card_click`, `contact_click`
and Google's own `click` record that a link was pressed. Two links go to the App Store
(CurlBro and Airlock); a click on one shows up as `featured_click` or
`project_card_click` whose `action_url` begins `https://apps.apple.com/`. Nothing on
this site can see whether an app was installed, a purchase made or a message sent
afterwards. Report them as App Store link clicks. Reading `action_url` in a report
needs a custom dimension, registered the same way as `mission_id` in section 3.

CurlBro (`/curlbro/`) is a separate app with its own Google tag and its own consent
banner. It reports to the same property, but none of the rules in this file describe
it.

## 6. Checking after a deploy

1. In a private window open `https://simonelongo.com/sl-cut/` and click Accept.
2. Wait on the title screen: Realtime should show `page_view` and no `slcut_` event.
3. Press New game: `slcut_new_game` appears once.
4. Reload, press Continue: `slcut_resume_game` appears once.
5. Finish the first mission: `slcut_mission_complete` appears once.
6. In another private window click Reject and play: nothing new appears.

For the site's own counter, open the browser's developer tools on the Network tab
first, in a private window, and leave the banner unanswered:

1. Wait on the title screen: there is no request to `/count`.
2. Press New game: one `POST /count` appears. Status 204 means counted. Status 202
   means deliberately not counted, which is what an opt-in region returns until the
   visitor accepts.
3. Click Reject, then keep playing through a mission: no further request to `/count`.
4. `npm run report` in `play-counter/` shows the new game in today's UTC date.

Note the date of the test so it is not mistaken for visitors. A test adds to the
counter's totals for good: it has no way to tell your play from anyone else's.

Automated checks of the same paths: `node --test scripts/test-analytics-consent.mjs`
and `node --test play-counter/tests/*.test.js` here, and `tests/play-signals.test.mjs`
and `tests/browser/play-signals.test.mjs` in the game project.

## 7. The site's own play counter

Google Analytics misses every visitor who rejects or ignores the banner. The play
counter is a second, independent count of the same three play signals from section 2,
kept by a small Cloudflare Worker on this domain (`play-counter/`, answering
`POST https://simonelongo.com/count`). It uses no cookie and no visitor id.

### Status: check before trusting a number

The counter was built on 2026-12-24 and had not been deployed when this was written.
It counts only once two things are live: the Worker, and a site build whose
`js/analytics.js` sends to it. To see whether the Worker is live, run
`curl -s -o /dev/null -w '%{http_code}' -X POST https://simonelongo.com/count`.
It prints 403 when the Worker answers (it refuses a request that does not come from the
site's own pages) and 405 while only the static site is there. There are no totals
before the day both went live; the earliest `day` in the report is that day.

### Who is counted

- **Outside the opt-in regions:** every visitor who plays, including visitors who never
  answer the banner. The exceptions are a visitor who clicked Reject, and a browser that
  sends Global Privacy Control: neither sends the counter anything.
- **Inside the opt-in regions:** only visitors who have accepted the banner. Play that
  happens before they accept is counted at the moment they accept, and dropped if they
  reject. The opt-in regions are the EU, Iceland, Liechtenstein, Norway and the UK,
  plus eleven territories that have a country code of their own (Åland, French Guiana,
  Guadeloupe, Martinique, Réunion, Mayotte, Saint Martin, Gibraltar, Jersey, Guernsey
  and the Isle of Man), and any visitor whose country Cloudflare cannot tell. Other
  overseas territories of EU countries are not on the list. The codes are in
  `play-counter/README.md`.
- **A refusal stops it from that moment.** Outside the opt-in regions a visitor can
  start playing, be counted, and only then click Reject. That play stays in the total:
  it carries nothing that identifies them, so it cannot be found or removed. The
  banner says so: Reject "stops counting your game plays from then on".
- **Only on the live site.** A copy of the page on any other host sends nothing.
- The same once-per-page-load rules as section 2 apply: one start, each mission once.

### What it keeps

One running total per day, event, mission and country, for example
"2026-12-23, new game, US: 14". Nothing else is written down:

- not the IP address, browser, referrer or any cookie,
- no visitor, session or device id,
- no time of day, and no place finer than the country.

Cloudflare's rate limiter sees the visitor's address for up to a minute to stop one
visitor flooding the counter. The Worker hands it over and keeps no copy, and its logs
are switched off.

### Reading it

In `play-counter/`, run `npm run report`. It prints weekly totals (weeks start on
Monday) by event and mission for the last 8 weeks, then totals by country for the last
28 days. It needs the Cloudflare login that deployed the Worker.

- **These are plays, not people.** There is no "users" figure and there cannot be one
  without an identifier. `new` is the closest thing to "people who began playing"; a
  player who starts over after a reload is counted again. `resume` rises with every
  return visit.
- **Days are UTC.** An evening in Utah (after 5 pm in winter, 6 pm in summer) falls on
  the next day here. Google Analytics uses the property's time zone, so compare weeks,
  not days.
- **Country is approximate** in the same way as section 4, and `ZZ` means unknown. A
  row is never who somebody is, however small its number.

### Comparing it with Google Analytics

- Outside the opt-in regions the counter should be the larger number: it includes
  visitors who never accepted. Google's Event count divided by the counter's total for
  the same weeks is roughly the share of players who accepted.
- Inside the opt-in regions the two should be close.
- They will never match exactly. A browser extension can block Google and not the
  site's own address, or the reverse. A request that fails is not retried. The two
  use different day boundaries.

### Limits

- The address is public, so anyone can send it requests. It accepts only the three
  events and a well-formed mission id, only from this site's pages, in small requests
  at a limited rate. That stops accidents and casual meddling, not a determined person
  with a script. Treat the totals as close, not audited.
- It knows the game's story missions by id (`delicate`, `dirty-money`). Any other
  well-formed id is counted under one shared label, `(other)`, so made-up ids cannot
  fill the table or crowd out real ones. When the game gains a story mission, add its
  id to `MISSIONS` in `play-counter/src/counter.js` and deploy the Worker again. Until
  then its completions are in `(other)`: counted, but not told apart. Google
  Analytics is unaffected and keeps the real id.
- The rate limit is per address and per Cloudflare location. Many addresses, or one
  IPv6 network, can get past it.
- Nothing forces the Worker to be live before the page change. If the page goes out
  first, its requests fail quietly and that play is simply not in the counter.
- A visitor in an opt-in region who never answers the banner is invisible to both
  sources.
- This is the cautious reading of the rules, not legal advice.

## 8. Page views for everyone: Cloudflare Web Analytics

The domain is served through Cloudflare, which adds its own Web Analytics script
(`beacon.min.js`) to every page. This is separate from everything above, is not code
in this repository, and runs whatever a visitor answers on the banner. Read it in the
Cloudflare dashboard under Web Analytics.

- **What it gives you:** page views and visits by page, referrer, country, browser and
  device, plus loading times, for visitors Google never sees. It is the figure to set
  beside Google's page views of `/sl-cut/` to estimate how many visitors accept.
- **No cookies.** Cloudflare's wording: "We don't use any client-side state (like
  cookies or localStorage) for analytics purposes", and it does not track "by IP
  address, User Agent string, or any other immutable attributes". This is what the
  banner's "counts visits ... without cookies" refers to.
- **A visit is not a person.** Cloudflare counts a visit when a page view arrives from
  another site or a direct link. There is no user count.
- **No game events.** Asked whether it supports custom events, Cloudflare's FAQ says
  "Not yet". That is why the play counter in section 7 exists.
- **Not established** (checked against Cloudflare's docs on 2026-12-24):
  whether this zone's setting excludes visitors in the EU (the docs and Cloudflare's
  own blog disagree about the default, so look at Web Analytics > Manage site), and
  whether the script honours Global Privacy Control or Do Not Track (the docs do not
  say). The site's own banner cannot switch this script off.
