# Design

One look for browsers, Android and iPhone. Everything here is in `src/ui`; screens never write a colour,
text size or spacing number of their own.

## Tokens (`tokens.ts`)

| Token | Use |
| --- | --- |
| `themed((c) => …)`, `useColors()` | Every style that has a colour. Follows the light or dark setting |
| `page`, `surface`, `sunken` | Background, cards and sheets, fields and quiet buttons |
| `line`, `edge` | Decoration; the edge of something you can press or fill in |
| `ink`, `inkMuted`, `inkFaint` | Main text; details; field labels and facts nobody looks for first, only on `page` or `surface` |
| `primary`, `accent` | The main button; links, icons and what is chosen |
| `danger`, `warning`, `success`, `info` | Text or icon, always on its own `…Soft` background or on a surface |
| `typeScale` | `heading` 18, `section` 13 in spaced capitals, `body` and `strong` 16, `label` and `small` 14, `caption` and `meta` 12. Nothing smaller |
| `HEIGHT` | What a control looks like: `field` 52, `large` 44, `normal` 40, `small` 32. `slop.ts` enlarges the area that reacts to a finger to `TOUCH` |
| `space` | 4, 8, 12, 16, 24. At least `s` (8) between things you can press |
| `radius`, `elevation`, `motion` | Corners, shadows, durations. Use `useReducedMotion` before animating |
| `TOUCH` | Smallest height and width of anything you can press: 44 on iPhone, 48 elsewhere |
| `breakpoint` | `medium` 600, `expanded` 840 |

A new colour pair needs a line in `tests/tokens.test.ts`: text 4.5:1, icons and control edges 3:1.

## Components

| Need | Use |
| --- | --- |
| The one main action of a screen | `Button kind="primary"`, usually in `ActionBar` |
| Any other action | `Button`; `IconButton` where the icon is well known, always with a `label` |
| An action beside a title or inside a card | `Button size="small"`, `kind="ghost"` unless it is the card's main action |
| Remove or delete | `Button kind="danger"`: red outline. Filled red (`erase`) only for the final button of `confirm` |
| Text, numbers, search | `TextField`; `icon` and `onClear` for search, `multiline` for notes |
| Fields that belong together | `FieldGroup`: one panel with thin lines between the fields. Every `box` must be able to grow. `GroupLine` for a line that is not a field |
| One of two or three, among fields | `RadioField` |
| A date | `DateField`, `YYYY-MM-DD` |
| One of two to four | `Segmented`; `brief` shows icons only where space is short and the icons are well known |
| One of many | `Select` |
| A filter that is on or off | `Chip`, with a different icon for each state |
| A titled part of a form | `Section`: the title stands on the page, the card below takes the full width. `bare` when the content is a card already. `Card` for one item in a list |
| A suggestion for what is being typed | `SuggestionChip` in a `GroupLine` under the field, see `sigSuggestions.tsx`. Never change typed text without a tap or Enter, and offer the way back |
| Something said in parts, such as a sig | `PartRows.tsx`: one row for each question, sideways on phones, wrapped from 600. A chip only adds to what was typed, never replaces it, and Undo takes off one part. Same chips in the same order for every medicine, with where they come from |
| A short fact: Rx, OTC, GAMOT, Expiring soon | `Badge`. Always words, never only a colour. `title` says in full what an abbreviation means, for screen readers and under the pointer |
| Something that stays true: not encrypted, offline | `Banner`: a surface with an `Emblem`, no coloured block |
| Something that just happened | `showSnackbar`: the same surface and `Emblem`, floating above the bottom bar; add `action` Undo when it can be undone |
| Nothing to show | `EmptyState`, saying what to do next |
| A task on top of the screen | `Sheet`, always with an `icon`; `footer` keeps the main action in view when the content is long; `full` for drawing |
| More about one item of a list | A tap on the card opens a `Sheet`, and a button named Details does the same for keyboards and screen readers. A tap on a card never changes the form |
| A question inside a list, such as two medicines that sound alike | Warning-coloured words with `SuggestionChip` answers, straight on the row. Never a box |
| Words that come from speech | Show them for review first, see `VoiceSheet.tsx`. Never pick between names that sound alike |
| Something missing before a step | List it in one sheet and lead to it with `leadTo` (`screens/rx/lead.ts`), which opens that part, puts the cursor in the field and can leave a note under it. Always offer to go on without it |
| Clearing everything or deleting a patient | `await confirm({ title, message, confirm })`. Name the action, never "OK". Centred icon, two buttons of the same size |
| Searched words in a result | `Highlighted` |
| A screen below a tab | `BackHeader`, wrapped in `SwipeBack` by `App.tsx` |
| Entries that open a screen or a sheet | `MenuGroup` and `MenuRow`, as on About |
| Moving between screens | `shell/Pane.tsx`, see Movement below. A new route says its depth there through `moveOf` in `route.types.ts` |

New icons go into `icons.ts`. Labels stay visible inside the field, above the text, and never move; a placeholder is only an example. A search box
shows an icon and a placeholder instead. Field edges are light, because the label shows where a field is; browsers set to more
contrast get darker edges. Errors
go in the field's `error`. Write in sentence case.

## Taste

- Never a card inside a card. A panel of fields is the card.
- One filled button per card or screen. The rest are outlined or plain.
- A medicine always reads: generic name in bold ink, brand on its own line in the accent colour, strength in bold with the form beside it. Maker, registration and expiry are `meta`.
- Colour in a message is only in its `Emblem`, the icon on a soft disc. Words stay ink.
- Cards, banners and menus have no edge line, only a faint shadow. Lines are for fields, controls and rows of a list.
- Few words. Say urgency in words ("Important:", "Caution:", "Problem:", "Fix:"), never by colour alone.
- Never remove the focus ring.
- Small text is weight 500 or more.
- A highlight stays inside the letters: colour and weight, no filled box behind words.
- Cards and controls share the same left and right edge. Words start a step inside it: see Alignment.

## Layout

- Under 600: bottom tabs, icon above name. 600 to 839: the same tabs, side by side. From 840: a side bar with one entry for each kind of document. The list a form is filled from stands beside it, so Search has no entry there. A new kind of document, such as a referral letter, becomes a new entry under Labs.
- The content of a screen uses `screenContent`. Form rows use `row`, `wide` and `narrow` from `screens/rx/layout.ts` and wrap when text is large.
- Each part of a screen is its own file in `src/screens/<screen>`.
- The prescription page and the signature are always black on white.

## Alignment

- Cards, fields and buttons start at the screen's padding.
- Every title and line of text starts `inset` further in: on the page, in a card, and in a field (`inset` less its one-point border). Words that stand directly on the page get `inset` as padding. Centred text and text after an icon are the exceptions.

## Movement

- A screen opened on top of another (saved patients, a page, a row of About) slides in from the right; the one below gives way a little. Back reverses it.
- The two sides of a document, such as Medicines and Rx, move side by side.
- Tabs fade through.
- Wide screens only fade the new screen in.
- Nothing moves for people who asked for less movement, or where the browser already moved the page itself (swipe back in Safari).

## What differs per platform

| | Browser | Android | iPhone |
| --- | --- | --- | --- |
| Tabs | Links, so the address and Back work | Marked with colour | Marked with colour |
| Pressed | Darker | Ripple | Darker |
| Back | Browser | System Back | Button, or swipe from the left edge |
| Date | Browser's field | System calendar | System picker |
| One of many | `<select>` | Bottom sheet | Bottom sheet |
| Sheet | `<dialog>`, centred from 600; below that, pull down to close | Bottom sheet | System sheet, drag down to close |
| Question | `<dialog>` | System dialog | System action sheet |
| Text size | Browser setting (`rem`) | System setting | System setting |
