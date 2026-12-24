# Design

One look for browsers, Android and iPhone. Everything here is in `src/ui`; screens never write a colour,
text size or spacing number of their own.

## Tokens (`tokens.ts`)

| Token | Use |
| --- | --- |
| `themed((c) => …)`, `useColors()` | Every style that has a colour. Follows the light or dark setting |
| `page`, `surface`, `sunken` | Background, cards and sheets, fields and quiet buttons |
| `line`, `edge` | Decoration; the edge of something you can press or fill in |
| `ink`, `inkMuted` | Main text; labels and details |
| `primary`, `accent` | The main button; links, icons and what is chosen |
| `danger`, `warning`, `success`, `info` | Text or icon, always on its own `…Soft` background or on a surface |
| `typeScale` | `heading` 20, `title` 17, `body` and `strong` 16, `label` and `small` 14, `caption` 12. Nothing smaller |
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
| Remove or delete | `Button kind="danger"` |
| Text, numbers, search | `TextField`; `icon` and `onClear` for search, `multiline` for notes |
| Fields that belong together | `FieldGroup`: one panel with thin lines between the fields. Every `box` must be able to grow |
| One of two or three, among fields | `RadioField` |
| A date | `DateField`, `YYYY-MM-DD` |
| One of two to four | `Segmented` |
| One of many | `Select` |
| A filter that is on or off | `Chip`, with a different icon for each state |
| A titled part of a form | `Section`; `Card` for one item in a list |
| A short fact: Rx, OTC, Expired | `Badge`. Always words, never only a colour |
| Something that stays true: not encrypted, offline | `Banner` |
| Something that just happened | `showSnackbar`; add `action` Undo when it can be undone |
| Nothing to show | `EmptyState`, saying what to do next |
| A task on top of the screen | `Sheet`; `full` for drawing |
| Clearing everything or deleting a patient | `await confirm({ title, message, confirm })`. Name the action, never "OK" |
| Searched words in a result | `Highlighted` |
| A screen below a tab | `BackHeader`, wrapped in `SwipeBack` by `App.tsx` |

New icons go into `icons.ts`. Labels stay visible inside the field, above the text, and never move; a placeholder is only an example. A search box
shows an icon and a placeholder instead. Field edges are light, because the label shows where a field is; browsers set to more
contrast get darker edges. Errors
go in the field's `error`. Write in sentence case.

## Layout

- Under 600: bottom tabs, icon above name. 600 to 839: the same tabs, side by side. From 840: tabs at the left, and Search shows the prescription beside it.
- The content of a screen uses `screenContent`. Form rows use `row`, `wide` and `narrow` from `screens/rx/layout.ts` and wrap when text is large.
- Each part of a screen is its own file in `src/screens/<screen>`. Parts still to be built are there and return nothing.
- The prescription page and the signature are always black on white.

## What differs per platform

| | Browser | Android | iPhone |
| --- | --- | --- | --- |
| Tabs | Links, so the address and Back work | Marked with a pill | Marked with colour |
| Pressed | Darker | Ripple | Darker |
| Back | Browser | System Back | Button, or swipe from the left edge |
| Date | Browser's field | System calendar | System picker |
| One of many | `<select>` | Bottom sheet | Bottom sheet |
| Sheet | `<dialog>`, centred from 600 | Bottom sheet | System sheet, drag down to close |
| Question | `<dialog>` | System dialog | System action sheet |
| Text size | Browser setting (`rem`) | System setting | System setting |
