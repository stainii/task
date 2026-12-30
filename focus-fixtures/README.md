# Focus fixtures

The rules for applying **focus changes** to a block, as
[ADR-0023](../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md) requires.

The rules exist twice. The client applies changes to show them at once. The server applies them to know
which blocks are open. Both suites run these files, so the two cannot drift apart: **no rule without a
fixture.**

## The file format

```jsonc
{
  "rule": "the one sentence this fixture exists to pin",
  "changes": [
    {
      "id": "…", "blockId": "…", "dateTime": "…Z",
      "status": "NOT_DONE", "reason": "FAMILY",
      "day": null, "start": null,
      "replaces": null, "swapsWith": null,
      "voids": null
    }
  ],
  "expected": { "status": "NOT_DONE", "reason": "FAMILY", "day": null, "start": null, "replaces": null }
}
```

- `changes` are all for one block, in the order they arrive. Both suites also apply them reversed and
  rotated, and expect the same answer.
- A change sets the `status`, or the `day` and `start`, or both. Or it only swaps, with `swapsWith`. Or it only
  `voids` another change. A `reason` needs the status `NOT_DONE`.
- `replaces` and `swapsWith` are the id of another block. `replaces` needs the status `DONE`.
- An expected `day` and `start` of null mean that the block is where it was planned.

## What blocks do to each other

A block can replace another one, or swap its topic with it. So the files in `together/` have several blocks of one
week, and say what becomes of each.

```jsonc
{
  "rule": "the one sentence this fixture exists to pin",
  "blocks": [{ "id": "…", "definitionId": "…", "topicId": "…", "day": "2026-05-13", "start": "18:00" }],
  "changes": [],
  "expected": [
    {
      "id": "…", "status": "REPLACED", "reason": null,
      "definitionId": "…", "topicId": "…",
      "day": "2026-05-13", "start": "18:00"
    }
  ]
}
```

- `blocks` and `expected` have the same order. The `changes` have the format above, for any of the blocks.
- An expected `day` and `start` are where the block is now.

## Where a block may move

The files in `moves/` pin the bounds of a move: its own week, and not past midnight. The client offers and
accepts no move outside them, and the server refuses one.

```jsonc
{
  "rule": "the one sentence this fixture exists to pin",
  "block": { "day": "2026-05-13", "minutes": 45 },
  "to": { "day": "2026-05-14", "start": "23:15" },
  "allowed": true
}
```

That the moment has not passed is a rule of the client alone, so no fixture holds it.

## Which blocks the evening review asks about

The files in `review/` pin which blocks the 21:00 push, the review and its banner are about: the open blocks of
that day that end at 21:00 or earlier.

```jsonc
{
  "rule": "the one sentence this fixture exists to pin",
  "evening": "2026-05-13",
  "block": { "day": "2026-05-13", "minutes": 60, "start": "18:00", "label": null, "reminder": null },
  "changes": [],
  "askedAbout": true
}
```

- `block` is the plan. The `changes` have the format above. The block has the id that ends in `aa`, and one that ends
  in `bb` is another block of the same week.

## Which blocks a day off hides

The files in `days-off/` pin which blocks a day off hides. The server sends no push for them and leaves them out of the
review. The client does not show or count them.

```jsonc
{
  "rule": "the one sentence this fixture exists to pin",
  "blocks": [{ "id": "…", "definitionId": "…", "topicId": "…", "day": "2026-05-13", "start": "18:00" }],
  "daysOff": [{ "day": "2026-05-13", "since": "2026-05-11T12:00:00Z" }],
  "changes": [],
  "hidden": ["…"]
}
```

- `since` is when the day was turned off. It is compared with the `dateTime` of the move that counts.
- `hidden` holds the ids of the hidden blocks, in the order of `blocks`.

## Running them

Adding a file adds a test on both sides. Both suites fail when they find no files.

- Java: `task-back-end/src/test/java/…/focus/domain/FocusFixtureTest.java`, `TogetherFixtureTest.java` for
  `together/`, `MoveFixtureTest.java` for `moves/`,
  `ReviewFixtureTest.java` for `review/` and `DaysOffFixtureTest.java` for `days-off/`
- TypeScript: `task-front-end/src/app/domain/focus-changes.fixtures.spec.ts`, `focus.fixtures.spec.ts` for `together/`,
  `free-moments.fixtures.spec.ts` for `moves/`, `evening-review.fixtures.spec.ts` for `review/` and
  `days-off.fixtures.spec.ts` for `days-off/`
