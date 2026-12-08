# Agent desktops — Design

Date: 2026-12-08  
Status: Implementing  
Repo: miaOfficeManager

## Goal

Each agent can lazily spin up a private Linux desktop, show a live preview on the Profile tab, and open that preview into a center modal for Watch, Take control, and Teach. A taught task is saved as an executable playbook, a private memory note, and a short company-knowledge summary. Work inside the desktop does not ask for extra permission on the owner's computer.

Success looks like:

- Opening an agent does not boot a machine. Start, the preview, Take control, Teach, or an agent desktop command does.
- The Profile preview is small. Clicking its middle opens a center modal.
- Take control is exclusive. It waits while the agent holds the screen, unless the agent has handed the screen over.
- Teach stop writes `hive/skills/<id>.json`, a note in that agent's `memory/inbox.md`, a procedure file, and a short company-knowledge document.
- At most two desktops run at once. An idle one stops after 15 minutes, and a third start reclaims an idle machine first.
- A missing Micro Sandbox runtime explains what to do. The rest of the office still works.

## Non-goals (v1)

- E2B, a paired host, or an in-browser VM.
- A shared team computer. Each agent gets a private machine.
- Replacing the Work-tab terminal.
- Copying the full playbook into company knowledge. Knowledge gets a short summary.
- Requiring the MiaBot app to be running.
- Publishing a host port for the desktop. The app drives the guest through the Micro Sandbox command channel.

## Decisions

| Topic | Choice |
|---|---|
| Runtime | Micro Sandbox microVM, guest `debian:trixie-slim` |
| Boot | Lazy |
| UI | Profile preview; center click opens the modal |
| Teach save | Playbook + private memory + company-knowledge summary |
| Cap | 2 running desktops office-wide |
| Idle stop | 15 minutes with no viewers and no agent run |
| Agent bridge | File RPC in the agent's own hive folder, plus `computer` and `skills` CLIs |
| Screen | 1280×800, frames through the guest command channel (no published port) |

## Architecture

```text
Profile preview / center modal
        │  IPC
        ▼
ComputerService (Electron main)
        │
        ├── MicroSandbox   command channel, no published port
        ├── hive/agents/<id>/computer/home   (mounted at /home/agent)
        ├── hive/agents/<id>/computer/rpc    (agent CLI requests)
        └── hive/skills/<id>.json
                │
                ├── memory/inbox.md + memory/procedures/
                └── company knowledge (short summary)
```

The agent runtime (Claude Code / PTY) stays separate. The microVM is disposable. The home directory, browser profile, and playbooks stay on disk.

## Desktop guest

Micro Sandbox pulls `debian:trixie-slim` and, on the first start, installs a virtual screen, Fluxbox, xterm, scrot, xdotool, and Chromium (Firefox ESR if Chromium is not in that image). The sandbox is named `mom-desk-<agentId>`, labeled `miaofficemanager.desktop=1`, and bind-mounts that agent's computer home. It does not publish a port.

## Screen, preview, modal

- **Watch** shows frames. Pointer and keys do nothing.
- **Take control** sends input. Refused while `execution` is set, unless `waitingTakeover` is set (`computer handoff`).
- **Teach** is Take control plus a recording. Save asks for a name and when to use it.
- Opening the person panel does not boot. Start, opening the modal, or an agent `ensure` does.
- Viewers are a refcount. Preview and modal each hold one while mounted. Idle timing starts when the count hits zero and no agent command is in flight.

## Teach save

On save:

1. Playbook JSON in `hive/skills/<id>.json` with readable steps and replayable actions.
2. A bullet in `agents/<id>/memory/inbox.md` for the usual memory tidy, plus `memory/procedures/<slug>.md`.
3. `KnowledgeManager.ingestText` with a short summary. The full action list stays in the skill file.

`skills list|search|get` reads the store. `computer replay <id>` runs the stored actions on the caller's own desktop.

## Agent bridge

Agents do not call the hypervisor and do not open a socket. `resources/computer.cjs` writes `agents/<id>/computer/rpc/in/<id>.json`. ComputerService polls and writes `rpc/out/<id>.json`.

Commands: `status`, `ensure`, `exec`, `open`, `shot`, `handoff`, `replay`.

Spawn instructions include `YOUR COMPUTER` and `SHARED SKILLS` when that person's desktop is on. Paths are absolute and stable for the install. The office role is the template default. The owner turns a desktop on or off per person, on Access and when editing them. With it on, that person may use the desktop, the web tools, and the internet from their shell. With it off, those stay with Research.

## Lifecycle

| Event | Behavior |
|---|---|
| Agent `ensure`, preview Start, or modal open | Boot if this agent's microVM is not running |
| Already two running, one idle | Stop the least recently active idle machine, then boot |
| Already two running, both busy | Refuse with a clear detail string |
| Idle 15 minutes, no viewers, no execution | Stop the microVM. Home stays |
| App quit | Stop labeled desktops |
| Runtime missing | Detail says Micro Sandbox could not start. The office still runs |
| Agent archived | The microVM stops on the next idle pass or quit. Home stays |

## Security

- The microVM is the permission boundary for desktop work.
- No published host port. Frames and input go through the Micro Sandbox command channel in the main process.
- The renderer never receives the hypervisor.
- RPC files live in the agent's own hive folder. Ids are a tight character set so a request cannot escape that folder.
- Another program running as the owner can still see the agent's files. That matches the rest of the hive.

## Testing

- Admit / reclaim / idle rules, playbook build, skill files, memory note, knowledge summary.
- Service: Docker missing, image missing, cap of 2, idle stop, Take control fencing, teach save, RPC, replay.
- `computer.cjs` and `skills.cjs` round-trips against the file store.
- Profile hosts the preview; the office shell hosts the modal.
