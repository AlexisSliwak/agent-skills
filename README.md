# Create Game Journey App

An agent skill for designing, building and testing local game companions. Give it a game title or a set of rules and describe what the player needs help deciding. The agent can deliver a design for review or build a working app with editable source.

A player might collect any one of 48 items last. A teammate might know a fact that must stay off a shared screen. The skill asks what the player can actually observe, which conclusions follow and how the answer should change after a correction. Those decisions determine the interface.

## Install in Codex

With Node.js 22 or newer and npm, run this command from any folder.

```bash
npx create-game-journey-app@latest
```

The first run installs the skill on your computer. Run the same command again to update it. The installer writes a persistent copy, so the skill stays available after you clear the npm cache. It never creates a game, runs a background updater or enables automatic skill selection.

**Invoke it manually.** Select the skill in Codex or include `$create-game-journey-app` in your request. If it does not appear, restart Codex.

Open a separate workspace for the game. Try either request in Codex.

> Use $create-game-journey-app to design a companion for my tabletop game. I’ll supply the rules. Keep simultaneous choices private, show how to handle interrupted turns and stop after the design.

> Use $create-game-journey-app to build a local companion for [game, edition and platform]. Help me resume after a break, find remaining objectives in any order and correct mistakes without losing independent progress.

The [skill instructions](skills/create-game-journey-app/SKILL.md) also cover adapting an existing app. Keep the game project, private records and test material outside the skill directory.

## Manage installed skills

```bash
npx create-game-journey-app@latest list
npx create-game-journey-app@latest status
npx create-game-journey-app@latest update
npx create-game-journey-app@latest uninstall
```

- `list` shows bundled skills. Use `install`, `update`, `status` or `uninstall` followed by a skill name to select one. With no name, only `create-game-journey-app` is selected.
- `status` compares the installation with the requested package version. `update` requires an existing copy. `uninstall` removes only an unmodified npm-managed copy. Your game folders and saves are independent.
- For a fresh installation, the default parent is `~/.agents/skills`, or `$CODEX_HOME/skills` when configured. An existing copy in either the personal skills folder or the active Codex home (normally `~/.codex/skills`) is reused. If both exist, select one explicitly.
- Pass `--skills-dir` the absolute path of the **parent** directory. For example, use the following command when Codex reads skills from your home directory’s `.codex` folder. When using WSL with Windows Codex, select the Windows profile’s mounted skills directory.

```bash
npx create-game-journey-app@latest install --skills-dir "$HOME/.codex/skills"
```

The original unmodified standalone release can be upgraded in place. The installer stops for other unmanaged copies, Git checkouts, links, missing files or local edits. To keep personal changes, move the old folder outside Codex’s skills directories first. Install a clean copy and compare the files before carrying changes over.

If an update is interrupted, inspect the hidden `.create-game-journey-app.npx-work` folder beside the installation. Once no installer is running, preserve its contents outside the skills directory. If the original is missing, restore the `previous` folder under the original skill name before retrying.

## Use the source checkout

Each skill lives under [skills/](skills/). For a manual installation, copy only [the skill directory](skills/create-game-journey-app/) into your personal skills directory, including hidden starter files. Keep the repository itself in a separate development folder. Update manually copied files from the source checkout.

The following checks use Bash. From the repository root, enter the skill directory first.

```bash
cd skills/create-game-journey-app
```

## Check a decision offline

Use Python 3.10 or newer. This example runs offline with the standard library.

```bash
qa=assets/design/relay
python3 -I scripts/check_design.py "$qa/brief.json" "$qa/design.json" --explain
```

The checker reports two findings, one question and six cases. In the [ticket example](skills/create-game-journey-app/assets/design/relay/brief.json), an empty latch with a steady dial means **press**. The same latch during recharge means **wait**. After a break the player needs a fresh reading. A design that forgets the dial cannot distinguish those cases.

The check compares a proposed model with independently written cases. A pass covers the declared rules and examples. Verify the source material separately and [compare a running app with the same cases](skills/create-game-journey-app/references/design-check.md#check-the-running-app).

## Choose an implementation

Start with the [six-step design process](skills/create-game-journey-app/references/design.md). Trace each player question back to its rules and each rule forward to the decisions it affects.

- For a finite set of tasks, inspect the [catalog format](skills/create-game-journey-app/references/adapter.md) and the [switchboard example](skills/create-game-journey-app/assets/design/switchboard/brief.json).
- For a continuous rule, the [drawing example](skills/create-game-journey-app/references/design-check.md#implement-a-rule-outside-the-starter) derives every safe slider position, including the case where only one position works.
- For a public reference that must collect nothing, use the [design without player data](skills/create-game-journey-app/references/design-check.md#design-without-player-data).

## Generate and check a sample

From the skill directory with Python 3.10+ and Node 24, generate the fictional tile puzzle in a fresh temporary directory. This checks the catalog and runs the generated project's tests without starting services.

```bash
work=$(mktemp -d)
python3 -I scripts/create_project.py "$work/tiles" --slug tile-demo --catalog assets/cases/tiles
(
  cd "$work/tiles" || exit 1
  node ops/check-catalog.mjs --release
  node --test
)
```

If generation refuses a destination, choose a new directory outside the skill. For a running app, follow the [local Docker Compose setup](skills/create-game-journey-app/references/docker.md). The first build needs network access. The [browser checks](skills/create-game-journey-app/references/verification.md#exercise-real-interactions) use disposable test data.

To verify the skill from its directory, run the design tests and the full generated-project suite.

```bash
python3 -I scripts/test_design.py
python3 -I scripts/check_bundle.py --node
```

See [testing generality](skills/create-game-journey-app/references/verification.md#test-generality) for ways to expose missing mechanics, hidden assumptions and incorrect advice with unfamiliar rules.

## Test the npm package

Run `npm test` at the repository root with Git, Node.js 22 or newer and npm. The tests pack the release, install it with offline `npx` in a temporary home, compare all the original files and exercise updates and recovery. No npm login is required for testing.

To add a skill, create `skills/<name>/SKILL.md` with a matching name and set `policy.allow_implicit_invocation` to `false` in its `agents/openai.yaml`. Add the skill files to the Git index before packing. The packer reads tracked paths and executable bits from Git, bundles the working files, and preserves binary media and hidden templates. Keep personal data and credentials out of the collection.
