# Adding an office pack

A company template is an Office Pack. Drop a JSON file in `resources/packs/`. The loader picks it up. You do not write application code unless the template needs a character the app does not already have.

The approved model is in [company templates](../superpowers/specs/2026-12-09-company-templates-design.md).

## The file

Name the file after `businessType`, for example `resources/packs/software-engineering.json`.

```json
{
  "spec": "miaofficemanager/office-pack@1",
  "schemaVersion": 1,
  "businessType": "your-type",
  "displayName": "What the owner reads",
  "tagline": "One short line",
  "glyph": "clipboard",
  "extends": "core",
  "agents": [],
  "defaultPicks": [],
  "officeHours": { "days": ["mon", "tue", "wed", "thu", "fri"], "work": { "start": "09:00", "end": "17:00" }, "pauses": [] },
  "starterMissions": [],
  "briefing": "{Business} in {City} does this work."
}
```

`extends` must be `"core"`. Core always supplies anyone you do not override, including Finance when you leave Oscar alone. Overriding an agent replaces that core card entirely. If you override Oscar, put `oscar` in `defaultPicks`, or Finance will not start checked.

`businessType` is a slug and must not collide with a pack that already ships. `pro-services-firm` is a different pack from `pro-services`.

## Agents

Each agent id is the character id, and the role and folder come from `OFFICE_ROLES` in `src/shared/officeRoles.ts`. A pack chooses who is on the team and how the job reads for that trade. It does not invent a job title.

| id | role | folder |
|---|---|---|
| oscar | Finance | Finance |
| dwight | Sales Director | Sales |
| kelly | Customer Support | Support |
| pam | Executive Admin | Admin |
| ryan | Marketing | Marketing |
| sadiq | IT Security | Security |
| toby | HR Manager | HR |
| nick | IT Engineer | IT |
| creed | Quality Control | Quality |
| meredith | Supply Chain | Supply Chain |
| darryl | Inventory & Shipping | Inventory |
| iris | Legal | Legal |
| noah | Operations | Operations |
| ruth | Partnerships | Partnerships |
| andre | Customer Success | Success |
| kenji | Insights | Insights |
| lila | Product | Product |
| nora | Compliance | Compliance |

Use the same display name the other packs use for that character (Nadia for Oscar, Evan for Nick, and so on). Copy one from `resources/packs/saas-consulting.json` or `core.json`.

A pack may list up to 16 agents. `defaultPicks` may list up to 12, and the recommended cast should stay around 6 to 8 so the office is usable. People in the file but not in `defaultPicks` show up unchecked. They still exist so a later hire of that character uses this industry's card instead of borrowing another trade.

Every business pack must include a card for each hire family, or hiring that character in this office copies another industry:

`pam`, `dwight`, `oscar`, `kelly`, `ryan`, `toby`, `nick`, `sadiq`, `creed`, `meredith`, `darryl`.

Reporting roles that are not in that list (Product, Operations, Legal, and the rest) belong in the file when the tree uses them.

### reportsTo

Optional. Omit it, or use `mia` or `god`, and the person reports to Mia. A manager may assign work only to someone whose `reportsTo` chain leads to them. Anything else still goes to Mia. Mia stays the only writer of `tasks.json`.

Unchecking or removing a manager moves their direct reports up to that manager's manager, or to Mia. Do not build a loop. A person cannot report to themselves.

Older packs leave `reportsTo` off. Those offices stay flat under Mia.

### Text the owner reads

No hyphens, en dashes, or em dashes in names, summaries, duties, first tasks, routing, work styles, the tagline, the briefing, or starter job text. Write "follow up", not "follow-up".

Do not use the character's name or id. Say "you", or name a teammate by role: "that goes to IT Engineer", not "that goes to Evan".

Outward tools (`email.send`, `books.write`, social, and the rest of the outward set) stay at `ask`, never `auto`. Read tools may be `auto`.

Work style is the standing job. A one time task is `firstTask`, with a title and an ask, and no clock time in the ask. Mia hands that out.

`{Business}` and `{City}` in the work style and briefing are filled in with the office the owner typed.

### Starter jobs

`starterMissions` entries are `{ agentId, title, schedule, focus }`. `agentId` must be someone in this file. Schedules that parse:

- `mon 09:00` or `weekdays 08:30`
- `09:00 on office days`
- `every 2h during office hours`

If a job is titled exactly `Inbox to zero`, its focus must end with: `If you have no email tools yet, stop without messaging anyone.` No starter focus may say "no mailbox".

## Glyph and picker order

`glyph` is a slug. Add it to `GLYPH_EMOJI` in `src/renderer/src/components/OnboardingWizard.tsx` or the tile draws a question mark. An emoji glyph also works, but the shipped packs use slugs.

Packs not listed in `FEATURED_BUSINESS_TYPES` (`src/shared/officePack.ts`) appear after the featured templates, in file order, then "Something else". Add a type to that list only when it should lead the picker.

## Check

```bash
node --test test/office-pack-fixtures.test.cjs test/office-pack.test.cjs test/hire-templates.test.cjs test/org-tree.test.cjs test/team-plan.test.cjs
```

`test/office-pack-fixtures.test.cjs` loads every file in `resources/packs/`. A bad pack fails there: unknown fields, a role that does not match the character, a reporting loop, an outward tool set to on its own, or a missing folder.

## A new character

That is the case that needs application code: add the character to `OFFICE_ROLES`, the hire family map in `src/shared/hireTemplates.ts` if they are a new family, and the cast if they need their own sprite. Until then, reuse a character that already has that job.
