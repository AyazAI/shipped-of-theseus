# Shipped of Theseus

**Your codebase is a ship. See which planks an AI cut, and which ones went overboard.**

![The aider project as a ship. Red planks are lines from commits labelled as AI, pale planks are everything else, and replaced lines sink to the sea floor.](demo.gif)

**[Open it](https://ayazai.github.io/shipped-of-theseus/)**, pick your repo folder, and watch its history replay. Each plank is a real line of code. Red ones came from a commit that says an AI helped. When a line gets replaced, its plank falls off and sinks.

- **Read the lost lines.** Point at any plank to see the line, when it was written, how long it lasted and the commit that removed it.
- **Compare fairly.** New code has had less time to be replaced, so the page also compares AI lines and other lines at the same age.
- **Save a picture** of your ship.

Nothing to install, no account and no API key. Your code stays on your computer: the page's security policy blocks it from contacting any server. You can also download `index.html` and use it offline.

## What it can't see

- It only knows a line came from an AI if the commit says so, for example with `Co-Authored-By: Claude` or an author ending in `(aider)`. Autocomplete, pasted chat answers and unlabelled commits land in "everything else". **That group is not the same as "written by people".**
- If a commit is labelled, all of its lines count as AI, even the ones a person typed. If someone later edits a line, it becomes theirs.
- Squashing or rebasing changes which commit a line belongs to, and can drop the label.
- A lost plank is not a bad plank. Code gets replaced because plans change, and bad code can stay for years.
- Please don't use it to judge people. It shows no names for that reason. Commit titles are shown as written.

## How it counts

The page reads `.git` directly, with its own small reader for git's pack files. It walks every commit that your current branch can reach, including both sides of merges, and follows each line from the commit that wrote it to the commit that removed it.

- Changing a line's spacing, renaming its file, or moving a block of three or more lines in one commit doesn't count as removing it.
- Blank lines and lone brackets are skipped. So are docs, data files, lock files, minified files, files over 1 MB and folders such as `node_modules`, `vendor` and `dist`.
- The ship is an even sample: one plank is every *k*-th line, and the page tells you *k*. The percentages use all the lines.
- The same-age comparison is a Kaplan-Meier curve, the method used in medical studies when people have been followed for different lengths of time. Lines written together tend to be removed together, so treat small gaps as noise.

**Checked against git.** With block moves switched off, it picked the same commit as `git blame -w` for 97 to 98% of lines in sampled files from four public projects. The rest are mostly places where a change can be lined up in more than one way.

**Speed.** In our tests in Node, a project with 13,000 commits took about 10 seconds. One with 11,700 commits and 1.5 million lines of code took about 45 seconds and 900 MB of memory.

**Won't open:** SHA-256 repos, reftable repos, linked worktrees and some partial clones. Shallow clones open, with a warning.

## The example ships

| Project | AI lines still there | Everything else | Same age: AI, everything else |
| --- | --- | --- | --- |
| Aider-AI/aider | 59% | 48% | 59%, 51% after 365 days |
| simonw/datasette | 80% | 55% | 77%, 79% after 180 days |
| anthropics/claude-agent-sdk-python | 87% | 83% | 81%, 80% after 365 days |

Counted on 23 December 2026 by this tool, from labels these projects chose to add. The examples contain a small sample of lines from [aider](https://github.com/Aider-AI/aider) (Apache 2.0), [Datasette](https://github.com/simonw/datasette) (Apache 2.0) and the [Claude Agent SDK for Python](https://github.com/anthropics/claude-agent-sdk-python) (MIT).

## Similar tools

If you want numbers in your terminal or in CI, use one of these: [git-halflife](https://github.com/Nithinfgs/git-halflife), [git-ai-lens](https://github.com/Liuese0/git-ai-lens) and [causari](https://github.com/croviatrust/causari) all measure how much AI code survives. The ship idea owes its name to [git-of-theseus](https://github.com/erikbern/git-of-theseus), which charts how a repo's code ages. For a large study, read [Will It Survive?](https://arxiv.org/abs/2601.16809).

## Build it

```
npm install
npm test          # needs git
npm run build     # writes index.html
```

`src/git.js` reads the repo, `src/walk.js` follows the lines, `src/who.js` holds the AI labels, and `src/ship.js` draws. Missing an AI tool? Add it to `src/who.js`.

MIT licence. Built with Claude. Uses [fflate](https://github.com/101arrowz/fflate) (MIT), and the fonts Big Shoulders Stencil and Schibsted Grotesk (OFL).
