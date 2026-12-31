# Create Game Journey App

An agent skill for designing, building and testing local game companions. Give it a game title or a set of rules and describe what the player needs help deciding. The agent can deliver a design for review or build a working app with editable source.

A player might collect any one of 48 items last. A teammate might know a fact that must stay off a shared screen. The skill asks what the player can actually observe, which conclusions follow and how the answer should change after a correction. Those decisions determine the interface.

## Install in Codex

Use Bash and Git to clone the whole repository into your [personal skills directory](https://learn.chatgpt.com/docs/build-skills). Keep the hidden files in the starter. If you already have this skill, review that copy before installing another.

```bash
mkdir -p "$HOME/.agents/skills"
git clone https://github.com/AlexisSliwak/create-game-journey-app.git \
  "$HOME/.agents/skills/create-game-journey-app"
```

Open a separate workspace for the game. Try either request in Codex.

> Use $create-game-journey-app to design a companion for my tabletop game. I’ll supply the rules. Keep simultaneous choices private, show how to handle interrupted turns and stop after the design.

> Use $create-game-journey-app to build a local companion for [game, edition and platform]. Help me resume after a break, find remaining objectives in any order and correct mistakes without losing independent progress.

The [skill instructions](SKILL.md) also cover adapting an existing app. Keep the game project, private records and test material outside the skill directory.

## Check a decision offline

From the repository root, use Python 3.10 or newer. This example runs offline with the standard library.

```bash
qa=assets/design/relay
python3 -I scripts/check_design.py "$qa/brief.json" "$qa/design.json" --explain
```

The checker reports two findings, one question and six cases. In the [ticket example](assets/design/relay/brief.json), an empty latch with a steady dial means **press**. The same latch during recharge means **wait**. After a break the player needs a fresh reading. A design that forgets the dial cannot distinguish those cases.

The check compares a proposed model with independently written cases. A pass covers the declared rules and examples. Verify the source material separately and [compare a running app with the same cases](references/design-check.md#check-the-running-app).

## Choose an implementation

Start with the [six-step design process](references/design.md). Trace each player question back to its rules and each rule forward to the decisions it affects.

- For a finite set of tasks, inspect the [catalog format](references/adapter.md) and the [switchboard example](assets/design/switchboard/brief.json).
- For a continuous rule, the [drawing example](references/design-check.md#implement-a-rule-outside-the-starter) derives every safe slider position, including the case where only one position works.
- For a public reference that must collect nothing, use the [design without player data](references/design-check.md#design-without-player-data).

## Generate and check a sample

From the repository root with Python 3.10+ and Node 24, generate the fictional tile puzzle in a fresh temporary directory. This checks the catalog and runs the generated project's tests without starting services.

```bash
work=$(mktemp -d)
python3 -I scripts/create_project.py "$work/tiles" --slug tile-demo --catalog assets/cases/tiles
(
  cd "$work/tiles" || exit 1
  node ops/check-catalog.mjs --release
  node --test
)
```

If generation refuses a destination, choose a new directory outside the skill. For a running app, follow the [local Docker Compose setup](references/docker.md). The first build needs network access. The [browser checks](references/verification.md#exercise-real-interactions) use disposable test data.

To verify the skill itself from the repository root, run the design tests and the full generated-project suite.

```bash
python3 -I scripts/test_design.py
python3 -I scripts/check_bundle.py --node
```

See [testing generality](references/verification.md#test-generality) for ways to expose missing mechanics, hidden assumptions and incorrect advice with unfamiliar rules.
