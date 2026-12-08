# Agent setup badge on the floor — Design

Date: 2026-12-08  
Status: Approved for implementation (owner: go with recommendations + start)  
Repo: miaOfficeManager

## Goal

On the office floor, each teammate whose Access still needs work shows a small coral floating **!** by their name — the same language as a broken mailbox / WhatsApp post — so incomplete setup is visible on the desk without opening the person panel.

Success looks like:

- Agents with **required** pack connections not granted, or **half-done / broken** Access, show the badge.
- Hover lists what is missing; click opens that person on **Access**, first incomplete section.
- Optional Access left off does **not** keep the floor coral.

## Non-goals (v1)

- Flagging Profile gaps (role text, model, schedules left empty when not required).
- New Needs you cards for every Access gap (mailbox `needs-attention` already has its own path).
- Replacing channel-post broken indicators; those stay on the posts/tags.
- Auto-granting Access; the badge only points the owner to configure it.

## Decisions

| Topic | Choice |
|---|---|
| What lights the badge | **A + C**: pack `connections` with `required: true` that are not usable, plus incomplete/broken Access half-states |
| Interaction | Tooltip on hover; click → `openAgentAccess(id, section)` |
| Placement | Coral floating **!** by the name on pod label cards (and Mia’s hub card); quiet mark on pod chip when any member has gaps |
| Visual language | Same coral blink **!** as `MailPost` / `PhoneStand` when `broken` |
| Optional Access off | No badge |

## Approaches considered

1. **Shared gaps helper + HTML floor badge** (chosen) — pure function in `src/shared/`, tested; UI reuses existing Access deep-link. Clear hit target on the label card.
2. **SVG-only desk ornament** — matches posts, but label cards are where names live and where the owner clicks; harder a11y.
3. **Needs you tasks for gaps** — too noisy; wrong surface for “go finish Access.”

## Architecture

1. **`agentSetupGaps` (shared, pure)**  
   Inputs: harness config slice (mailboxes, capabilities, connectors, whatsapp), agent id, pack card connections (from `sourceCard` or setup id + `businessType`), optional “present” for send-only pause.  
   Outputs: ordered list of gaps `{ code, section: AccessSection, labelKey or plain reason }`. Empty → no badge.

2. **Gap rules**

   **Required (A)** — from the agent’s pack card `connections` where `required: true`:

   - `email` → no usable mailbox (and no usable send-only grant).
   - `whatsapp` → not the WhatsApp holder while the build supports WhatsApp (or WhatsApp not connected in Settings when required).
   - `quickbooks` → QuickBooks not usable for this agent.
   - Other ids → if the office has a matching grantable Claude connector / integration and the agent lacks it, gap on `connectors` / `integrations`; if nothing exists in Settings yet, still one gap pointing at `connectors` (owner connects then grants).

   **Incomplete / broken (C)** — regardless of required:

   - Email enabled but no mailbox id, or mailbox id missing from Settings.
   - Assigned mailbox `status === 'needs-attention'`.
   - Send-only grant paused (nobody reads that mailbox).
   - WhatsApp enabled on the agent but account missing or `needs-attention`.
   - Connector listed on the agent but not usable (turned off / disconnected in Settings).

3. **Resolve pack card** — `sourceCard` as `businessType/cardId`, else for setup members `businessType` + agent `id` against the loaded pack (same pattern as Profile / hire).

4. **UI**

   - `SetupBadge` next to `AgentName` on `MemberRow` and Mia hub card: absolute top-end of the name, coral triangle **!**, `cth-st-blink` when shown.
   - `title` / `aria-label` from gap reasons (i18n).
   - Click stops row default and calls `useStore.getState().openAgentAccess(agentId, gaps[0].section)`.
   - `PodChip`: small coral **!** after avatars when any member has gaps; click still opens first member, and also `openAgentAccess` for that member if they have gaps (else first member with gaps).

5. **i18n** — short strings under `studio.setupBadge.*` for tooltip lines and aria.

## Data flow

```
config + packs + agent
        ↓
 agentSetupGaps(...)  →  Gap[]
        ↓
 MemberRow / Hub / PodChip  →  SetupBadge
        ↓ click
 openAgentAccess(id, section)  →  CapabilitiesTab unfolds section
```

## Error handling

- Missing pack / no `sourceCard`: only **C** rules run (incomplete Access still shows).
- Unknown required connection id with no Settings match: one gap, section `connectors`, so the owner still has a place to land.
- Feature flags (`SHOW_MAILBOXES`, `SHOW_WHATSAPP`): skip rules for hidden surfaces.

## Testing

- Unit tests beside `agent-access.test.cjs`: required email missing; email on without mailbox; mailbox needs-attention; required satisfied → empty; optional-only connections → empty; send-only paused; WhatsApp half-done.
- No new E2E required for v1; manual glance on floor with a hire that needs email.

## Open follow-ups (out of v1)

- Surface the same badge in the person panel header.
- Map every pack connection id to a concrete connector key catalog (richer than string match).
