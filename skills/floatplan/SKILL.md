---
name: floatplan
description: Manage FloatPlan tasks, subtasks, and daily capacity planning via the 3-in-1 local integration (MCP Server, CLI, or loopback HTTP REST API). Requires the FloatPlan desktop app to be running with AI Tool Integration enabled.
---

# FloatPlan AI Integration

Integrate AI assistants and scripts with **FloatPlan** for **task & subtask management** and **daily capacity summaries** through three equivalent local channels:

- **Standard MCP Server**: `floatplan mcp`
- **CLI**: `floatplan cli ...`
- **Local HTTP REST API**: `http://127.0.0.1:21740/api/v1` (ports `21740..21760`) with Bearer Token

## Prerequisite

- The **FloatPlan desktop app must be running** with **Settings → General → AI Tool Integration** enabled.
- FloatPlan does **not** expose offline direct SQLite access. When the app is closed or AI Integration is turned off, all channels return `APP_NOT_RUNNING` with a clear error message.

## Quick Setup

1. Launch **FloatPlan**.
2. Open **Settings → General → AI Tool Integration** and enable the toggle.
3. Use the one-click copy buttons in Settings:
   - **MCP JSON**: Paste into your AI client's MCP configuration:
     ```json
     {
       "mcpServers": {
         "floatplan": {
           "command": "floatplan",
           "args": ["mcp"]
         }
       }
     }
     ```
     *(If `floatplan` is not on your `PATH`, use the full binary path copied from Settings.)*
   - **CLI Command**: Run `floatplan cli status` in your terminal to confirm the desktop app is reachable.
   - **HTTP API**: Copy the active base URL and Bearer Token from Settings (or read `<app_data_dir>/api.json`).

## MCP Tools Reference (12 Tools)

All 12 tools operate over the running FloatPlan instance for task, subtask, and daily capacity workflows:

| Tool | Purpose |
| --- | --- |
| `list_tasks` | List tasks (filterable by date, status, or visibility). |
| `get_daily_summary` | Return daily scheduled hours, capacity load, remaining capacity, and task counts. |
| `create_task` | Create a single task with optional priority, schedule/duration, and inline `subtasks`. |
| `batch_create_tasks` | Create multiple tasks (with optional inline `subtasks`) in a single call. |
| `update_task` | Update an existing task's title, priority, timing/estimate, or metadata. |
| `complete_task` | Mark a task as completed (or undo completion). |
| `soft_delete_task` | Soft-delete a task while keeping it recoverable. |
| `restore_task` | Restore a previously soft-deleted task. |
| `defer_task` | Defer a task to a later date or time. |
| `add_subtask` | Add a subtask to an existing task. |
| `toggle_subtask` | Toggle a subtask between pending and completed. |
| `delete_subtask` | Delete a subtask from its parent task. |
| `notify_task` | Update a focus slot state (`focusing`, `waiting`, `needs_attention`), pulse the Focus Capsule, and attach source app/window metadata for one-click switching. |

## CLI Cheat Sheet (`floatplan cli`)

Pass `--json` on any `floatplan cli` command for machine-readable JSON output.

```bash
# Health & daily capacity
floatplan cli status [--json]
floatplan cli summary [--json]

# Task management
floatplan cli list [--json]
floatplan cli add "<title>" [--subtask "<step>" ...] [--json]
floatplan cli batch-add --stdin [--json]
floatplan cli update <task_id> [options] [--json]
floatplan cli done <task_id> [--undo] [--json]
floatplan cli delete <task_id> [--json]
floatplan cli restore <task_id> [--json]
floatplan cli defer <task_id> [options] [--json]

# Subtask management
floatplan cli subtask add <task_id> "<title>" [--json]
floatplan cli subtask toggle <subtask_id> [--json]
floatplan cli subtask delete <subtask_id> [--json]

# Parallel focus slot notification & source-window binding
floatplan notify [<task_id>] [--state needs_attention|waiting|focusing] [--message "..."] [--json]
```

## HTTP REST API Quick Summary

- **Loopback only**: Binds strictly to `127.0.0.1` on ports `21740..21760` (default base URL: `http://127.0.0.1:21740/api/v1`).
- **Discovery**: The active port and Bearer Token are shown in **Settings → General → AI Tool Integration** and persisted for local tools in `<app_data_dir>/api.json`.
- **Authentication**: Send `Authorization: Bearer <token>` on every request.
- **Scope**: Mirrors the same task, subtask, and daily capacity summary operations as the MCP server and CLI.

## Recommended AI Assistant Workflows

1. **Check capacity before scheduling**: Always call `get_daily_summary` (or `floatplan cli summary --json`) before adding or deferring tasks so you respect the user's daily time budget and avoid silent overload.
2. **Break complex work into inline subtasks**: When planning multi-step work, pass inline `subtasks` to `create_task` / `batch_create_tasks` (or repeatable `--subtask` flags with `floatplan cli add`) rather than flooding the top-level task list.
3. **Prefer `soft_delete_task` over destructive changes**: When removing or replacing obsolete items, use `soft_delete_task` so the user (or `restore_task`) can recover them if needed.
4. **Handle `APP_NOT_RUNNING` clearly**: Never attempt direct SQLite file reads or writes. If any tool or CLI call returns `APP_NOT_RUNNING`, pause and ask the user to launch FloatPlan and ensure **Settings → General → AI Tool Integration** is enabled before retrying.
