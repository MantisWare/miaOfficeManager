# Contained local model — Design

Date: 2026-12-09
Status: Approved in chat; awaiting spec review
Repo: miaOfficeManager

This replaces the runtime and download sections of `2026-12-09-local-hybrid-ai-design.md`. Grading, cloud fallback, the role ladder, and the text-and-vision catalog stay as that spec describes them.

## Goal

Small text and picture tasks run on a model this app starts itself. The process listens only on this computer, and it stops when the app quits. The person's installed Ollama, LM Studio, or any other local server is not used.

## Decisions

| Topic | Choice |
| --- | --- |
| Owner | The Electron main process. One child at a time. |
| Apple Silicon | MLX, via a private `uv`, a private Python, and a pinned `mlx-vlm`. |
| Windows and Intel Mac | llama.cpp `llama-server` with a GGUF. MLX cannot run there. |
| Weights | Hugging Face, into the app's data folder. The owner clicks Download. |
| When it starts | The first eligible task, when Settings is Auto or On, the choice fits free memory, and the owner has not stopped it this session. |
| When it stops | Quit, Off, a model change, Stop, or a failed start or call. |
| Live control | A chip on the right of the bottom bar: Pause, Stop, Restart. |
| Failure | That task uses the cloud. No prompt in the middle of the task. |

## Where the files go

Weights and the engine live under the app's user-data directory.

- `local-models/<offer-id>/mlx/` or `local-models/<offer-id>/gguf/`
- `local-engine/` for the private `uv` and `mlx-vlm` venv, or for `llama-server`

A manifest beside each folder lists every file and its size. The model is installed only when every file is present at that size. A download writes `name.partial`, continues with an HTTP range on the next Download, and renames the file when the size matches. An incomplete folder is not installed.

## Catalog

The offers stay Qwen2.5-VL 3B, 7B, and 32B. Suggestion is unchanged: the largest whose free-memory floor fits. Under 8 GiB free, the 3B is suggested and marked tight. Floors are 8 GiB, 14 GiB, and 28 GiB.

Apple Silicon downloads the 4-bit MLX snapshot:

| Model | Hugging Face repo |
| --- | --- |
| 3B | `mlx-community/Qwen2.5-VL-3B-Instruct-4bit` |
| 7B | `mlx-community/Qwen2.5-VL-7B-Instruct-4bit` |
| 32B | `mlx-community/Qwen2.5-VL-32B-Instruct-4bit` |

Windows and Intel Macs download one Q4_K_M GGUF:

| Model | Repo | File |
| --- | --- | --- |
| 3B | `ggml-org/Qwen2.5-VL-3B-Instruct-GGUF` | `Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf` plus `mmproj-Qwen2.5-VL-3B-Instruct-Q8_0.gguf` |
| 7B | `ggml-org/Qwen2.5-VL-7B-Instruct-GGUF` | `Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf` plus `mmproj-Qwen2.5-VL-7B-Instruct-Q8_0.gguf` |
| 32B | `bartowski/Qwen_Qwen2.5-VL-32B-Instruct-GGUF` | `Qwen_Qwen2.5-VL-32B-Instruct-Q4_K_M.gguf` plus `mmproj-Qwen_Qwen2.5-VL-32B-Instruct-f16.gguf` |

The Local model row says whether this computer will use MLX or GGUF. A selection runs only when that offer is installed and the free memory clears its floor. There is no text-only model and no fallback to one.

## Engine

The engine is downloaded once into `local-engine/`, on the same Download click as the weights when it is missing.

Apple Silicon: the app downloads the official `uv` binary for `aarch64-apple-darwin`. That `uv` installs a private Python and a venv, then installs a pinned `mlx-vlm`. The pin is one constant in the code, set to the stable release at implementation, and it does not float.

Windows and Intel Mac: the app downloads a pinned `llama.cpp` release archive that contains `llama-server` (or `llama-server.exe`) for that OS and unpacks it. The pin is the same kind of constant.

The person's Python, `PATH`, Ollama, and LM Studio are not consulted.

## Process

The server binds `127.0.0.1` on a port the app chooses. It never uses port 11434, and it never scans that port.

MLX is `mlx_vlm.server` from the private venv, pinned at mlx-vlm 0.8.4, with `--host 127.0.0.1`. llama.cpp is `llama-server --host 127.0.0.1 --port <port> -m <gguf> --mmproj <mmproj>`. Both chat at `POST /v1/chat/completions`. A picture is an OpenAI `image_url` part. The default MLX host is every interface, so the app always passes 127.0.0.1.

Startup waits until a one-word ping returns text. That wait may last up to 120 seconds, because a 32B load is slower than a later answer. If the port never opens or the ping does not return in that time, the process is stopped and the task uses the cloud.

After the server is ready, a text answer has 8 seconds and a picture answer has 20 seconds. Past that, the process is stopped and the task uses the cloud. The next eligible task may start it again, unless the owner has stopped it.

Pause keeps the process and sends every task to the cloud until Resume. Stop kills the process tree and leaves it down until Start. Restart kills it and starts it again now, and it comes back running rather than paused. Choosing another model stops the old process first. Settings Off does not start it.

Pause and Stop last until the owner changes them or quits. The next launch follows Settings again, so Auto starts on the first eligible task.

Quit stops the process from both `teardownAndQuit` and `will-quit`, and the stop is safe to call twice. On Windows the stop uses the existing process-tree kill, so the child does not outlive the app.

## Bottom bar

The chip sits on the right of the bottom bar, after the next-job chip and Hire. The message box on the left is unchanged.

The chip shows the model's short name and one state: starting, running, paused, or stopped. When Settings is Off it shows Off and offers no actions.

| State | Actions |
| --- | --- |
| Running | Pause, Stop, Restart |
| Paused | Resume, Stop, Restart |
| Stopped | Start |
| Starting | None until the state changes |
| Off | None |

## Failure

A stopped download, a full disk, a refused Hugging Face response, or an engine that does not install leaves the row failed and the model unready. The next Download resumes the same files. Work uses the cloud. The owner is not asked to fix it during a task.

A crash, a missed port, a missed ping, or a timed-out call stops the process and uses the cloud for that call.

## Tests

Unit tests use a stand-in process. They do not download weights and they do not start MLX.

- Apple Silicon resolves each offer to the MLX repo. Windows and an Intel Mac resolve the same offer to the GGUF file. The memory suggestion is the same on both.
- A partial file is not installed. Ready requires the weights and the engine.
- Start records the port. Pause leaves the process up and the next task chooses the cloud. Stop kills the tree and stays down until Start. Restart kills and starts. Quit calls the same stop.
- Both servers are called at `/v1/chat/completions` with an `image_url` part for a picture. The launch command binds `127.0.0.1`. No test and no runtime opens port 11434.
- The chip maps starting, running, paused, stopped, and Off onto the actions above.

## Non-goals

Shipping the weights or the engine inside the installer. Using a model the person already pulled into Ollama. An office with no cloud engine. A local-only mode. Keeping the process alive after quit.
