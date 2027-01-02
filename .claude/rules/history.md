---
paths:
  - 'app/history.js'
  - 'server/{history,hook}.mjs'
---

# History, undo and versions

## History

The clock button at the top right opens the History column (user), on every tab.
It shows the branches of a house and the saved versions of each: the house's own git repo, read and changed only through `server/history.mjs` (page side `app/history.js`).
Branches are for bigger ideas, such as another floor plan; an `option` is for alternatives within one design.
Everything in the house folder switches with the branch, reference files, lists and photobook included (user).
There are two kinds of commits (user).
Versions are made and named by the user (Save version: a commit `[VERSION] what they wrote`), and only those are listed, without the tag (commits made by hand in a terminal too, since they are no steps).
Steps make themselves and are not listed: all that you change for one message is one step (`server/hook.mjs`, before each message and after each answer, in every house you touched), and so is each thing the user does in the page (`EDITS` in `server/index.mjs`: a new kind of edit there needs an entry).
**Before you finish an answer that changed a house, write a few plain words on the change, as "Counter by the bed tapered", to `houses/<id>/.step.tmp`**: that is what Undo shows.
No names, addresses or anything private in it, since a house's repo may be public.
Do not commit in a house yourself, neither steps nor versions, unless asked.

Undo and Redo (Cmd+Z, Cmd+Shift+Z or Ctrl+Y anywhere outside a text field, and two buttons in the History column) walk along the steps and the lines drawn on the view as one row, by time (user; `stepTo` in `app/main.js`, `line` and `walk` in `server/history.mjs`).
They never take a commit out of the history: each adds one with the files as they were, so versions, redo and what has been pushed stay safe.
While you work on an answer they refuse.
So files can go back between two messages: read them again before editing, take it as the user's decision when a change of yours is gone, and do not bring it back.
Any edit ends redo, so do not touch a house just to note that something was undone.
The tool itself has no steps.

New branch starts from now or from an old version; Switch and New branch first make a step of whatever is in none yet.
Bringing a fix from one branch to another is your job, in the chat, on request; so is renaming branches.
Delete (user; a trash can), beside Switch, asks first in the column itself; the main branch and the open one have none.
The last version of a deleted branch stays under `refs/deleted/<hash>/<name>`: bring one back with `git branch <name> <that ref>` when the user asks.
Say which branch you are on when it matters: the `<viewer>` note names it.

The eye beside a version, not a click on its row (user: too easy by accident), only looks at it: the page reads it out of git as `houses/<id>@<commit>/...`, with today's kit and the same camera, changes no file and refuses edits (`past.v` in `app/units.js`; `api` in `app/main.js`).
The `<viewer>` note and the picture tools say so when an old version is showing: your edits are then on disk but not in the picture.
So a change to the kit should not break older houses without need; a version that no longer builds is marked in the list.
Paths to a house's files in the page go through `folder(house)`, and what is cached by file name through `readAs(house)`.
A house without a repo gets a button that starts one; the sample has no history of its own.
Bundles leave the tab out.
