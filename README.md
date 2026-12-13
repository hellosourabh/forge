# Forge 0.3

Local CLI with parallel Cursor workers for trusted Git repositories. Node 22+, Git, Codex CLI and Cursor Agent are required. No npm install is needed. This version uses Node's built-in modules and a small stdio MCP server.

## Interactive mode

Run `npm link --offline --ignore-scripts` once in the Forge source directory to install the local command. Open a terminal in the project you want to work on and type `forge`. You can also run `node path/to/forge.mjs` directly. No arguments opens the prompt.

If Forge starts outside a checkout, enter `/open <path>` or `/open forge` to select the installed Forge source checkout. Opening a project resets the active chat and detects tests again.

Forge selects a mode for each message. Questions use Cursor Ask, planning requests use Cursor Plan and code reviews in Git projects go to Codex. Implementation requests enter the build pipeline, which handles planning, editing, checks, repairs and review. A request to plan and implement can run the whole pipeline in one turn.

Say “go ahead” immediately after a plan to implement it. Say “fix those” after a review to address the findings. Follow-up builds start from committed HEAD in a new worktree. When the checkout is clean, a review immediately after a build checks that build's worktree. Slash commands override routing for one message. The access setting controls permission prompts separately.

Try a conversation like this.

```text
› Where does this project validate email addresses?
› What edge cases does it miss?
› Plan a regression test for the second one.
› Go ahead.
› Review the changes.
```

In ask mode, the first request asks whether you trust this project and its worktrees. Confirm only for projects you trust. Cursor uses read-only ask mode to answer and resolve follow-ups. For edits, Forge displays the task and test command and requests confirmation in ask mode. If Cursor answers instead of proposing an edit, use `/build` followed by your goal. A build starts from clean committed HEAD in a fresh worktree. The original checkout stays unchanged even after tests pass. Use `/diff` to inspect the latest approved patch.

| Command | Action |
| --- | --- |
| `/open <path>` | Switch projects inside the terminal |
| `/push` | Publish the current committed branch to its HTTPS GitHub origin using Git Credential Manager |
| `/help` | List shortcuts and commands |
| `/ask`, `/plan`, `/review` | Ask, plan or inspect changes in read-only mode |
| `/build <goal>` | Propose an explicit build |
| `/test node --test`, `/workers 3` | Set checks and concurrency for this session |
| `/permissions` | Show the current access mode or change it with `ask` or `full` |
| `/status`, `/dashboard`, `/diff`, `/memory` | Inspect local status, results and project memory |
| `/new`, `/resume`, `/clear` | Reset context, select the last project chat or clear the screen |
| `/doctor`, `/exit` | Inspect installed tools or leave Forge |

Use Tab to complete commands, Up for history and Ctrl+C to cancel. Use Ctrl+Left and Ctrl+Right to move by word, Ctrl+W to delete the previous word and Backspace or Delete to edit one character. A trailing backslash continues input on another line. The last Cursor session ID per project is stored under `~/.forge` or `FORGE_HOME`. Cursor manages conversation history. Interactive builds pass `--trust` to Cursor once trusted. The build and review pipeline signs off only on changes in a worktree. Builds never publish automatically. Type `/push` or `push to github` in an interactive terminal to push the current committed branch. This uses browser authentication with Git Credential Manager credential storage disabled for this operation. In full access mode the explicit command proceeds immediately. Separate worktree edits are excluded. Git rejects non-fast-forward updates.

Checks are inferred for Laravel, Node projects with a test script, Rust, Go and projects with pytest.ini. For paths with spaces use JSON, for example `/test ["node","tests/my test.mjs"]`. An approved test command can execute project code. In ask mode only Forge's local evidence tool is explicitly preapproved in review and diagnosis sessions.

## Permissions and display

Use `/permissions` in Forge or `forge permissions` in the shell. The setting is stored in the user's Forge directory in permissions.json and applies to Forge projects, including scripted runs. A new installation defaults to ask. Standalone Cursor and Codex configuration stays unchanged.

- `/permissions ask` restores confirmation prompts, the Codex read-only sandbox and normal Cursor permissions.
- `/permissions full` starts builds automatically and lets both agents run unsandboxed commands without routine approval prompts. Cursor trusts the workspace and automatically approves MCP servers. Use this only with trusted projects, tools and test scripts. Commands can access files outside the checkout. Explicit denials, account permissions and OS restrictions still apply.

Use `forge permissions ask` or `forge permissions full` outside the UI. Reopen older sessions after changing modes elsewhere. Agent roles stay the same. Chat uses Cursor ask mode, Cursor builds in worktrees and Codex plans and reviews. Checks, evidence review and manual integration still apply.

Chat, plans and review summaries display Markdown emphasis and headings in the terminal. Inline code, fenced code and patch text preserve literal asterisks.

## Scripted use on Windows

From a PowerShell session where you normally run both agents, check their logins and run the offline suite.

```powershell
$forge = "$HOME\Documents\forge\forge.mjs"
node $forge doctor
codex login status
agent status
node --test "$HOME\Documents\forge\test.mjs"
```

If required, use the normal interactive sign-in flows with `agent login` and `codex login`. Doctor checks versions only. A successful login check does not guarantee permission to start a model session.

From the root of a clean committed checkout with a test suite, run one of these examples using the appropriate test command.

```powershell
node $forge run "Add regression coverage for empty search queries" -- node --test
node $forge run "Handle an empty customer list" -- php artisan test
```

Use an executable and separate arguments after --. No shell expansion, pipes or batch wrappers. Tests run at the worktree root. The checkout starts from HEAD without ignored dependencies, local environment files or build outputs. Use a trusted test entry point that prepares any necessary dependencies. Do not use production credentials or databases.

Override the agent executables with FORGE_CURSOR or FORGE_CODEX using absolute native executable paths or .mjs adapters. On Windows the default Cursor adapter starts the versioned Node bundle under LOCALAPPDATA. Forge defaults CODEX_HOME to the existing user .codex folder on Windows when unset.

## Parallel builds

```powershell
node $forge run "Add order export, its tests and documentation" --workers 3 -- php artisan test
```

The default is one worker. With --workers N, Codex can assign up to N independent tasks in one planning call. If the work is tightly coupled, Codex can return a single assignment. Each parallel worker starts from the same commit in a separate detached worktree. Workers cannot depend on unmerged edits from another worker.

Forge waits for the whole group and checks paths and patches before applying them to the integration worktree. A failed worker, empty patch, or overlapping path stops integration. Inspect worker-N.patch and worker-N directories in the run folder. Tests, repairs and review use the combined result. Corrections run sequentially so one worker can address issues across files. Extra workers use more local disk space and may increase Cursor consumption. The worktrees remain available for inspection.

## Live dashboard

In a second terminal in the same project, run `node $forge dashboard`. The display refreshes every second from local state. It opens on the newest run. Right goes to older runs and Left goes to newer ones. Tab cycles through Overview, Workers, History and Memory. Up and Down scroll. Press Q to leave the dashboard while the build continues. Use `node $forge dashboard --once` for a plain summary. Redirected output also selects this mode. An interrupted process can leave a stale stage in the last saved snapshot.

## Project memory

Codex records a reusable decision during review when applicable. Forge keeps it in the run's state.json. A note becomes available to later plans after the base is an ancestor of HEAD and all touched paths match the reviewed Git tree in HEAD. Applying a patch without committing does not activate its note. If any touched path changes, Forge skips the whole note. This is a conservative file check and cannot detect every change to project assumptions.

Use `node $forge memory` to list currently eligible notes or `node $forge memory "orders"` to search. Planning uses the three best distinct notes with matching words in the goal, prior task, note or paths. It sends only note text. No token budgets or model calls are used for retrieval. Notes stay local to the checkout path. Removing run data, moving the repository or pruning unreachable Git trees may make notes unavailable.

## Workflow

1. Forge creates a detached Git worktree in a unique sibling directory under .forge-runs/<repository>/<run-id>/work. Cursor explores in ask mode. A fresh read-only Codex run writes acceptance criteria and a plan.
2. Cursor edits the worktree. Forge executes your tests and gives failures to Cursor for two repairs. Another failure triggers a Codex diagnosis with on-demand access to logs and one guided repair.
3. Forge snapshots all non-ignored edits through the worktree Git index. Codex receives the goal, plan, changed paths, test status and evidence manifest. A run-specific MCP server provides original diffs and logs. No global MCP registration is needed. To attach an MCP client manually, use node with arguments forge.mjs, mcp and the absolute evidence directory.
4. Codex can request two revision rounds. Reviews after complete retrieval focus on changes since the previous review. The cumulative diff remains available. Failed checks, missing evidence retrieval, binary changes, unexpected HEAD changes and detected snapshot drift stop approval.
5. An accepted run prints approved-pending-human. Inspect state.json, changes.patch and the worktree. Nothing is automatically committed, merged, pushed or removed. From the original checkout, use git apply --check with the patch path before deciding whether to apply it. Keep the worktree until you have saved your changes.

## Context and limits

No application token cap or routine Codex polling. Each decision starts a new session. The evidence tool accepts an integer id and optional inclusive start and end lines. Omit id for the manifest. Forge records requested ranges, which verifies retrieval only. It cannot guarantee model comprehension, client-side delivery without truncation, or test adequacy. Provider context limits and usage policies still apply. Reported Codex turn usage is saved in state.json. No savings estimate is assumed.

Run data includes raw agent output, diffs and test logs. Protect it as source code. A worktree shares Git metadata and is not a security sandbox. Use trusted projects, agents and tests only. Review changes to tests themselves. Full mode disables agent sandboxing and approval prompts. On failure inspect state.json and the corresponding .err files before starting a new run. There is no automatic resume or cross-project recall.

## Verification

The local suite uses disposable Git repositories and simulated CLI processes with the real Forge runner and MCP subprocess. It covers failed tests and repair, revisions, escalation, incomplete evidence, changing files during review, persistent failures, a dirty checkout and patch applicability. It also checks concurrent execution, file collisions, worker failure, memory recall and invalidation, and simulated terminal keys. A live run requires working authentication and permissions for both providers.
