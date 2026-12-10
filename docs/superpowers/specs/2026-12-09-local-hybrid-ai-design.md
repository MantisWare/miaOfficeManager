# Local hybrid AI and cloud cost defaults — Design

Date: 2026-12-09
Status: Approved in chat. Runtime and download now follow `2026-12-09-contained-local-model-design.md`.
Repo: miaOfficeManager

## Goal

On a machine that can hold a small model, use that model first for cheap work: hidden helpers, coarse image checks, and simple inbox turns. Cloud engines (Claude, Codex, OpenRouter) stay the desk for hard work and the fallback whenever local is missing, slow, or wrong.

The same release stops every desk inheriting Mia's model. Workers use the role ladder (Haiku for narrow roles, Sonnet otherwise) unless a member is given its own model.

## Measured problem

On this machine's ledger (2026-12-09 read of `harness.db`):

- About $2,622 recorded, almost all `claude-opus-4-8`.
- Cache reads dominate (~1.72B tokens) versus ~10M input and ~13M output.
- 2026-12-08 Pulse day: about $55 and ~39M tokens across Mia and five members, with little finished task work.
- One Haiku row. Memory tidy is not the spend.
- `godModel` and `defaultModel` were both Opus because Settings wrote them together.

OCR and meaning-search embeddings are already on-device. Vision spend is Claude reading screenshots inside those Opus sessions.

## Decisions

| Topic | Choice |
| --- | --- |
| Shape | Sidecar plus graded desk interception. Not a local desk engine. |
| Runtime | See the contained-local-model spec. The app starts its own process. Apple Silicon uses MLX. Windows and Intel Macs use llama.cpp. |
| Model | Only models that do both text and vision. The owner picks one. The app suggests the largest that fits free RAM. Cloud when it is missing, tight, or wrong. |
| Download | Owner confirms. See the contained-local-model spec for MLX and GGUF files. The app never downloads by itself. |
| Mode | Off, Auto, or On. Auto is the default. Any failure uses cloud. No local-only mode. |
| Desk turns | Grade before the inbox wake nudge. Easy read-style mail can be answered locally. Anything mutating, long, or for Mia goes to the cloud session. |
| Tools on local | None in v1. The model only returns JSON. A tool-shaped answer is a failure. |
| Cloud defaults | Settings' office model is Mia's model only. New Claude members start on the worker tier. Spawn without an explicit `--model` uses `modelForRole`, not `defaultModel`. A worker command whose model is exactly Mia's model is rewritten to the role ladder on the next start. |

## Architecture

```mermaid
flowchart TD
  inbound[Inbound_work] --> grade{Local_eligible}
  grade -->|no_or_down| cloud[Wake_cloud_desk]
  grade -->|yes| local[Local_model]
  local -->|validated| done[Write_hive_result]
  local -->|fail| cloud
  helpers[Hidden_helpers_and_media] --> grade
```

1. **Probe.** Free RAM at call time. The catalog is vision models only: Qwen2.5-VL 3B (comfortable from 8 GiB free), 7B (14 GiB), 32B (28 GiB). With no selection, the largest installed model that fits runs. A selection runs only when that model is installed and fits. A model is ready only after a short completion returns text. There is no text-only fallback. The process is the one the contained-local-model spec starts. Startup may take up to 120 seconds. A later text answer has 8 seconds, and a picture answer has 20 seconds.
2. **Router.** Helpers enter through `runHiddenModel`. Simple inbox batches enter through `tryLocalInbox` before either wake path types into a terminal. A validated local answer is recorded as `local`. A miss is recorded as `local-cloud` or `cloud` and the existing cloud path runs.
3. **Desk result.** Local replies are hive messages (`inform`, `done`, or `query` only). Matching inbox files move to `inbox/.done`. The cloud terminal is not nudged for that batch.
4. **Telemetry.** Each decision is a Pulse `route` event (route, reason, model id, no prompt text) and a short in-memory strip for Settings and Pulse.

## Grade

Local is skipped when any of these hold:

- Mode is Off, or the runtime is not ready, or a call for this agent is already in flight.
- The agent is Mia.
- Any message is `request`, `propose`, or `agree`, needs a person, or is longer than 1,200 characters in subject plus body.
- The text asks for a side effect (mail, shell, files, board, pay, desktop, upload, delete).
- The batch is more than three messages.
- Pictures are present and the loaded model did not come up ready.

An empty reply list is accepted only when every message is `inform` or `done` and none requires a reply. Anything else that is not valid JSON of the reply shape is a cloud fallback.

## Fallback

Startup waits up to 120 seconds for the first ping. After that, a text answer has 8 seconds and a picture answer has 20 seconds. Invalid JSON, a disallowed act, an empty completion, or a transport error continues on the cloud path with no owner prompt. The cloud result is the one that counts.

## Settings

Agents: the model control is Mia's model. It writes `godModel` only.

Local model is its own Settings tab. It lists only text-and-vision models, marks the suggestion for the free memory on this computer, and downloads the one the owner picks from Hugging Face. Cloud desks stay required.

## Non-goals

Bundling weights in the installer. eGPU placement. An office with no cloud key. Replacing Claude Code or Codex for multi-step desk work.

## Spike note (2026-12-09)

Development Mac: `hw.memsize` 206158430208 bytes (192 GiB). `ollama` is `/usr/local/bin/ollama`. `llama-server` is `/opt/homebrew/bin/llama-server`. Installed weights include `qwen3:0.6b` (522 MB) and `qwen2.5vl:7b` (6.0 GB).

`POST /api/chat` to `qwen3:0.6b` with `think: false` returned `Pong.` in 0.31 s (4 tokens). The same model with thinking left on spent a 64-token budget inside `thinking` and returned an empty `response`, so the client must disable thinking. `qwen2.5vl:7b` did not return a completion in this spike (`done: false`, empty content). It is not treated as ready until a ping returns text. Do not claim a cost saving until Pulse shows `local` routes.
