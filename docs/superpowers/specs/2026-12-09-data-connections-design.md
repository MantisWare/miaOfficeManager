# Data Connections — Design

Date: 2026-12-09  
Status: Approved  
Repo: miaOfficeManager

## Goal

Owners configure warehouse, BI, and database **Data Connections** under Settings → Connections, grant them on an agent's Access tab as **Data Integrations**, and agents use capped read and change tools for mining, reporting, and scheduled distribution through the Report cards, mail, and WhatsApp the office already has.

Success looks like:

- A gallery of 20 providers, each with a brand-faithful icon.
- Snowflake, Domo, PostgreSQL, MySQL, and MongoDB can be tested and used.
- The other providers can be saved and show Coming soon until a driver exists.
- Nobody reaches a connection until it is granted. Read only cannot change data.
- A scheduled job can query a granted connection and deliver figures on an existing channel.

## Non-goals (v1)

- A chart builder or dashboard canvas inside the app.
- Native drivers for the gallery-only providers.
- A new distribution channel. Morning figures and group digests reuse schedules, Report cards, mail, and WhatsApp.
- Replacing Claude connectors or Integrations & MCP.
- DDL (`CREATE`, `DROP`, `ALTER`, `TRUNCATE`, `GRANT`) from an agent.

## Decisions

| Topic | Choice |
|---|---|
| Architecture | Parallel product surface, shared secret store and loopback broker |
| Checklist | Phase 3 in `docs/checklists/complete-todos.md`. Business mode and later phases shift down one |
| Icons | Simplified brand-faithful SVG marks, one per provider |
| v1 live drivers | Snowflake, Domo, PostgreSQL, MySQL, MongoDB |
| Progress | Progress OpenEdge, gallery only |
| Grants | Off / Read only / Can change, same triad as a REST integration |
| Delivery | Existing schedules and channels. No data-blast UI |
| Secrets | Metadata in config. Secret only under `dc:<id>` in the encrypted store |

## Catalog

Live: Snowflake, Domo, PostgreSQL, MySQL, MongoDB.

Gallery: Generic SQL, Progress OpenEdge, Google BigQuery, Amazon Redshift, Databricks, Microsoft SQL Server, Oracle Database, Azure Synapse / Fabric Warehouse, ClickHouse, Elasticsearch, Tableau, Power BI, Looker, MotherDuck / DuckDB, Trino / Presto.

## Architecture

```text
Settings → Connections → Data Connections
        │
        ▼
dataConnections registry (metadata) + encrypted secret (dc:<id>)
        │
Access → Data Integrations (read | change)
        │
        ▼
spawn attaches md-data on the broker token
        │
        ▼
POST /data/<tool> → driver (probe | schema | query | mutate)
```

| Layer | Integrations today | Data Connections |
|---|---|---|
| Shared types | `src/shared/integrations.ts` | `src/shared/dataConnections.ts` |
| Icons | letter glyphs | `src/renderer/src/components/dataConnectionIcons.tsx` |
| Registry | `src/main/integrations.ts` | `src/main/dataConnections.ts` (secrets stay in the integrations store) |
| Runtime | broker forward | `src/main/dataRuntime.ts` + `src/main/dataDrivers.ts` |
| MCP | `resources/md-integrations-mcp.cjs` | `resources/md-data-mcp.cjs` |
| Settings | `IntegrationsRegistry.tsx` | `DataConnectionsRegistry.tsx` underneath it |
| Access | Integrations & MCP | Data Integrations, `AgentCapabilities.dataConnections` |
| Places | `settingsPlaces.ts` | group `data-connections`, section `data-connections` |

The broker stays the only place a secret is decrypted. Agents never see the password or token.

## Data model

`HarnessConfig.dataConnections[]` is office-scoped (`BUSINESS_KEYS`).

```ts
interface DataConnectionRecord {
  id: string;
  label: string;
  provider: DataConnectionProvider;
  enabled: boolean;
  params: Record<string, string>;
  authType: 'none' | 'password' | 'token' | 'keypair' | 'oauth-client';
  secretRef?: string;
  createdAt: number;
  updatedAt: number;
}
```

`params` holds non-secret fields only (account, host, warehouse, database, user, client id). The renderer list replaces `secretRef` with `hasSecret`.

A gallery provider may be saved. Test, Access grant, and agent tools succeed only when the provider is live, the record is enabled, and a required secret is stored.

## Agent tools (`md-data`)

| Tool | Needs | Behavior |
|---|---|---|
| `list_data_connections` | any grant | Granted connections, provider, and level |
| `list_schema` | read | Tables, collections, or Domo datasets, capped |
| `query` | read | `SELECT` / find / Domo dataset SQL. Row and byte caps |
| `mutate` | change | One `INSERT`, `UPDATE`, or `DELETE`, or one Mongo write. No DDL |

Domo changes are refused in v1 with a plain message. Domo is live for token, dataset list, and dataset SQL.

Caps: 200 rows, 100 KB of answer text. A cut answer says it was cut. A statement with more than one command is refused. A read grant that tries to change data is refused in the broker before a driver runs.

## UI

Settings → Connections, under Integrations & MCP: gallery, configure, list. Each tile and row shows the provider icon. A gallery provider shows Coming soon. Test is disabled until the provider is live.

Access, under Integrations & MCP: **Data Integrations**. Off / Read only / Can change. Deep link `mia:member/<id>/access/data-connections`. Settings place `mia:settings/connections/data-connections`.

The tools attach on the same engines as Integrations & MCP (Claude, and Codex / OpenRouter). The first grant on a running member asks for a restart, the same way md-integrations does.

## Use cases

1. Morning figures. A schedule queries warehouse KPIs and posts an Ask me Report card.
2. Ops digests. Daily or weekly revenue, inventory, or pipeline counts go out on mail or a WhatsApp group the office already uses.
3. Exception spotting. An agent scans for late invoices or stockouts and escalates only the hits.
4. Report assist. An agent drafts a short narrative and a table from live queries. The owner edits before anything is sent.
5. BI feedback. Compare Domo or Snowflake figures with what the team claimed on Ask me.
6. Multi-site rollup. The same question runs on each site connection a role was granted.
7. Compliance extracts. A read-only grant pulls an audit-style result on a schedule.
8. Customer health. Support reads product usage or ticket volume from the warehouse, not from a CRM connector.
9. Automated distribution. Schedule, query, format, then an existing channel. No new blast tool.
10. Ad-hoc ask. "What were yesterday's bookings?" goes to the member who holds the connection.

## Error handling

- A failed test names auth, network, or a missing warehouse in plain words. The secret is not in the message.
- A gallery provider cannot be granted or probed.
- A timeout or a row cap returns a truncated result and says so.
- A change without Can change is refused at the broker.
- Research holds no data connection, the same as integrations.

## Testing

- Record validation, slug rules, and param allow-lists.
- Redacted list never includes a secret.
- Grant helpers: no grant, read, change, clear on remove, Research excluded.
- SQL classification refuses DDL and a second statement.
- Broker route: no grant does not open a driver; read cannot mutate.
- Gallery probe and grant refused.
- `md-data` is an app MCP server and is attached at spawn only with a live grant.
- Live drivers are covered with an injected SQL or HTTP client, not a live warehouse.

## Docs

- This spec.
- `docs/checklists/complete-todos.md` Phase 3, later phases renumbered.
- `docs/TODOS.md` under Connections.
- README, `docs/FEATURES.md`, and `docs/ARCHITECTURE.md` name the surface and the use cases above.
