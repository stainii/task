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
  "changes": [ { "id": "…", "blockId": "…", "dateTime": "…Z", "status": "DONE", "voids": null } ],
  "expected": { "status": "OPEN" }
}
```

- `changes` are all for one block, in the order they arrive. Both suites also apply them reversed and
  rotated, and expect the same answer.
- A change sets the `status`, or it `voids` another change. Never both.

Adding a file adds a test on both sides. Both suites fail when they find no files.

- Java: `task-back-end/src/test/java/…/focus/domain/FocusFixtureTest.java`
- TypeScript: `task-front-end/src/app/domain/focus-changes.fixtures.spec.ts`
