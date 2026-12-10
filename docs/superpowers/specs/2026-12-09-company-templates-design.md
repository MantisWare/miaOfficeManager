# Company templates + hierarchical org — Design

Date: 2026-12-09
Status: Approved
Repo: miaOfficeManager

## Goal

When an owner adds a company, they pick an industry template and get a full starter office: agents, roles, tools, starter jobs, folders, and a real reporting tree. Five new templates sit beside the packs that already ship. The team step shows who will be created and who reports to whom before the office is created.

## Decisions

| Topic | Choice |
|---|---|
| Existing packs | Keep all of them |
| New templates | Software engineering, Support, Marketing / growth, E-commerce / DTC, Professional services firm |
| Hierarchy | Real `reportsTo`. Managers assign only inside their subtree. Mia assigns across trees and owns Needs you |
| Release | Templates, reports-to, hierarchical routing, and the org preview together |
| Team step | Full recommended cast checked by default. The owner may uncheck. Unchecking a manager re-parents their reports one level up |
| Missing `reportsTo` | Reports to Mia. Offices created before this change stay flat |
| Board | Mia remains the only writer of `tasks.json` |
| Characters | Agent id, role, and folder stay on the Office role map. Hierarchy is `reportsTo`, not new job titles |

## Non-goals

- A separate board per manager
- Managers as nested gods
- Rewriting older packs into deep trees
- Lounge briefings, or any change to how lounge jobs run

## Data model

`reportsTo` is an optional agent id on a pack agent and on the hive registry.

- Omitted, `mia`, or `god` means Mia.
- A manager may `request` or `propose` only to someone whose `reportsTo` chain leads to them.
- Any other peer assignment still goes to Mia.
- `query`, `inform`, and `done` still go peer to peer.
- Stuck work escalates to the direct manager, then to Mia, then to the owner through Needs you.
- Removing or unchecking a manager moves their direct reports to that manager's manager, or to Mia.

## Templates

Each new file is an Office Pack in `resources/packs/`, `extends: "core"`, with `defaultPicks` equal to the recommended cast.

| `businessType` | Tree |
|---|---|
| `software-engineering` | IT Engineer leads Quality and IT Security. Product, Sales, Admin, and Finance report to Mia |
| `customer-support` | Customer Support leads Customer Success, Quality, and Insights. Admin, Finance, and IT report to Mia |
| `marketing-growth` | Sales Director leads Marketing, Insights, and Partnerships. Admin and Finance report to Mia |
| `ecommerce-dtc` | Operations leads Customer Support, Inventory, and Supply Chain. Marketing, Product, and Finance report to Mia |
| `pro-services-firm` | Operations leads Sales, Product, and Customer Success. Admin, Legal, and Finance report to Mia |

`pro-services-firm` is not the existing `pro-services` pack.

## UI

- Business step: the five new templates first, then the older packs, then Something else.
- Team step: the same person cards, plus a live org tree. Unchecked people drop out. The tree uses the same re-parent rule as finish.
- Edit agent: a Reports to picker. A choice that would loop is refused.

## Adding a template later

See [office-pack-authoring.md](../../designs/office-pack-authoring.md). A new pack is a JSON file plus a glyph, validated by the pack fixture tests. No application code unless a new character is required.
