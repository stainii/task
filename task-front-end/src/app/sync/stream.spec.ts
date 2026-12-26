import { FetchEventSourceInit } from '@microsoft/fetch-event-source';
import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NOW } from '../clock';
import { Snapshot } from '../domain/sync';
import { Task, TaskPatch } from '../domain/task';
import { LocalStore } from '../store/local-store';
import { AuthService } from './auth';
import { EVENT_SOURCE, PatchStream } from './stream';
import { SyncApi } from './sync-api';
import { SyncStatus } from './sync-status';
import { radio, until } from '../testing';

/**
 * The read side: the boot path, the resume, and the resync.
 *
 * This is the least observable mechanism in the whole contract — the connection ends by design
 * several times an hour, and a resume that quietly skips a patch produces two devices that disagree
 * with no error anywhere. So the fake transport here is driven the way the real one behaves,
 * including the part that surprises: a clean close is the *normal* case, not the end.
 */

const TASK_A = '11111111-1111-1111-1111-111111111111';
const TASK_B = '22222222-2222-2222-2222-222222222222';

function creation(id: string, taskId: string, name: string, dateTime: string): TaskPatch {
  return {
    id,
    taskId,
    dateTime,
    sequence: null,
    voids: null,
    changes: {
      name,
      creationDateTime: dateTime,
      startDate: '2026-03-01',
      dueDate: null,
      context: 'Personal',
      importance: 'IMPORTANT',
      description: null,
      status: 'OPEN',
    },
  };
}

const A_CREATED = creation(
  'aaaaaaaa-0000-0000-0000-000000000001',
  TASK_A,
  'Buy bread',
  '2026-03-01T08:00:00Z',
);
const B_CREATED = creation(
  'bbbbbbbb-0000-0000-0000-000000000001',
  TASK_B,
  'Call the plumber',
  '2026-03-02T08:00:00Z',
);
const A_RENAMED: TaskPatch = {
  id: 'aaaaaaaa-0000-0000-0000-000000000002',
  taskId: TASK_A,
  dateTime: '2026-03-03T08:00:00Z',
  sequence: 41,
  voids: null,
  changes: { name: 'Buy sourdough' },
};

/** One connection at a time, driven by hand — the same shape `fetchEventSource` presents. */
class FakeTransport {
  readonly urls: string[] = [];
  readonly headers: Record<string, string>[] = [];
  private open: {
    init: FetchEventSourceInit;
    done: () => void;
    failed: (error: unknown) => void;
  } | null = null;

  readonly source = (input: RequestInfo, init: FetchEventSourceInit): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      this.urls.push(String(input));
      this.headers.push({ ...init.headers });
      this.open = { init, done: resolve, failed: reject };
      // The library resolves rather than rejects when the caller aborts.
      init.signal?.addEventListener('abort', () => resolve());
    });

  get connections(): number {
    return this.urls.length;
  }

  async accept(status = 200): Promise<void> {
    const connection = this.require();
    try {
      await connection.init.onopen?.(
        new Response(null, { status, headers: { 'content-type': 'text/event-stream' } }),
      );
    } catch (error) {
      // Faithful to the library: `onopen` throwing goes to `onerror`, and an `onerror` that throws
      // rejects the whole call. That is how this client switches the library's retry off.
      this.raise(error);
    }
  }

  emit(event: string, data: string, id = ''): void {
    this.require().init.onmessage?.({ event, data, id });
  }

  /** The server closing the stream cleanly, which it does every 15–30 minutes by design. */
  closeCleanly(): void {
    const connection = this.require();
    this.open = null;
    connection.done();
  }

  /** The socket dying. */
  drop(): void {
    this.raise(new Error('connection reset'));
  }

  private raise(error: unknown): void {
    const connection = this.require();
    this.open = null;
    try {
      connection.init.onerror?.(error);
      connection.failed(error);
    } catch (thrown) {
      connection.failed(thrown);
    }
  }

  private require(): {
    init: FetchEventSourceInit;
    done: () => void;
    failed: (error: unknown) => void;
  } {
    if (this.open === null) {
      throw new Error('No connection is open.');
    }
    return this.open;
  }
}

/** Only `history` is read off a snapshot task, so only `history` is built. */
function snapshotTask(history: TaskPatch[]): Task {
  return { history } as unknown as Task;
}

describe('the patch stream', () => {
  let store: LocalStore;
  let stream: PatchStream;
  let status: SyncStatus;
  let auth: AuthService;
  let transport: FakeTransport;
  let snapshots: Snapshot[];

  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    transport = new FakeTransport();
    snapshots = [];

    TestBed.configureTestingModule({
      providers: [
        { provide: EVENT_SOURCE, useValue: transport.source },
        { provide: NOW, useValue: () => new Date('2026-03-05T09:00:00Z') },
        {
          provide: SyncApi,
          useValue: {
            snapshot: () => {
              const next = snapshots.shift();
              return next === undefined
                ? Promise.reject(new Error('No snapshot was expected.'))
                : Promise.resolve(next);
            },
          },
        },
      ],
    });
    store = TestBed.inject(LocalStore);
    stream = TestBed.inject(PatchStream);
    status = TestBed.inject(SyncStatus);
    auth = TestBed.inject(AuthService);
    auth.token = () => Promise.resolve({ kind: 'token', value: 'a-token' });
    await store.ready();
  });

  afterEach(async () => {
    await stream.stop();
    vi.restoreAllMocks();
  });

  it('takes a snapshot on first run and streams from its watermark, not from now', async () => {
    snapshots.push({ epoch: 3, watermark: 40, tasks: [snapshotTask([A_CREATED])] });

    stream.start();
    await until('The stream', () => transport.connections === 1);

    // The watermark, not the moment the stream attached: every patch landing between the two would
    // otherwise be lost for ever, invisibly, since both calls succeed.
    expect(transport.urls[0]).toBe('/api/task-patches?since=40&epoch=3');
    expect(await store.cursor()).toEqual({ epoch: 3, sequence: 40 });
    expect((await store.task(TASK_A))?.name).toBe('Buy bread');
    expect(transport.headers[0]['Authorization']).toBe('Bearer a-token');
  });

  it('folds a streamed patch and advances the cursor to its event id', async () => {
    await store.setCursor({ epoch: 3, sequence: 40 });

    stream.start();
    await until('The stream', () => transport.connections === 1);
    await transport.accept();
    transport.emit('patch', JSON.stringify(A_CREATED), '3:39');
    transport.emit('patch', JSON.stringify(A_RENAMED), '3:41');

    await until('The stream', () => status.revision() >= 2);

    expect((await store.task(TASK_A))?.name).toBe('Buy sourdough');
    expect(await store.cursor()).toEqual({ epoch: 3, sequence: 41 });
  });

  it('does not treat a heartbeat as a place in the history', async () => {
    await store.setCursor({ epoch: 3, sequence: 40 });

    stream.start();
    await until('The stream', () => transport.connections === 1);
    await transport.accept();
    transport.emit('heartbeat', 'keepalive');

    expect(await store.cursor()).toEqual({ epoch: 3, sequence: 40 });
  });

  it('reconnects from the persisted cursor after the server closes the stream on purpose', async () => {
    await store.setCursor({ epoch: 3, sequence: 40 });

    stream.start();
    await until('The stream', () => transport.connections === 1);
    await transport.accept();
    transport.emit('patch', JSON.stringify(A_CREATED), '3:41');
    await until('The stream', () => status.revision() >= 1);

    transport.closeCleanly();
    await until('The stream', () => transport.connections === 2);

    // No gap and no duplicate: the second connection asks for what came *after* the last patch it
    // actually stored — not after the cursor it started with, and not from the beginning.
    expect(transport.urls[1]).toBe('/api/task-patches?since=41&epoch=3');
  });

  it('resyncs on the server`s say-so, and keeps the outbox while doing it', async () => {
    await store.setCursor({ epoch: 3, sequence: 40 });
    await store.receivePatches([B_CREATED]);
    // A local edit that has not been sent yet — the thing a resync must never take with it.
    await store.recordLocalPatch(A_CREATED);
    snapshots.push({ epoch: 4, watermark: 7, tasks: [] });

    stream.start();
    await until('The stream', () => transport.connections === 1);
    await transport.accept();
    transport.emit('resync', '4');

    await until('The stream', () => transport.connections === 2);

    expect(transport.urls[1]).toBe('/api/task-patches?since=7&epoch=4');
    // What came from the server is gone; what this device has not sent is not.
    expect(await store.task(TASK_B)).toBeNull();
    expect((await store.pending()).map((patch) => patch.id)).toEqual([A_CREATED.id]);
    expect((await store.task(TASK_A))?.name).toBe('Buy bread');
  });

  it('stalls and prompts on `401` rather than looping on it', async () => {
    await store.setCursor({ epoch: 3, sequence: 40 });

    stream.start();
    await until('The stream', () => transport.connections === 1);
    await transport.accept(401);

    await until('The stream', () => TestBed.inject(AuthService).loginRequired());
    expect(transport.connections).toBe(1);
  });

  /**
   * [#94](https://github.com/stainii/task/issues/94): **it does not dial without a bearer it could
   * have had.**
   *
   * This is the boot the user actually saw. The stream is the first thing to ask for a token, so a
   * silent check that failed — Keycloak restarting behind the proxy, a radio still waking up —
   * used to become a connection with no `Authorization`, a `401` the server was entirely right to
   * give, and a sign-in bar within a second of a cold start. Pressing it asked for no password,
   * because the session had been there all along, and a plain reload made it go away.
   *
   * So `unknown` stops here, beside the dead-radio guard it belongs with: nothing dialled, nothing
   * said, and the next backoff tick asks again.
   */
  it('does not dial, or prompt, when it could not ask for a token', async () => {
    await store.setCursor({ epoch: 3, sequence: 40 });
    auth.token = () => Promise.resolve({ kind: 'unknown' });

    stream.start();

    // The loop has had its first pass *and* its first retry: whatever it was going to do, it has
    // done twice. The stream's `MIN_BACKOFF_MS` is a second, and this is deliberately just past it
    // — asserting on one pass alone would pass against a loop that dials on its second.
    await new Promise((resolve) => setTimeout(resolve, 1_100));

    expect(transport.connections).toBe(0);
    expect(auth.loginRequired()).toBe(false);
  });

  /** And a check that answered *no session* still reaches the server, and still raises the bar. */
  it('still dials bare when it knows there is no session, so the `401` is a real one', async () => {
    await store.setCursor({ epoch: 3, sequence: 40 });
    auth.token = () => Promise.resolve({ kind: 'no-session' });

    stream.start();
    await until('The stream', () => transport.connections === 1);
    await transport.accept(401);

    expect(transport.headers[0]['Authorization']).toBeUndefined();
    await until('The prompt', () => auth.loginRequired());
  });

  it('reports the server unreachable when the socket dies', async () => {
    await store.setCursor({ epoch: 3, sequence: 40 });

    stream.start();
    await until('The stream', () => transport.connections === 1);
    await transport.accept();
    transport.drop();

    await until('The stream', () => !status.reachable());
    expect(status.online()).toBe(true);
  });

  /**
   * The read side's half of [#69](https://github.com/stainii/task/issues/69).
   *
   * `connect` declines to dial while the radio is believed off, so a reconnect loop that never asks
   * the radio again can only repeat the belief it started with. Miss one `online` event and the
   * device stops receiving anything anyone else does — silently, because a stream that is not
   * connected looks exactly like a server with nothing to say.
   */
  it('reconnects when the radio comes back even though the browser never fires `online`', async () => {
    await store.setCursor({ epoch: 3, sequence: 40 });
    radio(false);
    status.online.set(false);

    stream.start();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(transport.connections).toBe(0);

    radio(true);

    await until('The stream', () => transport.connections === 1, 1_000);
  });

  /** A bar that is up while the server is answering this device is asking for something it has. */
  it('takes the prompt down once the server accepts a token again', async () => {
    await store.setCursor({ epoch: 3, sequence: 40 });

    stream.start();
    await until('The stream', () => transport.connections === 1);
    await transport.accept(401);
    await until('The prompt', () => auth.loginRequired());

    await until('The retry', () => transport.connections === 2, 1_000);
    await transport.accept();

    await until('The prompt', () => !auth.loginRequired());
  });
});

/**
 * Leaving the tab and coming back, against the **real** library rather than the fake transport.
 *
 * The bug lived in the library: left to itself it closes the connection when the page is hidden and
 * reopens it with the headers it was first given. Access tokens last five minutes, so coming back
 * later than that sent an expired one, and its `401` raised the sign-in bar on a live session.
 */
describe('the patch stream, when the page is hidden and shown again', () => {
  let stream: PatchStream;
  let auth: AuthService;
  let bearers: (string | null)[];
  let validToken: string;

  function show(visible: boolean): void {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(!visible);
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    bearers = [];
    validToken = 'first';
    vi.spyOn(window, 'fetch').mockImplementation((_input, init) => {
      const bearer = new Headers(init?.headers).get('Authorization');
      bearers.push(bearer);
      if (bearer !== `Bearer ${validToken}`) {
        return Promise.resolve(new Response(null, { status: 401 }));
      }
      // Open until the caller lets go of it, as a stream is.
      const body = new ReadableStream<Uint8Array>({
        start: (controller) =>
          init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted'))),
      });
      return Promise.resolve(
        new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
      );
    });
    TestBed.configureTestingModule({
      providers: [{ provide: SyncApi, useValue: {} }],
    });
    stream = TestBed.inject(PatchStream);
    auth = TestBed.inject(AuthService);
    auth.token = () => Promise.resolve({ kind: 'token', value: validToken });
    const store = TestBed.inject(LocalStore);
    await store.ready();
    await store.setCursor({ epoch: 3, sequence: 40 });
  });

  afterEach(async () => {
    await stream.stop();
    vi.restoreAllMocks();
  });

  it('comes back with a fresh token, and never asks the user to sign in', async () => {
    const raised = vi.spyOn(auth.loginRequired, 'set');
    stream.start();
    await until('The stream', () => bearers.length === 1);

    show(false);
    validToken = 'second';
    await new Promise((resolve) => setTimeout(resolve, 20));
    // Nobody is looking, so nothing is held open and nothing is dialled.
    expect(bearers).toHaveLength(1);

    show(true);
    await until('The stream', () => bearers.length === 2);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(bearers).toEqual(['Bearer first', 'Bearer second']);
    expect(raised).not.toHaveBeenCalledWith(true);
  });

  it('can be stopped while the page is hidden', async () => {
    stream.start();
    await until('The stream', () => bearers.length === 1);
    show(false);
    await new Promise((resolve) => setTimeout(resolve, 20));

    await stream.stop();

    expect(bearers).toHaveLength(1);
  });
});
