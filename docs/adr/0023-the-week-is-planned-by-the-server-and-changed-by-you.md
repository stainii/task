# 23. The week is planned by the server and changed by you

Date: 2026-12-27

## Status

Accepted. Resolves [#104](https://github.com/stainii/task/issues/104). Part of [#103](https://github.com/stainii/task/issues/103).

Amends [ADR-0003](0003-two-modules-with-package-visibility-as-the-boundary.md) (a new module),
[ADR-0004](0004-one-write-verb-two-clocks-offline-sync.md) (a second write verb),
[ADR-0012](0012-one-push-at-0730-derived-not-stored.md) (more than one push a day) and
[ADR-0014](0014-two-destinations-and-you-capture-by-typing.md) (two more destinations).

## Context

The overview says which task matters most. It does not say when to stop doing tasks. The author
named three problems: not starting, tasks taking all the time, and no view of the balance between
topics.

The answer is a week of **focus blocks**. A block is time for a topic, not a thing to finish. A
clickable prototype settled the screens: a day as a line, and a week as a grid of topics by day.

Three facts shape the model:

- **Plans change more often than they hold.** Moving a block is a normal act, not an exception.
- **Ticking off happens where there is no signal**, for example on a train.
- **This repository is public.** A real week shows when someone is not at home.

## Decision

### Blocks are data

Topics, block definitions, fixed hours and allowed moments live in the database. The app edits them.
No topic, person or hour is named in code, tests, fixtures or documents. The first week is loaded
once, from a file outside the repository.

### Focus gets its own module

A topic and a block are new aggregates with their own lifecycle, which is the test ADR-0003 used.
`focus` depends on no other module. `notification` asks it which blocks start now, through a query
port in the shape of `DueTasks`.

Blocks do show tasks, as the next section says. The **client** brings the two together, with the
tasks and the ranking it already holds, so `focus` never needs to read `task`.

### A block shows the tasks that belong to it

A block without a first step is easy to skip. So a topic says which open tasks its blocks show:

- **none**;
- **the tasks of one context**, so a guitar block can show the songs that are due for practice;
- **the rest**, which is what a tasks block shows. At most one topic does this.

*The rest* leaves out a context that belongs to an active topic, **except for tasks that are due
today or overdue**. Without that exception, an urgent task would disappear on a day when its topic
has no block. The order is always the overview's ranking.

The topic stores the context as a plain label. A task does not know about topics.

Ticking off a task in a block is ADR-0011's ordinary completion, made in place, so it means *now*. The
block shows how many of its tasks were completed during its time. That number is computed from the
tasks and never stored.

**The two are never ticked off together.** Completing the last task does not finish the block, and
finishing the block completes no task. An hour of guitar does not mean that every song was played.
When the time is up the block is over, even if tasks are left. That is the point of a block.

### A task due today may ask for a block's time

The author's rule is that a task due today goes before some topics and never before others. A topic
therefore says whether it **gives way** to tasks due today.

When a task is due today and no tasks block is left today, Focus shows a card with those tasks, which
can be ticked off right there. If a later block of today belongs to a topic that gives way, the card
offers to clear it, lowest priority first. Clearing is an ordinary focus change: a move to the first
free moment for a `RESCHEDULE` topic, and otherwise *not done* with the reason *tasks due today*.

So this needs no new kind of change, one undo restores it, and nothing happens without a tap. It
sends no push. Overdue tasks do not raise the card, for ADR-0012's reason.

*Refined by [#113](https://github.com/stainii/task/issues/113):*

- **A tasks block is left** while it is open and its time is not up. So a running one is left. One with only a label
  is left until its day is over.
- **A later block** is open and has not begun. One with only a label has begun at its reminder, or without one
  when its part of the day is over. That is its place on the line of the day.
- After a swap, the topic a block has now decides both.
- Between blocks of one topic, the earliest is offered first. After a tap the card offers the next one.
- The first free moment may also be today, by the owner's choice. **A block that was moved today is not offered again**, because clearing
  could then go back and forth between two moments of the same day.
- The user cannot pick *tasks due today* as a reason in the sheet or in the review.
- A postponed task does not raise the card.
- "Not now" is stored on the device, as a date. So it also hides a task that becomes due later that day.

### The server plans, and a change is what you did to the plan

Two kinds of data, with two owners:

| | made by | changes |
| --- | --- | --- |
| **planned block** | the server, from the base week | only when the base week is edited |
| **focus change** | the client, with its own id | never; it is append-only |

What a block looks like now is its plan with its changes applied. **That state is computed, not
stored.**

The rules for applying changes are ADR-0004's, and there are no others:

- Sort by the client's `dateTime`. The last writer wins per field. Equal times fall back on the id.
- A change may set the status, the reason, or the day and time.
- The reason belongs to the status it came with. A newer status replaces both.
- Undo is a change that voids another. The voided change no longer counts.
- A change id that is already stored is a no-op.

**An act that touches two blocks is one change.** *Done, counts for me too* is a change on the block
you did, and it names the block it replaces. The other block is *replaced* for as long as a change
that counts says so. One undo therefore restores both, and there is no half-finished state.

*Refined by [#112](https://github.com/stainii/task/issues/112):*

- **The replaced block belongs to the status it came with**, like the reason. So opening the block you did
  restores both as well.
- **What you did yourself stays done.** A block that is done itself does not become *replaced*.
- **A replaced block takes no time**, sends no push, and is not asked about in the review.
- **A swap is one change too.** It names the other block, and the two exchange their topics. Each block keeps its
  own day, time and length, so nothing new overlaps. A swap that is undone puts both back.
- **The definition moves with the topic**, because it holds the links below. So a block that got another topic also
  offers what that topic's block offers.
- **When the first of a pair is missed or not done, picking the other activity is the same swap.** The first moment
  then has the topic you did not pick, and keeps its status.
- **Both blocks count as changed when the base week is edited.** So planning leaves the other one alone too, until
  the change is undone.
- The server refuses a change that names a block of another week, or itself. An unknown block is a `404`. It does
  not check the links, as it does not check that a moment is free.

### Links between blocks are data

*Added by [#112](https://github.com/stainii/task/issues/112).*

A block definition may name three things: another **topic it counts for**, the definitions it may **stand in for**,
and the one it may **swap with**. The client offers what follows from that, and no rule in code names a topic.

- The links come from the file with the first base week. A one-off command can replace them later. The app shows them
  and cannot change them.
- **A save of the base week keeps the links that are stored**, whatever the edit says about them. A link to a topic
  or a block that the edit removes goes with it. Two blocks that are swapped can still go back.
- *Counts for* replaces the first open block of that topic in the week. A missed block is open, so it can be the
  one. The button names it before you tap.
- When that topic has no open block left, the block is simply done.
- The app does not offer to count for a topic that is paused.

A topic may also have **ideas**. A block shows one of them, with a button for another. Which one is not stored.
Ideas are part of the base week, so they are edited online only.

### Planning a week twice adds nothing

The server plans this week and next week. It does so hourly, at start-up, and when the base week is
saved. A week runs from Monday to Sunday in the configured zone.

A planned block's id is derived from its definition and its date. So planning is repeatable without
any memory of having run, and a block keeps its id when its definition is edited.

An edit to the base week reaches a planned block only if all three are true:

- it has not started;
- no change that counts exists for it;
- it is in this week or the next.

*Refined by [#109](https://github.com/stainii/task/issues/109):* planning compares the blocks with the base
week, and adds, changes or removes what differs. The hourly run and a save use the same code.

- **A block that has started is never added.** A topic that starts on Wednesday does not begin with a missed
  Monday.
- **A definition gives at most one block a week.** When its block of this week stays, because it has started
  or was changed, a new weekday counts from next week.
- **A block with only a label has no moment to start at.** It counts as started when its day is over.
- **A change that was undone does not hold a block.** When such a block is removed, its changes go with it.
  This is the only case in which a change is deleted.

Past blocks therefore never change. Fixed hours have no date and no history, so an old week is drawn
with today's fixed hours. That is accepted: they are background.

A block stores a day and a local time, not an instant. On the two days a year with a clock change,
18:00 stays 18:00.

### Missed is a fact you can compute

A block is **missed** when it is still open and its day is over. Nothing writes it down and no job
sets it. A missed block can still be ticked off or moved until its week ends.

The topic says what a missed block may do. `RESCHEDULE` offers a free moment in the same week.
`LAPSE` offers nothing. **The app never moves a block without a tap.** A change that moves a block
out of its week is refused, so a bad week does not become next week's debt.

Free moments are computed by the client only, from the week it holds. The server does not check that
a moment is free: the user may choose to overlap.

*Added by [#108](https://github.com/stainii/task/issues/108):*

- An allowed moment has a weekday and a time. It may name one topic and a maximum duration, and it may
  say that it costs free time.
- A moment is free when no other block and no fixed hour is there. A block that is *not done* or *replaced* takes
  no time. An allowed moment may say that it lies **during fixed hours**, such as sport in a lunch break.
  Then fixed hours do not make it taken. Without that mark, a moment inside working hours would never be
  offered.
- The offer is simply the earliest free moment, also when it costs free time. The offer says so.
- A `LAPSE` topic gets no proposals at all, before or after its block is missed. The user can still pick a
  day and a time.
- Moving a block that is *not done* opens it again, in the same change. One undo takes back both.
- A block with only a label takes no moment, because it has no hour.
- The server refuses a move past midnight, as it refuses a move to another week. The client also refuses a
  moment that has passed. The server does not, because an offline change may arrive late.

*Added by [#111](https://github.com/stainii/task/issues/111):*

- **The review starts at 21:00.** It asks about the open blocks of that day that end at 21:00 or earlier. The push,
  the review and the banner on Focus use this one rule.
- **A block with only a label is not asked about.** It has no end before its day is over. It is missed the next
  day, like any other.
- **The review of an evening stays until the next one starts**, so it does not empty at midnight. On a Monday there
  is no review before 21:00, because the week of Sunday is over.
- An answer in the review is an ordinary focus change.

### A day off asks nothing

*Added by [#129](https://github.com/stainii/task/issues/129).*

Any day of this week and the next can be turned off as a whole, also one that has passed.

- **It hides what is left undone**: the blocks that are open, missed or *not done*, and the fixed hours. A hidden block
  sends no push, is not in the evening review and does not count. A block that is *done* or *replaced* stays.
- **A block that you moved there after the day was turned off is an ordinary block.** You chose that day for it. One
  that was there before is hidden, also when it had been moved there. So a day off stores when it was turned off, and
  that is compared with the `dateTime` of the move that counts.
- **That moment is the client's clock**, like the `dateTime` of a change. Two acts on one device then always
  keep their order, also when that clock is wrong. Turning off a day that is off already keeps the first moment.
  Turning it on and off again sets a new one.
- **Hidden blocks still take part in replacing and swapping.**
- The app proposes no free moment on a day off, and the card about tasks due today does not show when today is off.
  Tasks do not change, and the 07:30 push stays.
- **It is stored by its date, apart from the base week, and it is not a focus change.** So no save and no planning turns
  a day on again. It changes no block, so turning the day on brings every block back with its changes.
- **It is written online only**, with `PUT` and `DELETE` on `/api/days-off/{day}`, like the base week. The days off come
  with the focus weeks, so a day still shows as off without a connection.

Focus is the only place to do it. Its day buttons cover both weeks, and its counts are those of the week on screen.

### Reading: the week as a whole, and no second stream

ADR-0004 kept templates off the patch model because full parity means *a second patch model, a
second outbox, a second stream and a second fold*. Focus needs offline writes, so it cannot take the
templates' way out. It pays for the outbox and the fold, and **not for the stream**.

The client fetches this week and next week as one answer: topics, fixed hours, allowed moments, and
days off, and planned blocks with their changes. It replaces what it held, as it does for templates. Changes still
waiting to be sent are kept and applied on top.

It fetches at start, when the radio returns, when the app is shown again, and after a change was
accepted. While Focus, Week or the evening review is on screen it also fetches every minute. So a second open device
follows within a minute.

There is no cursor, no epoch and no resync. The whole answer is about two weeks of blocks, and a
restored backup corrects itself at the next fetch.

### Writing: its own lane in the outbox

`POST /api/focus-changes` accepts one change. It falls under the `/api/` entry in nginx and the
`task-user` role, so ADR-0010 needs no edit. This was checked against `nginx.conf`.

Changes wait in a queue of their own, with ADR-0004's outcomes: `2xx` advances, `400` and `404`
drop, `401`, `403`, `5xx` and network stall. No order is needed between the two queues, because no
change refers to a task. A refused task patch therefore never holds up a tick on a block.

**Both `400` and `404` are shown here.** For tasks, a `404` is a client bug and stays quiet. Here it
has an honest cause: you ticked a block offline while its definition was removed on another device.
Refused changes appear in the band the overview already has. The queued count covers both queues.

*Added by [#106](https://github.com/stainii/task/issues/106):* Focus shows that band as well, for focus
changes only. A refused tick opens its block again, and this is the screen where you see that.

### The base week is written online only

Editing the base week is plain CRUD, unavailable without a connection. ADR-0004's reason for
templates holds here too: a rule keeps running while you are away.

Pausing a topic stops its planning. Removing a topic hides it and keeps its blocks, so old weeks
still add up.

*Added by [#109](https://github.com/stainii/task/issues/109):*

- **One save replaces the whole base week**, with `PUT /api/base-week`. Two topics can then change places, or
  hand over *the rest*, in one step. `POST /api/base-week/preview` says what the save would change in this week
  and the next, and saves nothing.
- **An edit names the base week it started from.** The server refuses it with a `409` when another device
  saved in the meantime. Without that, the edit would remove what the other device added.
- **The client reads the base week from the answer it holds already.** So the screen can be read without a
  connection.
- **Pausing or removing a topic also clears its blocks that are still to come**, by the three conditions
  above. A removed topic is sent only while the two weeks have a block of it.
- **Two topics cannot have the same name**, as in the file with the first week.

### Two folds, one set of fixtures

The client applies changes to show them at once. The server applies them to know which blocks are
open when it sends a push. The rules therefore exist in Java and in TypeScript, so they are pinned by
shared fixtures in `/focus-fixtures/`, as `/fold-fixtures/` does for tasks.

## Consequences

- The model is ready for the later rounds. A calendar conflict and an edit by chat are both ordinary
  changes or base week edits. Neither needs a new kind of write.
- The client's store gains a version, with stores for the held week and the second queue.
- A minute of delay between two open devices is accepted. There is one user.
- `/focus-fixtures/` is a second set of rules to keep equal on both sides. It is much smaller than
  the first: a few rules and a handful of fields.
- `docs/quality-bar.md` applies unchanged. A block's day and time go through the `Clock` bean and
  the `NOW` token.

## Alternatives considered

- **Focus blocks as tasks.** Rejected. A task is finished and a block passes. Overdue, postpone and
  importance would all need an exception, and ADR-0001 allows no subtypes.
- **Focus blocks as task templates.** Rejected. A template fires when work is due. A block has a time
  of day, a length and a move, and none of these exist on a trigger.
- **Sending focus changes down the existing patch stream.** Rejected. The stream and its sequence
  belong to `task`, which would have to carry another module's data.
- **A second stream.** Rejected. It buys less than a minute, for a second cursor and a second resync.
- **One queue for both kinds of write.** Rejected. It needs one item shape for two things, and it
  makes a stuck task patch block a tick for no reason.
- **Computing the week on the client from the base week.** Rejected. The server needs the blocks to
  send a push, and an edit to the base week would rewrite the past.
- **Storing the block's current state.** Rejected. It is a second copy that can disagree with the
  changes, and a week is small enough to compute on every read.
- **Planning single tasks in the week.** Rejected. It needs an expected duration for every task,
  which this project already dropped with TODO-001.
- **Ticking off a block and its tasks together.** Rejected. Each would then claim something the user
  did not say.
- **Moving a missed block automatically.** Rejected by the author's choice: the app proposes, the
  user moves.
