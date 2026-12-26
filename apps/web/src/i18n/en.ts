/**
 * English master dictionary for the landing page. Its shape and `{placeholders}` define the
 * contract every other language must satisfy (`Messages<typeof en>`, checked at build time).
 * Legal strings support a tiny markup rendered by lib/rich-text.ts: **bold**, `code`, [text](href).
 */
export const en = {
  meta: {
    title: 'TapLens — Free Magic match tracker, compatible with endstep.cc',
    description:
      'Free Magic: The Gathering match tracker for Chrome, Edge and Brave, compatible with endstep.cc. In-game overlay with draw odds, the opponent’s cards and archetype, and your sideboard memory.',
    ogAlt: 'TapLens overlay with opponent archetype and draw probabilities',
  },
  /**
   * Same copy once the Firefox add-on is live on AMO (lib/availability.ts › FIREFOX_ADDON); until then
   * hero.trust and the FAQ name it as coming soon. Safari is said to be unsupported in both.
   */
  firefox: {
    description:
      'Free Magic: The Gathering match tracker for Chrome, Edge, Brave and Firefox, compatible with endstep.cc. In-game overlay with draw odds, the opponent’s cards and archetype, and your sideboard memory.',
    trust: 'Chrome · Edge · Brave · Firefox',
    installFrom: 'Install from',
    chromeStore: 'Chrome Web Store',
    firefoxStore: 'Firefox Add-ons',
    faqBrowsers:
      'Chrome, Microsoft Edge, Brave and other Chromium-based browsers that support Manifest V3 extensions, plus Firefox 142 or later. Safari is not supported yet.',
  },
  skipLink: 'Skip to content',
  nav: {
    label: 'Main',
    features: 'Features',
    pricing: 'Pricing',
    faq: 'FAQ',
    about: 'About',
    cta: 'Add to browser',
  },
  hero: {
    eyebrow: 'Browser extension · Free',
    compat: 'Compatible with',
    title: ['Play the game.', 'TapLens keeps the notes.'],
    lede: 'A Magic: The Gathering match tracker in your browser: draw odds, the opponent’s cards and likely archetype, and how you sided last time in this matchup — in an overlay that shrinks to an icon when you don’t need it. Free for everyone.',
    cta: 'Add to your browser — it’s free',
    secondary: 'See features',
    trust: ['No account needed', 'Data stays on your device', 'Chrome · Edge · Brave · Firefox soon'],
    demoCaption:
      'Live demo with sample data (UW Control vs Mono-Red, game 2): drag its edges or corners to resize it; shrink it all the way, use its button or press Esc to collapse it to the lens.',
  },
  features: {
    title: 'Everything you need. Nothing you don’t.',
    lede: 'Every feature below is in the extension today, free for everyone.',
    soon: 'Coming soon',
    items: [
      {
        kicker: 'Automatic',
        title: 'Match detection',
        body: 'Matches, games, play or draw: logged without pressing a button.',
      },
      {
        kicker: 'Real time',
        title: 'In-game overlay',
        body: 'Draw odds for your deck, the opponent’s cards with copies and hand reveals, and the likely archetype, matched against the metagame’s decks (in Duel Commander, by its commander). Collapses to an icon; try the warm Tabletop theme.',
      },
      {
        kicker: 'Between games',
        title: 'Sideboard memory',
        body: 'Learnt from how you really side in each matchup (deck, format, opponent’s archetype) and shown between games, next to your own guide and notes.',
      },
      {
        kicker: 'Decks',
        title: 'Every deck at a glance',
        body: 'Win rate, matchup breakdown and decklist for each deck, over an unlimited history kept on your device. Paste a list to import it, name and format detected; share a deck as an image.',
      },
      {
        kicker: 'Stats',
        title: 'Win rates that matter',
        body: 'Overall, per opposing archetype and on the play vs on the draw. Confirm the archetype in one tap after the match, and add a note to any match.',
      },
      {
        kicker: 'Tournament',
        title: 'PDF export',
        body: 'Two pages, ready to print: your decklist, then your sideboard guides. Made on your device.',
      },
    ],
  },
  privacy: {
    title: 'Privacy by design, not by slogan.',
    body: 'Your matches, decks, sideboard guides and notes live in your browser. Anonymous sideboard stats are off until you turn them on, and contain only cards, archetypes and results — never usernames, never IP addresses.',
    /** Shown only when PUBLIC_SOURCE_REPO_URL is set (the repository is public). */
    openSource:
      'Don’t take our word for it: TapLens is open source under the Apache-2.0 license, so anyone can check what it does with your data.',
    openSourceLink: 'Read the source code',
    points: [
      'No tracking cookies',
      'Diagnostic snapshots without personal data',
      'Anonymous stats only if you opt in',
    ],
  },
  pricing: {
    title: 'Free. All of it.',
    lede: 'No paid plan and no limits: every feature, available today or coming soon, is free for everyone.',
    free: {
      name: 'Free',
      price: '€0',
      cadence: 'forever',
      note: 'Every feature, no limits.',
      cta: 'Install free',
      items: [
        'Automatic match detection',
        'Overlay with opponent cards, archetype and odds',
        'Unlimited on-device history',
        'Win rate overall, per deck, play/draw',
        'PDF decklist and sideboard guide',
        'Sideboard memory per matchup, shown between games',
        'Optional free account with cloud sync',
        'Bug reports with anonymous diagnostics',
      ],
    },
  },
  about: {
    title: 'Who builds TapLens',
    body: [
      'TapLens is designed, developed and maintained by {company}.',
      'It is an independent project, not affiliated with Endstep or Wizards of the Coast. Support, bug reports and privacy requests are handled directly by our team, without intermediaries.',
    ],
    company: 'Visit the {company} website',
    contact: 'Write to us',
  },
  faq: {
    title: 'Frequently asked questions',
    items: [
      {
        q: 'What is TapLens?',
        a: 'A free browser extension that tracks your Magic: The Gathering matches on the endstep.cc web client. It logs matches and games on its own, shows draw odds and the opponent’s cards and likely archetype in an in-game overlay, remembers how you side in each matchup, and keeps win rates, decks and notes on your device.',
      },
      {
        q: 'Is TapLens free?',
        a: 'Yes, completely: there is no paid plan. Every feature, available today or marked “Coming soon”, is free for everyone.',
      },
      {
        q: 'Which browsers are supported?',
        a: 'Chrome, Microsoft Edge, Brave and other Chromium-based browsers that support Manifest V3 extensions. Firefox is coming soon; Safari is not supported yet.',
      },
      {
        q: 'Which game client is it compatible with?',
        a: 'TapLens is compatible with the endstep.cc web client. It is an independent project, not affiliated with or endorsed by Endstep or Wizards of the Coast.',
      },
      {
        q: 'Where is my data stored?',
        a: 'In your browser (IndexedDB), on your device: matches, decks, sideboard guides and notes. The PDF is generated there too. An optional free account to sync across devices is planned: it will stay off unless you turn it on.',
      },
      {
        q: 'What data does TapLens collect?',
        a: 'Nothing, unless you choose to. If you turn on anonymous sideboard statistics in the extension, it sends only the cards sided in and out, archetypes, format, game number, play/draw, result and week: no usernames, no IP addresses, no identifiers. You can turn them off at any time.',
      },
      {
        q: 'How do I report a problem?',
        a: 'Use the “Report a bug” button in the extension: it builds a diagnostic snapshot scrubbed of any personal data, which you can review before sending.',
      },
    ],
  },
  footer: {
    tagline: 'The Magic tracker that stays out of your way.',
    legal: 'Legal',
    privacy: 'Privacy Policy',
    cookies: 'Cookie Policy',
    source: 'Source code (Apache-2.0)',
    support: 'Support',
    vat: 'VAT',
    rea: 'REA',
    capital: 'Share capital',
    disclaimer:
      'TapLens is an independent project, not affiliated with, sponsored or endorsed by Endstep or Wizards of the Coast. Magic: The Gathering is a trademark of Wizards of the Coast LLC.',
    madeBy: 'A product by',
  },
  updates: {
    title: 'Release updates',
    hint: 'One e-mail when a new version is out. Nothing else, and you can leave in one click.',
    label: 'E-mail address',
    placeholder: 'you@example.com',
    submit: 'Notify me',
    consent: 'We first send a confirmation e-mail: nothing happens until you confirm.',
    privacyLink: 'How we handle your address',
    honeypot: 'Leave this field empty',
    page: {
      title: 'Release updates · TapLens',
      description: 'Get an e-mail when a new version of TapLens is out.',
      heading: 'Get release updates',
      intro: 'One e-mail when a new version of TapLens is out, with what changed. Nothing else.',
      back: 'Back to TapLens',
      checkEmail: {
        title: 'Check your inbox',
        body: 'If the address is valid, a confirmation e-mail is on its way. Open the link inside within 48 hours to confirm.',
      },
      confirmed: {
        title: 'Subscription confirmed',
        body: 'You will get an e-mail when a new version of TapLens is out. Every e-mail has an unsubscribe link.',
      },
      expired: {
        title: 'This link no longer works',
        body: 'Confirmation links are valid for 48 hours. Ask for a new one below.',
      },
      invalid: {
        title: 'Check the address',
        body: 'That does not look like a valid e-mail address. Try again below.',
      },
      busy: {
        title: 'Too many requests right now',
        body: 'We limit confirmation e-mails to protect everyone’s inbox. Please try again in an hour.',
      },
      error: {
        title: 'Something went wrong',
        body: 'Your request did not go through. Please try again in a few minutes.',
      },
      confirm: {
        title: 'Confirm your subscription',
        body: 'Press the button to start receiving an e-mail for each new version of TapLens.',
        button: 'Confirm subscription',
        noscript:
          'Confirming needs JavaScript: enable it for this page, then open the link from the e-mail again.',
      },
    },
  },
  support: {
    title: 'Support · TapLens',
    description: 'Get help with TapLens: report a bug from the extension or write to us.',
    heading: 'Support',
    intro: 'Something not working, or an idea to share? Here is the quickest way to reach us.',
    reportHeading: 'Report a bug from the extension',
    reportSteps: [
      'Open the TapLens popup and choose “Report a bug”.',
      'Check the diagnostic snapshot: it contains no personal data, and nothing is sent until you press “Send report”.',
      'After sending you see a reference: keep it if you want to follow up.',
    ],
    emailHeading: 'Write to us',
    emailBody:
      'If sending from the extension fails, or you prefer e-mail: in the report window choose “Copy & open the support page”, then paste the copied snapshot into an e-mail to us, with what happened and your reference if you have one. Ideas and feedback are welcome at the same address.',
    emailButton: 'Write an e-mail',
    emailSubject: 'TapLens support',
    privacy: 'We use your address and your message only to answer you.',
    privacyLink: 'Privacy policy',
    back: 'Back to TapLens',
  },
  langSwitch: { label: 'Language' },
  notFound: {
    meta: 'Page not found.',
    title: 'Out of focus.',
    body: 'The page you are looking for does not exist.',
    home: 'Back to the home page',
  },
  legal: {
    updated: 'Last updated',
    reviewNote:
      'Draft pending review by legal counsel. Translations are provided for convenience: in case of discrepancies, the Italian version prevails.',
    privacy: {
      title: 'Privacy Policy',
      description: 'How TapLens processes personal data under Regulation (EU) 2016/679 (GDPR).',
      sections: [
        {
          heading: '1. Data controller',
          paragraphs: [
            '**{company}**, {address}, VAT {vatId}. Privacy contact: [{privacyEmail}](mailto:{privacyEmail}).',
          ],
          items: [],
        },
        {
          heading: '2. General principle: your data stays on your device',
          paragraphs: [
            'The TapLens extension stores match history, decks (decklists), sideboard guides and notes, the sideboard swaps it remembers for each matchup, statistics and preferences only in your browser (IndexedDB and `chrome.storage`), including the deck and the sideboard swaps it reads from the game client during your matches. This data is never sent to our servers. The PDF export (decklist and sideboard guides) is generated on your device.',
          ],
          items: [],
        },
        {
          heading: '3. Data processed, purposes and legal bases',
          paragraphs: [],
          items: [
            '**Anonymous sideboard statistics** (off by default: sent only if you turn them on in the extension): cards sided in/out, archetypes (yours and your opponent’s), format, game number, play/draw, result and ISO week. They contain no username, IP address, device or session identifier and are used only to compute the community’s aggregated suggestions; we do not store the IP address with them (see “Server request logs” below). Legal basis: your consent (Art. 6(1)(a) GDPR and Art. 122 of the Italian Privacy Code, which implements Art. 5(3) of the ePrivacy Directive), which you can withdraw at any time with the same switch, without affecting earlier sending. In Firefox they are also sent only if you grant the browser’s data-collection permission.',
            '**Bug reports** (only on your initiative): extension version, browser type and version, diagnostic events scrubbed of e-mails, URLs with parameters, IPs and tokens, and the description you write. You can review the snapshot before sending it. Legal basis: your support request (Art. 6(1)(b) GDPR). After sending, you see a random reference that identifies the report, not you. If you write to us by e-mail instead (for example from the support page), we use your address and your message only to answer you.',
            '**Server request logs**: requests to our backend (anonymous statistics, bug reports, update sign-ups) are handled by Supabase Edge Functions. Like any web server, Supabase automatically records technical logs of each request, including the IP address and the user agent, which we consult only for security, abuse prevention and troubleshooting; they are deleted automatically within 7 days. We never copy the IP address into our database and never link it to what you send. Legal basis: Art. 6(1)(f) GDPR, legitimate interest in the security and operation of the service.',
            '**Update e-mails**: e-mail address, only with your consent, given by confirming the link in the e-mail we send you after you sign up (double opt-in), which you can withdraw at any time through the link in every e-mail (Art. 6(1)(a)). As proof of consent and to limit abuse we keep a pseudonymous record: a keyed hash of the address (never the address itself) with the dates of the confirmation e-mails and of your confirmation.',
            '**Website**: the site is static and uses no profiling cookies or analytics tools. The hosting provider may process technical security logs (IP address, user agent) for the strictly necessary time (Art. 6(1)(f), legitimate interest in the security of the service).',
            '**Archetype catalogue updates**: at most once a day and never during a match, the extension downloads the public archetype catalogue from our website, to recognise decks and formats offline. The request carries no personal data, cookies, identifiers or game data; as for any visit to the website, the hosting provider may process the IP address in technical security logs for the strictly necessary time (Art. 6(1)(f) GDPR, legitimate interest in keeping the feature up to date and the service secure).',
            '**endstep.cc metagame and your decks there**: at most once an hour and only formats that changed, the extension reads the public metagame statistics of endstep.cc (archetypes and their most played cards) directly from endstep.cc, without cookies or any data about you, to recognise opponent archetypes with the same names you see there. On endstep.cc, it also reads the full list of your own saved decks that are new or changed, with the session you are already signed in with; nothing is sent to us and the lists stay on your device. endstep.cc is an independent third party: as for any request, it receives your IP address, under its own privacy policy (Art. 6(1)(f) GDPR, legitimate interest in the features you use).',
            '**Your opponents, your matches on endstep.cc and your rating, on your device only**: to show your record against an opponent, never record a match twice and draw your rating over time, the extension keeps in your browser: the identifiers endstep.cc gives your matches; a keyed fingerprint (hash) of your opponent’s username instead of the name itself, made with a random key created on your device that never leaves it, so it means nothing anywhere else; and, for ranked matches, your own ladder rating, rank and provisional status at the start of the match, which it reads on endstep.cc with the session you are already signed in with. Only when you ask for it, it imports your past matches from your endstep.cc match history (date, format, ranked or not, score, result, deck and opponent, the opponent kept only as that fingerprint). Usernames are used only for a moment to compute the fingerprint and are never stored. None of this is sent to us, synced with an account or included in the anonymous statistics or in bug reports, and the fingerprints are left out of backups. Legal basis: Art. 6(1)(f) GDPR, legitimate interest in the features you use; you can delete this data at any time by deleting your matches or uninstalling the extension.',
          ],
        },
        {
          heading: '4. Processors and transfers',
          paragraphs: [
            'We use providers appointed as processors under Art. 28 GDPR: Cloudflare (website hosting), Supabase (anonymous statistics, bug reports and update sign-ups, EU region), Resend (e-mail delivery). Any transfer outside the EU relies on the EU-US Data Privacy Framework or Standard Contractual Clauses.',
          ],
          items: [],
        },
        {
          heading: '5. Retention',
          paragraphs: [
            'Local data stays on your device until you uninstall the extension or delete it in the settings. Anonymous sideboard statistics are deleted automatically 12 months after the week they refer to. The e-mail address for updates is kept until you unsubscribe or ask us to delete it; the record of a request that was never confirmed is deleted after 30 days. Bug reports are deleted within 12 months of being closed. Supabase’s server request logs are deleted within 7 days. Encrypted backups of our database are stored on Cloudflare R2, in Europe (Eastern Europe region), and deleted after 30 days, so data deleted from the database also disappears from the backups within 30 days. Support e-mails are kept only as long as needed to handle your request.',
          ],
          items: [],
        },
        {
          heading: '6. Your rights',
          paragraphs: [
            'You can exercise your rights of access, rectification, erasure, restriction, portability and objection (Arts. 15–22 GDPR) by writing to [{privacyEmail}](mailto:{privacyEmail}). You also have the right to lodge a complaint with the Italian Data Protection Authority ([garanteprivacy.it](https://www.garanteprivacy.it)) or with the supervisory authority of your country.',
          ],
          items: [],
        },
        {
          heading: '7. Children',
          paragraphs: [
            'Update e-mails are reserved for people who have reached the age of digital consent in their country (Art. 8 GDPR; 14 in Italy). The extension needs no account and does not ask for your age.',
          ],
          items: [],
        },
        {
          heading: '8. Automated decisions and optional data',
          paragraphs: [
            'TapLens takes no decision based solely on automated processing, including profiling (Art. 22 GDPR). Providing data is optional: the extension works fully without sending anything to us.',
          ],
          items: [],
        },
        {
          heading: '9. Changes to this policy',
          paragraphs: [
            'We publish every change on this page and update the date at the top. If a change affects how data already collected is processed, we will ask for your consent where the law requires it.',
          ],
          items: [],
        },
      ],
    },
    /** Optional account + sync (ADR-0017): published only with PUBLIC_ACCOUNT_SYNC (lib/legal.ts). */
    privacyAccount: {
      localFirstNote:
        'Exception, only if you choose it: with the optional free account, the data you sync (matches, decks and sideboard guides with their notes) is also kept on our servers so you can use it on your other devices (section 10).',
      section: {
        heading: '10. Optional free account and cloud sync',
        paragraphs: [
          'The account is optional and free: TapLens works fully without it. If you create one from the extension popup, we process:',
        ],
        items: [
          '**E-mail address**, to send you a 6-digit sign-in code and to identify your account. It is never used for marketing and never shown to other users or in our admin dashboard. Legal basis: providing the service you asked for (Art. 6(1)(b) GDPR).',
          '**Synced data**: the matches (opponent cards seen, archetypes, results, dates and your notes), decks and sideboard guides kept in sync between your devices. Each record can be read and changed only by your account (row-level security); we see only aggregate counts. Legal basis: Art. 6(1)(b) GDPR. Identifiers of endstep.cc matches, opponent fingerprints and your rating are never synced.',
          '**Security data of the sign-in service**: account creation and last sign-in date, and the IP address of sign-in requests in short-lived security logs, to prevent abuse (Art. 6(1)(f), legitimate interest in the security of the service).',
          '**Processors**: Supabase (database and authentication, EU region) and Resend (delivery of sign-in codes). Any transfer outside the EU relies on the EU-US Data Privacy Framework or Standard Contractual Clauses.',
          '**Retention and deletion**: account and synced data are kept until you delete the account. You can delete it at any time from the extension popup: the account and every synced record are erased at once, while the data on your devices stays where it is.',
          '**Age**: the account is reserved for people who have reached the age of digital consent in their country (14 in Italy).',
        ],
      },
    },
    cookie: {
      title: 'Cookie Policy',
      description: 'How TapLens uses cookies and similar technologies.',
      sections: [
        {
          heading: 'No cookies, no banner',
          paragraphs: [
            'This site sets no profiling, analytics or third-party cookies and uses no tracking tools. That is why we do not ask for any consent: there is nothing to accept.',
          ],
          items: [],
        },
        {
          heading: 'Language preference',
          paragraphs: [
            'If you pick a language with the selector, the site remembers it in your browser’s local storage (`taplens.locale.v1`). It is not a cookie, it is never sent to us and it only serves the feature you asked for; you can delete it by clearing the site data.',
          ],
          items: [],
        },
        {
          heading: 'Fonts and resources',
          paragraphs: [
            'All resources, fonts included, are served from our own domain: no request is sent to external services such as Google Fonts while you browse.',
          ],
          items: [],
        },
        {
          heading: 'Extension',
          paragraphs: [
            'The extension stores your preferences (for example the overlay state, the language or your choice about anonymous statistics) in `chrome.storage` on your device. They are not cookies and are not shared.',
          ],
          items: [],
        },
        {
          heading: 'Contact',
          paragraphs: ['For any question write to [{privacyEmail}](mailto:{privacyEmail}).'],
          items: [],
        },
      ],
    },
  },
} as const;
