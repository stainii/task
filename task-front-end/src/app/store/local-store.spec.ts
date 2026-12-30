import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';

import { BlockDefinition, FocusWeeks, NO_LINKS, Topic } from '../domain/focus';
import { FocusChange } from '../domain/focus-changes';
import { aChange, aDefinition, aQueuedChange, aTopic, someWeeks } from '../domain/focus.mother';
import { TaskPatch } from '../domain/task';
import { TaskTemplate } from '../domain/template';
import { aTemplate } from '../domain/template.mother';
import { LocalStore } from './local-store';

/**
 * The store's own tests. What they cannot reach is the browser itself — a real service worker, a
 * real eviction, a real process kill — which is what Playwright (#64) is for. What they can reach,
 * and what actually goes wrong, is the bookkeeping: an edit that is visible but unqueued, a queue
 * that comes back in the wrong order, and a prune that takes an unsent patch with it.
 */

const TASK = '11111111-1111-1111-1111-111111111111';

function patch(id: string, dateTime: string, changes: Record<string, string | null>): TaskPatch {
  return { id, taskId: TASK, dateTime, sequence: null, voids: null, changes };
}

/** A creation patch carries every field, because the fold replays from it. */
const CREATED = patch('aaaaaaaa-0000-0000-0000-000000000001', '2026-03-01T08:00:00Z', {
  name: 'Buy bread',
  creationDateTime: '2026-03-01T08:00:00Z',
  startDate: '2026-03-01',
  dueDate: null,
  context: 'Personal',
  importance: 'IMPORTANT',
  description: null,
  status: 'OPEN',
});

const RENAMED = patch('aaaaaaaa-0000-0000-0000-000000000002', '2026-03-02T08:00:00Z', {
  name: 'Buy sourdough',
});

const COMPLETED = patch('aaaaaaaa-0000-0000-0000-000000000003', '2026-03-03T08:00:00Z', {
  status: 'COMPLETED',
  completedOn: '2026-03-03',
});

describe('the local store', () => {
  let store: LocalStore;

  beforeEach(async () => {
    // A fresh factory per test, so nothing shares a database with anything else.
    globalThis.indexedDB = new IDBFactory();
    store = new LocalStore();
    await store.ready();
  });

  it('folds a patch this device made and queues it for sending', async () => {
    const task = await store.recordLocalPatch(CREATED);

    expect(task?.name).toBe('Buy bread');
    expect(await store.task(TASK)).toEqual(task);
    expect(await store.pending()).toEqual([CREATED]);
  });

  it('refolds rather than applying forward, so a late patch does not win a field it should lose', async () => {
    await store.recordLocalPatch(CREATED);
    await store.recordLocalPatch(
      patch('aaaaaaaa-0000-0000-0000-000000000009', '2026-03-05T08:00:00Z', { name: 'Tuesday' }),
    );
    // Written on Monday, offline, and only now arriving.
    await store.receivePatches([
      patch('aaaaaaaa-0000-0000-0000-00000000000a', '2026-03-04T08:00:00Z', { name: 'Monday' }),
    ]);

    expect((await store.task(TASK))?.name).toBe('Tuesday');
  });

  it('gives tasks and templates of one context one spelling, and stores what was sent', async () => {
    const lowerCase = patch('aaaaaaaa-0000-0000-0000-000000000004', '2026-03-02T08:00:00Z', {
      context: 'guitar ',
    });
    await store.receivePatches([CREATED, lowerCase]);
    await store.replaceTemplates([
      aTemplate({ context: 'Guitar' }),
      aTemplate({ context: 'Guitar' }),
    ]);

    expect((await store.tasks()).map((task) => task.context)).toEqual(['Guitar']);
    expect((await store.task(TASK))?.context).toBe('Guitar');
    expect((await store.templates()).map((template) => template.context)).toEqual([
      'Guitar',
      'Guitar',
    ]);
    expect(await store.contexts()).toEqual(['Guitar']);
    expect((await store.task(TASK))?.history.at(-1)?.changes).toEqual({ context: 'guitar ' });
  });

  it('treats a patch id it already holds as a no-op rather than queueing it twice', async () => {
    await store.recordLocalPatch(CREATED);
    await store.recordLocalPatch(CREATED);

    expect(await store.pending()).toEqual([CREATED]);
    expect((await store.task(TASK))?.history).toHaveLength(1);
  });

  it('does not queue patches that came from the server', async () => {
    await store.receivePatches([
      { ...CREATED, sequence: 1 },
      { ...RENAMED, sequence: 2 },
    ]);

    expect((await store.task(TASK))?.name).toBe('Buy sourdough');
    expect(await store.pending()).toEqual([]);
  });

  it('holds patches whose creation patch has not arrived, and produces the task when it does', async () => {
    await store.receivePatches([RENAMED]);
    expect(await store.task(TASK)).toBeNull();
    expect(await store.tasks()).toEqual([]);

    await store.receivePatches([CREATED]);
    expect((await store.task(TASK))?.name).toBe('Buy sourdough');
  });

  it('keeps the outbox, in order, across a lost connection', async () => {
    await store.recordLocalPatch(CREATED);
    await store.recordLocalPatch(RENAMED);
    await store.recordLocalPatch(COMPLETED);

    // As close to a browser kill as a test can get: drop the connection, open the database again.
    await store.close();
    const reopened = new LocalStore();
    await reopened.ready();

    expect((await reopened.pending()).map((queued) => queued.id)).toEqual([
      CREATED.id,
      RENAMED.id,
      COMPLETED.id,
    ]);
    expect((await reopened.task(TASK))?.status).toBe('COMPLETED');
  });

  it('stops sending a patch without forgetting it happened', async () => {
    await store.recordLocalPatch(CREATED);
    await store.recordLocalPatch(RENAMED);

    await store.stopSending(CREATED.id);

    expect(await store.pending()).toEqual([RENAMED]);
    expect((await store.task(TASK))?.name).toBe('Buy sourdough');
  });

  describe('the one-day horizon on closed tasks', () => {
    it('discards a task closed more than a day ago, with its history', async () => {
      await store.receivePatches([CREATED, RENAMED, COMPLETED]);

      const pruned = await store.pruneClosedTasks(new Date('2026-03-04T09:00:00Z'));

      expect(pruned).toBe(1);
      expect(await store.tasks()).toEqual([]);
      // The history goes too, which is what makes undo have a horizon at all.
      expect(await store.task(TASK)).toBeNull();
    });

    it('keeps a task closed within the day, because undo is the immediate "oh no"', async () => {
      await store.receivePatches([CREATED, RENAMED, COMPLETED]);

      expect(await store.pruneClosedTasks(new Date('2026-03-03T20:00:00Z'))).toBe(0);
      expect(await store.tasks()).toHaveLength(1);
    });

    it('dates a task closed by voiding its creation patch from the void', async () => {
      // There is no status patch to read the closing moment off, so the void itself is the moment.
      const undone = {
        ...patch('aaaaaaaa-0000-0000-0000-00000000000f', '2026-03-02T09:00:00Z', {}),
        voids: CREATED.id,
      };
      await store.receivePatches([CREATED, undone]);
      expect((await store.task(TASK))?.status).toBe('COMPLETED');

      expect(await store.pruneClosedTasks(new Date('2026-03-03T08:59:00Z'))).toBe(0);
      expect(await store.pruneClosedTasks(new Date('2026-03-03T09:01:00Z'))).toBe(1);
    });

    it('never discards an open task, however old', async () => {
      await store.receivePatches([CREATED]);

      expect(await store.pruneClosedTasks(new Date('2027-01-01T00:00:00Z'))).toBe(0);
      expect(await store.tasks()).toHaveLength(1);
    });

    it('never discards a task whose patch is still waiting to be sent', async () => {
      await store.receivePatches([CREATED, RENAMED]);
      await store.recordLocalPatch(COMPLETED);

      // Long past the horizon, but the completion has never reached the server: pruning here
      // deletes the body of a request nobody has made.
      expect(await store.pruneClosedTasks(new Date('2027-01-01T00:00:00Z'))).toBe(0);
      expect(await store.pending()).toEqual([COMPLETED]);
    });

    it('never discards a task the rejected-changes band is still speaking for', async () => {
      // The band's hardest case is a rejected **completion**, whose task is closed and therefore on
      // the prune's list — and the row's name and act both come out of that history. Pruning it
      // would take the notice down by deleting the only thing that can say what was lost
      // ([#58](https://github.com/stainii/task/issues/58)). The outbox no longer holds the patch,
      // by construction: it was dropped, which is what put it on this list.
      await store.receivePatches([CREATED, RENAMED, COMPLETED]);
      await store.recordFailure({
        patchId: COMPLETED.id,
        taskId: TASK,
        status: 400,
        at: '2026-03-03T09:00:00Z',
      });

      expect(await store.pruneClosedTasks(new Date('2027-01-01T00:00:00Z'))).toBe(0);
      expect(await store.task(TASK)).not.toBeNull();
    });

    it('discards it once the notice has been dealt with', async () => {
      await store.receivePatches([CREATED, RENAMED, COMPLETED]);
      await store.recordFailure({
        patchId: COMPLETED.id,
        taskId: TASK,
        status: 400,
        at: '2026-03-03T09:00:00Z',
      });

      await store.forgetFailure(COMPLETED.id);

      expect(await store.pruneClosedTasks(new Date('2027-01-01T00:00:00Z'))).toBe(1);
    });
  });

  describe('the last context captured into', () => {
    it('survives the tab that learned it', async () => {
      // ADR-0018's fallback when you are not standing in a context: *the last one used*. Durable
      // rather than in memory, because the commonest capture is the first one after opening the
      // app, which is exactly the moment an in-memory answer has already been forgotten.
      await store.setLastContext('housagotchi');
      await store.close();

      expect(await store.lastContext()).toBe('housagotchi');
    });

    it('has no answer before anything has been captured', async () => {
      expect(await store.lastContext()).toBeNull();
    });
  });

  describe('the sync state it holds for #56', () => {
    it('remembers the cursor and the last successful sync across a connection', async () => {
      await store.setCursor({ epoch: 3, sequence: 41 });
      await store.setLastSyncedAt('2026-03-05T09:00:00Z');
      await store.close();

      expect(await store.cursor()).toEqual({ epoch: 3, sequence: 41 });
      expect(await store.lastSyncedAt()).toBe('2026-03-05T09:00:00Z');
    });

    it('has no cursor before the first sync, which is what makes first run first run', async () => {
      expect(await store.cursor()).toBeNull();
    });

    describe('a resync', () => {
      it('drops what came from the server', async () => {
        await store.receivePatches([CREATED, RENAMED]);
        await store.setCursor({ epoch: 3, sequence: 41 });

        await store.resetForResync();

        expect(await store.tasks()).toEqual([]);
        // No cursor, so the next connection takes a snapshot — in the server's new lineage.
        expect(await store.cursor()).toBeNull();
      });

      it('keeps the outbox, and keeps the task its patches fold into visible', async () => {
        await store.recordLocalPatch(CREATED);
        await store.receivePatches([RENAMED]);

        await store.resetForResync();

        // The unsent creation survives with its task: a resync is caused by the *server* losing
        // history, and it may not take this device's unsent work with it.
        expect(await store.pending()).toEqual([CREATED]);
        expect((await store.task(TASK))?.name).toBe('Buy bread');
        // The server's own patch went, so the rename is gone until the snapshot brings it back.
        expect((await store.task(TASK))?.history).toHaveLength(1);
      });
    });
  });

  /**
   * **Templates are held, not patched** — the client reads them offline (the reminding list, the
   * omnibox rows, and the render behind *"I already did this"*) and writes them only online, per
   * `CONTEXT.md`. So the store keeps the server's answer verbatim, with no fold and no local model
   * to diverge from it.
   */
  describe('the templates it holds', () => {
    const BINS = aTemplate({ id: 'bins', name: 'Vuilbakken' });
    const BOILER = aTemplate({ id: 'boiler', name: 'Onderhoud ketels' });

    it('keeps what the server last said', async () => {
      await store.replaceTemplates([BINS, BOILER]);

      expect((await store.templates()).map((template) => template.id).sort()).toEqual([
        'bins',
        'boiler',
      ]);
    });

    /**
     * **Replace, never merge.** `GET /api/task-templates` answers with the whole list, so a
     * template that has been deleted — or that the author deactivated on another device — is
     * absent rather than marked. Merging would leave it on this device's reminding list for ever,
     * offering a ✓ against a rule that no longer exists.
     */
    it('forgets a template the server no longer lists', async () => {
      await store.replaceTemplates([BINS, BOILER]);

      await store.replaceTemplates([BINS]);

      expect((await store.templates()).map((template) => template.id)).toEqual(['bins']);
    });

    it('holds nothing before the first sync', async () => {
      expect(await store.templates()).toEqual([]);
    });
  });

  describe('the focus weeks it holds', () => {
    it('keeps the last answer whole, across a lost connection', async () => {
      const weeks = someWeeks({ topics: [aTopic()] });
      await store.replaceFocusWeeks(someWeeks({ topics: [aTopic(), aTopic()] }));
      await store.replaceFocusWeeks(weeks);
      await store.close();

      expect(await store.focusWeeks()).toEqual(weeks);
    });

    it('spells the context of a topic as its tasks do, and adds no context of its own', async () => {
      await store.receivePatches([CREATED]);
      await store.replaceFocusWeeks(
        someWeeks({
          topics: [
            aTopic({ shows: 'CONTEXT', context: 'personal ' }),
            aTopic({ shows: 'CONTEXT', context: 'Piano' }),
          ],
        }),
      );

      const topics = (await store.focusWeeks())?.topics;
      expect(topics?.map((topic) => topic.context)).toEqual(['Personal', 'Piano']);
      expect(await store.contexts()).toEqual(['Personal']);
    });

    it('reads weeks from before there were changes', async () => {
      const { monday, topics, fixedHours, blocks } = someWeeks();
      await store.replaceFocusWeeks({
        monday,
        topics,
        fixedHours,
        blocks,
      } as unknown as FocusWeeks);

      expect((await store.focusWeeks())?.changes).toEqual([]);
      expect((await store.focusWeeks())?.allowedMoments).toEqual([]);
      expect((await store.focusWeeks())?.daysOff).toEqual([]);
    });

    it('reads weeks from before they held the base week', async () => {
      const { id, name, active } = aTopic();
      const { monday, blocks, fixedHours, allowedMoments, changes } = someWeeks();
      await store.replaceFocusWeeks({
        monday,
        blocks,
        fixedHours,
        allowedMoments,
        changes,
        topics: [{ id, name, active, context: null }],
      } as unknown as FocusWeeks);

      const weeks = await store.focusWeeks();
      expect(weeks?.revision).toBeNull();
      expect(weeks?.topics).toMatchObject([{ id, removed: false, definitions: [] }]);
    });

    it('reads a topic from before there were ideas and links', async () => {
      const definition = { ...aDefinition(), links: undefined } as unknown as BlockDefinition;
      const topic = { ...aTopic(), ideas: undefined, definitions: [definition] };
      // A round trip through JSON leaves out what is undefined, as the answer of an older server did.
      const old = JSON.parse(JSON.stringify(topic)) as Topic;
      await store.replaceFocusWeeks(someWeeks({ topics: [old] }));

      const weeks = await store.focusWeeks();
      expect(weeks?.topics[0].ideas).toEqual([]);
      expect(weeks?.topics[0].definitions).toEqual([{ ...definition, links: NO_LINKS }]);
    });

    it('reads changes from before a block could move, stored and queued', async () => {
      const { id, blockId, dateTime, status, voids } = aChange();
      const old = { id, blockId, dateTime, status, voids } as FocusChange;
      await store.replaceFocusWeeks(someWeeks({ changes: [old] }));
      await store.recordFocusChange(aQueuedChange({ change: { ...old, id: 'queued' } }));

      const unsaid = { reason: null, day: null, start: null, replaces: null, swapsWith: null };
      expect((await store.focusWeeks())?.changes).toEqual([
        { ...old, ...unsaid },
        { ...old, id: 'queued', ...unsaid },
      ]);
    });
  });

  describe('the focus changes it holds', () => {
    const FIRST = aQueuedChange();
    const SECOND = aQueuedChange();
    const changesShown = async () => (await store.focusWeeks())?.changes;

    beforeEach(() => store.replaceFocusWeeks(someWeeks()));

    it('shows a change at once, and queues it in the order it was made', async () => {
      await store.recordFocusChange(FIRST);
      await store.recordFocusChange(SECOND);
      await store.close();

      expect(await changesShown()).toEqual([FIRST.change, SECOND.change]);
      expect(await store.pendingFocusChanges()).toEqual([FIRST, SECOND]);
      expect(await store.pendingCount()).toBe(0);
    });

    it('keeps showing a waiting change when the server’s answer does not have it yet', async () => {
      await store.recordFocusChange(FIRST);

      await store.replaceFocusWeeks(someWeeks());

      expect(await changesShown()).toEqual([FIRST.change]);
    });

    it('keeps showing an accepted change until the next answer', async () => {
      await store.recordFocusChange(FIRST);

      await store.focusChangeAccepted(FIRST);

      expect(await store.pendingFocusChanges()).toEqual([]);
      expect(await changesShown()).toEqual([FIRST.change]);
      await store.replaceFocusWeeks(someWeeks());
      expect(await changesShown()).toEqual([]);
    });

    it('stops showing a refused change, and remembers it', async () => {
      await store.recordFocusChange(FIRST);
      await store.recordFocusChange(SECOND);

      await store.focusChangeRefused(FIRST, 404);
      await store.close();

      expect(await changesShown()).toEqual([SECOND.change]);
      expect(await store.pendingFocusChanges()).toEqual([SECOND]);
      expect(await store.refusedFocusChanges()).toEqual([{ ...FIRST, status: 404 }]);
    });

    it('reads a refused change from before a block could swap', async () => {
      const { id, blockId, dateTime, status, reason, day, start, voids } = aChange();
      const old = { id, blockId, dateTime, status, reason, day, start, voids };
      const queued = aQueuedChange({ change: old as FocusChange });
      await store.recordFocusChange(queued);
      await store.focusChangeRefused(queued, 400);

      const [{ change }] = await store.refusedFocusChanges();
      expect(change).toEqual({ ...old, replaces: null, swapsWith: null });
    });

    it('queues a refused change again, at the back', async () => {
      await store.recordFocusChange(FIRST);
      await store.focusChangeRefused(FIRST, 400);
      await store.recordFocusChange(SECOND);

      await store.sendFocusChangeAgain(FIRST.change.id);
      await store.sendFocusChangeAgain('unknown');

      expect(await store.pendingFocusChanges()).toEqual([SECOND, FIRST]);
      expect(await store.refusedFocusChanges()).toEqual([]);
    });

    it('forgets a refused change', async () => {
      await store.recordFocusChange(FIRST);
      await store.focusChangeRefused(FIRST, 400);

      await store.forgetRefusedFocusChange(FIRST.change.id);

      expect(await store.refusedFocusChanges()).toEqual([]);
    });
  });

  /**
   * The two questions [#58](https://github.com/stainii/task/issues/58) asks of the outbox: **how
   * many are waiting**, for the appbar indicator, and **put this one back**, for the rejected band's
   * *Fix and retry*.
   */
  describe('the queue, counted and re-opened', () => {
    it('counts what is waiting without reading the patches', async () => {
      await store.recordLocalPatch(CREATED);
      await store.recordLocalPatch(RENAMED);

      expect(await store.pendingCount()).toBe(2);
    });

    it('stops counting one the server has taken', async () => {
      await store.recordLocalPatch(CREATED);
      await store.stopSending(CREATED.id);

      expect(await store.pendingCount()).toBe(0);
    });

    it('queues a dropped patch again, at the back', async () => {
      // *Fix and retry* on a refusal: the patch is still in the task's history, only its outbox
      // entry went. It rejoins at the **back** because the queue drains strictly in order and the
      // patches made since are newer intent — putting it in front would replay an old value over
      // them.
      await store.recordLocalPatch(CREATED);
      await store.stopSending(CREATED.id);
      await store.recordLocalPatch(RENAMED);

      await store.sendAgain(CREATED.id);

      expect(await store.pending()).toEqual([RENAMED, CREATED]);
    });

    it('does not queue a patch twice', async () => {
      await store.recordLocalPatch(CREATED);

      await store.sendAgain(CREATED.id);

      expect(await store.pending()).toEqual([CREATED]);
    });

    it('has nothing to queue again for a patch it does not hold', async () => {
      await store.sendAgain('aaaaaaaa-0000-0000-0000-00000000ffff');

      expect(await store.pending()).toEqual([]);
    });
  });

  it('empties everything on a hard reset', async () => {
    await store.recordLocalPatch(CREATED);
    await store.replaceTemplates([{ id: 'bins' } as unknown as TaskTemplate]);
    await store.replaceFocusWeeks(someWeeks());
    const refused = aQueuedChange();
    await store.recordFocusChange(refused);
    await store.focusChangeRefused(refused, 400);
    await store.recordFocusChange(aQueuedChange());

    await store.hardReset();

    expect(await store.tasks()).toEqual([]);
    expect(await store.pending()).toEqual([]);
    expect(await store.task(TASK)).toBeNull();
    expect(await store.cursor()).toBeNull();
    expect(await store.templates()).toEqual([]);
    expect(await store.focusWeeks()).toBeNull();
    expect(await store.pendingFocusChanges()).toEqual([]);
    expect(await store.refusedFocusChanges()).toEqual([]);
  });

  /**
   * **A newer version must be able to take over.** #61 is the first schema bump this store has ever
   * had, so this path had never run: a connection still on the old version makes the upgrading open
   * fire `blocked` and never `success`, the open rejects, and `storeUnavailable` takes the whole app
   * down — because this app *is* its store. Found by driving the real app, where an installed PWA
   * and a browser tab are two connections as a matter of course.
   */
  it('lets go when something asks for a newer version, instead of blocking it', async () => {
    await store.recordLocalPatch(CREATED);

    const upgraded = await new Promise<IDBDatabase | string>((resolve) => {
      const request = indexedDB.open(LocalStore.DATABASE, LocalStore.VERSION + 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve('errored');
      request.onblocked = () => resolve('blocked');
    });

    expect(upgraded).not.toBe('blocked');
    expect((upgraded as IDBDatabase).version).toBe(LocalStore.VERSION + 1);
    (upgraded as IDBDatabase).close();
  });

  it('records whether the browser granted persistent storage', async () => {
    const fresh = new LocalStore();
    expect(fresh.persistentStorageGranted).toBeNull();

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persist: () => Promise.resolve(true) },
    });
    await fresh.ready();

    expect(fresh.persistentStorageGranted).toBe(true);
  });
});
