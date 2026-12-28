import { inject, Injectable, signal } from '@angular/core';

import { Overlays } from './overlays';

/**
 * The app's one block sheet, by the id of its block. The shell paints it, in the shape of `Confirms`
 * ([ADR-0020](../../../../docs/adr/0020-one-overlay-layer-and-one-owner-of-escape.md)).
 */
@Injectable({ providedIn: 'root' })
export class BlockSheets {
  private readonly overlays = inject(Overlays);

  private readonly slot = signal<string | null>(null);
  private release: (() => void) | null = null;

  readonly showing = this.slot.asReadonly();

  open(blockId: string): void {
    this.close();
    this.release = this.overlays.open(() => this.close());
    this.slot.set(blockId);
  }

  /** The shell calls this on every navigation as well. */
  close(): void {
    this.release?.();
    this.release = null;
    this.slot.set(null);
  }
}
