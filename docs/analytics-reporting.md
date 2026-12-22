# Reading the site's analytics

What each number in Google Analytics (property `G-P9G5CS83DZ`) means, how to get it
out, and what it cannot tell you. Update this file whenever an event is added, renamed
or removed.

## 1. Who is counted

Only visitors who click **Accept** on the cookie banner. Until then the Google tag is
not on the page at all, so nothing is sent.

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

### Status: not live yet

These events exist only in local, undeployed work. They need both halves published:

1. this website's `js/analytics.js` (the listener), and
2. a build of the game that contains `src/play-signals.js` (branch
   `analytics/play-signals` in the game project), staged into `sl-cut/`.

Either half can go out first; nothing is counted until both are live. Until then
Analytics shows page views of `/sl-cut/` and no play events, which is what a test on
the live site on 2026-12-21 showed.

### How the game tells the page

The game measures nothing and stores nothing. It dispatches one event on the window,
`slcut:play`, whose detail is `{kind:'new'}`, `{kind:'resume'}` or
`{kind:'mission', mission:'<id>'}`. The website's consent module listens and decides
whether to count it. From that event it reads the kind and a mission id that looks like
an id (lower-case letters, digits and single hyphens, 40 characters at most); anything
else the event carries is ignored, so no name, position, money, timing or save content
can reach Google from here.

### Exactly what is and is not counted

- **Loading the page, or sitting on the title screen, is not play.** Neither sends a
  play event, with or without a saved game.
- **One start per page load.** Starting over, or "Load last save" from the pause menu,
  later in the same page load sends nothing more. A reload and a new start is a new
  page load and counts again.
- **A mission counts when it completes**, not when it is started, failed or retried, and
  not for the steps after the reward. Loading a save in which a mission is already done
  sends nothing. The game refuses to complete the same mission twice in one save.
- **Consent decides everything.** Accepted before playing: counted as it happens. Banner
  still open: the play is held in the page's memory and sent only if the visitor then
  clicks Accept; Reject discards it and a later change of mind does not bring it back.
  Rejected, withdrawn or Global Privacy Control: never sent. After a withdrawal,
  counting resumes only for what happens after the visitor accepts again.
- **Not measured at all:** time played, distance, where in the city, money, choices,
  failures, side work, and anything in the save.

### Edge cases worth knowing

- The once-per-page-load rule does not depend on consent. If a mission completes while
  consent is refused and the visitor accepts later in the same page load, that mission
  is not sent afterwards. A mission can therefore appear without a start, or a start
  without its missions, for a visitor who changed their answer mid-game.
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

EXISTING_EVENTS_TABLE

Analytics also records, by itself, `page_view`, `session_start`, `first_visit`,
`user_engagement`, `scroll` (90 percent of a page), and `click` for links that leave
the site. These are Google's "enhanced measurement" events, not code in this
repository; they are switched on and off in the data stream's settings in Admin.

**A click is not an install.** `featured_click`, `project_card_click`, `contact_click`
and Google's own `click` record that a link was pressed. Nothing on this site can see
whether an app was installed, a purchase made or a message sent afterwards. Report
them as clicks.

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

Note the date of the test so it is not mistaken for visitors.

Automated checks of the same paths: `node --test scripts/test-analytics-consent.mjs`
here, and `tests/play-signals.test.mjs` and `tests/browser/play-signals.test.mjs` in the
game project.
