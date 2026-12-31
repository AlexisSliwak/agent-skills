# Agent Skills

A collection of Codex skills you can install and update individually with [`@alexissliwak/agent-skills`](https://www.npmjs.com/package/@alexissliwak/agent-skills). Each skill stays on your computer until you remove it. Codex uses it only when you explicitly select it or mention it by name.

## Available skills

| Skill | What it does |
| --- | --- |
| [`create-game-journey-app`](skills/create-game-journey-app/SKILL.md) | Design, build or test a local game companion using the rules and decisions that matter to the player. |

## Install in Codex

With Node.js 22 or newer and npm, list the available skills from any folder and install the one you want.

```bash
npx @alexissliwak/agent-skills@latest list
npx @alexissliwak/agent-skills@latest install create-game-journey-app
```

**Upgrading from `npx create-game-journey-app@latest`?** Run the new `install` command above. It recognizes the original npm package and upgrades an unmodified copy in place. Keep the existing directory and use the new package for future updates.

**Invoke the skill manually.** Select it in Codex or include `$create-game-journey-app` in your request. Restart Codex if the skill does not appear. Installation never runs a skill or schedules updates. Clearing the npm cache leaves your skills installed.

## Manage installed skills

```bash
npx @alexissliwak/agent-skills@latest status create-game-journey-app
npx @alexissliwak/agent-skills@latest update create-game-journey-app
npx @alexissliwak/agent-skills@latest uninstall create-game-journey-app
```

- Use a name from `list` after each command. When only one skill is bundled, its name is optional. With several skills, running the package without arguments lists them and commands that manage an installation require a name.
- `status` compares the installation with the requested package version. `update` requires an existing copy. `uninstall` removes only an unmodified npm-managed copy. Your game folders and saves are independent.
- For a fresh installation, the default parent is `~/.agents/skills`, or `$CODEX_HOME/skills` when configured. An existing copy in either the personal skills folder or the active Codex home (normally `~/.codex/skills`) is reused. If both exist, select one explicitly.
- Pass `--skills-dir` the absolute path of the **parent** directory. For example, use the following command when Codex reads skills from your home directory’s `.codex` folder. When using WSL with Windows Codex, select the Windows profile’s mounted skills directory.

```bash
npx @alexissliwak/agent-skills@latest install create-game-journey-app --skills-dir "$HOME/.codex/skills"
```

The original unmodified standalone release can be upgraded in place. The installer stops for other unmanaged copies, Git checkouts, links, missing files or local edits. To keep personal changes, move the old folder outside Codex’s skills directories first. Install a clean copy and compare the files before carrying changes over.

If an update is interrupted, inspect the hidden `.<skill-name>.npx-work` folder beside the installation. Once no installer is running, preserve its contents outside the skills directory. If the original is missing, restore the `previous` folder under the original skill name before retrying.

## Use the source checkout

Each skill lives under [skills/](skills/). For a manual installation, copy the desired skill directory into your personal skills directory, including hidden files. Keep the repository itself in a separate development folder. Update manually copied files from the source checkout.

## Create Game Journey App

Open a separate workspace for the game. Give the [skill](skills/create-game-journey-app/) a game title or a set of rules and describe what the player needs help deciding. Try either request in Codex.

> Use $create-game-journey-app to design a companion for my tabletop game. I’ll supply the rules. Keep simultaneous choices private, show how to handle interrupted turns and stop after the design.

> Use $create-game-journey-app to build a local companion for [game, edition and platform]. Help me resume after a break, find remaining objectives in any order and correct mistakes without losing independent progress.

A player might collect any one of 48 items last. A teammate might know a fact that must stay off a shared screen. The skill asks what the player can actually observe, which conclusions follow and how the answer should change after a correction. Keep game projects, private records and test material outside the skill directory.

The following checks use Bash. From the repository root, enter the skill directory first.

```bash
cd skills/create-game-journey-app
```

### Check a decision offline

Use Python 3.10 or newer. This example runs offline with the standard library.

```bash
qa=assets/design/relay
python3 -I scripts/check_design.py "$qa/brief.json" "$qa/design.json" --explain
```

The checker reports two findings, one question and six cases. In the [ticket example](skills/create-game-journey-app/assets/design/relay/brief.json), an empty latch with a steady dial means **press**. The same latch during recharge means **wait**. After a break the player needs a fresh reading. A design that forgets the dial cannot distinguish those cases.

The check compares a proposed model with independently written cases. A pass covers the declared rules and examples. Verify the source material separately and [compare a running app with the same cases](skills/create-game-journey-app/references/design-check.md#check-the-running-app).

### Choose an implementation

Start with the [six-step design process](skills/create-game-journey-app/references/design.md). Trace each player question back to its rules and each rule forward to the decisions it affects.

- For a finite set of tasks, inspect the [catalog format](skills/create-game-journey-app/references/adapter.md) and the [switchboard example](skills/create-game-journey-app/assets/design/switchboard/brief.json).
- For a continuous rule, the [drawing example](skills/create-game-journey-app/references/design-check.md#implement-a-rule-outside-the-starter) derives every safe slider position, including the case where only one position works.
- For a public reference that must collect nothing, use the [design without player data](skills/create-game-journey-app/references/design-check.md#design-without-player-data).

### Generate and check a sample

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

The full check prints game titles in several languages and creates symbolic links in a temporary folder. On Windows, use Python 3.15 or newer if you see `UnicodeEncodeError`. If Windows denies permission to create links (`WinError 1314`), run the check on Linux or in the WSL filesystem. Installing a skill with `npx` needs neither Python nor symbolic link privileges.

See [testing generality](skills/create-game-journey-app/references/verification.md#test-generality) for ways to expose missing mechanics, hidden assumptions and incorrect advice with unfamiliar rules.

## Test the npm package

Run `npm test` at the repository root with Git, Node.js 22 or newer and npm. The tests pack the release, install it with offline `npx` in a temporary home, compare all the original files and exercise updates and recovery. No npm login is required for testing.

To add a skill, create `skills/<name>/SKILL.md` with a matching name and set `policy.allow_implicit_invocation` to `false` in its `agents/openai.yaml`. Add the skill files to the Git index before packing. The packer reads tracked paths and executable bits from Git, bundles the working files, and preserves binary media and hidden templates. Keep personal data and credentials out of the collection.
