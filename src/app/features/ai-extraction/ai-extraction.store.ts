import { DOCUMENT } from '@angular/common';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import {
  AI_EXTRACTION_CODES,
  AiExtractionApi,
  toAiExtractionError,
  type AiStatus,
  type ConfirmExtraction,
  type ExtractionJobView,
} from '../../core/api/ai-extraction.api';
import { SessionStore } from '../../core/auth/session.store';
import type { RecordItem } from '../../core/models';

export const POLL_FAST_MS = 1_000;
export const POLL_SLOW_MS = 2_000;
export const POLL_FAST_WINDOW_MS = 10_000;

interface Entry {
  owner: string;
  job: ExtractionJobView | null;
  gone: boolean;
}

interface Poll {
  owner: string;
  generation: number;
  startedAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  paused: boolean;
}

export function isRunning(job: ExtractionJobView | null): boolean {
  return job?.status === 'queued' || job?.status === 'processing';
}

const UNAVAILABLE: AiStatus = { enabled: false, reason: 'UNAVAILABLE' };

@Injectable({ providedIn: 'root' })
export class AiExtractionStore {
  private readonly api = inject(AiExtractionApi);
  private readonly session = inject(SessionStore);
  private readonly document = inject(DOCUMENT);

  private readonly entries = signal<Record<string, Entry>>({});
  private readonly mine = computed(() => {
    const owner = this.session.user()?.id ?? '';
    const out: Record<string, Entry> = {};
    for (const [id, entry] of Object.entries(this.entries())) {
      if (entry.owner === owner) out[id] = entry;
    }
    return out;
  });
  private readonly polls = new Map<string, Poll>();
  private readonly confirming = new Set<string>();
  private readonly confirmed = new Set<string>();
  private status: { generation: number; value: AiStatus } | null = null;
  private generationSeen = this.session.generation;
  private readonly onVisibility = () => this.resumePaused();
  private listening = false;
  private readonly sessionKey = computed(
    () => `${this.session.user()?.id ?? ''}#${this.session.generation}`,
  );

  constructor() {
    effect(() => {
      this.sessionKey();
      untracked(() => this.forgetPreviousUser());
    });
  }

  job(id: string): ExtractionJobView | null {
    return this.mine()[id]?.job ?? null;
  }

  gone(id: string): boolean {
    return this.mine()[id]?.gone ?? false;
  }

  isConfirming(id: string): boolean {
    return this.confirming.has(id);
  }

  async aiStatus(): Promise<AiStatus> {
    this.forgetPreviousUser();
    const generation = this.session.generation;
    if (this.status?.generation === generation) return this.status.value;
    try {
      const value = await this.api.status();
      const status: AiStatus = { enabled: value.enabled === true, reason: value.reason ?? null };
      if (this.session.generation === generation) this.status = { generation, value: status };
      return status;
    } catch {
      return UNAVAILABLE;
    }
  }

  async start(file: File, contentTypeId: string, folderId: string): Promise<ExtractionJobView> {
    this.forgetPreviousUser();
    const owner = this.owner();
    const generation = this.session.generation;
    const job = await this.api.start(file, contentTypeId, folderId);
    if (this.session.generation !== generation) return job;
    this.put(owner, job.id, { owner, job, gone: false });
    this.watch(job.id);
    return job;
  }

  watch(id: string): void {
    this.forgetPreviousUser();
    const entry = this.mine()[id];
    if (!entry || !isRunning(entry.job) || this.polls.has(id) || this.confirming.has(id)) return;
    const poll: Poll = {
      owner: entry.owner,
      generation: this.session.generation,
      startedAt: Date.now(),
      timer: null,
      paused: false,
    };
    this.polls.set(id, poll);
    this.schedule(id, poll);
  }

  stop(id: string): void {
    const poll = this.polls.get(id);
    if (!poll) return;
    if (poll.timer !== null) clearTimeout(poll.timer);
    this.polls.delete(id);
    if (![...this.polls.values()].some((p) => p.paused)) this.stopListening();
  }

  async discard(id: string): Promise<void> {
    this.forgetPreviousUser();
    if (this.confirming.has(id) || this.confirmed.has(id)) return;
    this.stop(id);
    const owner = this.owner();
    this.drop(owner, id);
    await this.api.discard(id);
  }

  async confirm(id: string, body: ConfirmExtraction): Promise<RecordItem> {
    this.forgetPreviousUser();
    const owner = this.owner();
    const generation = this.session.generation;
    this.confirming.add(id);
    this.stop(id);
    try {
      const record = await this.api.confirm(id, body);
      this.markConfirmed(owner, generation, id, record.id);
      return record;
    } catch (error) {
      const refusal = toAiExtractionError(error);
      const recordId = refusal.job?.recordId ?? null;
      if (refusal.code === AI_EXTRACTION_CODES.notConfirmable && recordId) {
        this.markConfirmed(owner, generation, id, recordId);
      } else if (this.session.generation === generation) {
        void this.refresh(id, owner, generation);
      }
      throw refusal;
    } finally {
      this.confirming.delete(id);
    }
  }

  private markConfirmed(owner: string, generation: number, id: string, recordId: string): void {
    this.confirmed.add(id);
    if (this.session.generation !== generation) return;
    const entry = this.entries()[id];
    if (entry?.job) {
      this.put(owner, id, { ...entry, job: { ...entry.job, status: 'confirmed', recordId } });
    }
  }

  private async refresh(id: string, owner: string, generation: number): Promise<void> {
    try {
      const job = await this.api.get(id);
      if (this.session.generation !== generation || job.id !== id) return;
      if (this.confirming.has(id) || this.confirmed.has(id)) return;
      this.put(owner, id, { owner, job, gone: false });
      this.watch(id);
    } catch (error) {
      if (toAiExtractionError(error).status === 404 && this.session.generation === generation) {
        this.put(owner, id, { owner, job: null, gone: true });
      }
    }
  }

  private schedule(id: string, poll: Poll): void {
    const elapsed = Date.now() - poll.startedAt;
    const delay = elapsed < POLL_FAST_WINDOW_MS ? POLL_FAST_MS : POLL_SLOW_MS;
    poll.timer = setTimeout(() => void this.tick(id, poll), delay);
  }

  private async tick(id: string, poll: Poll): Promise<void> {
    poll.timer = null;
    if (this.polls.get(id) !== poll) return;
    if (this.session.generation !== poll.generation) {
      this.polls.delete(id);
      return;
    }
    if (this.document.hidden) {
      poll.paused = true;
      this.listen();
      return;
    }
    let job: ExtractionJobView;
    try {
      job = await this.api.get(id);
    } catch (error) {
      if (this.polls.get(id) !== poll || this.session.generation !== poll.generation) return;
      if (toAiExtractionError(error).status === 404) {
        this.polls.delete(id);
        this.put(poll.owner, id, { owner: poll.owner, job: null, gone: true });
        return;
      }
      this.schedule(id, poll);
      return;
    }
    if (this.polls.get(id) !== poll || this.session.generation !== poll.generation) return;
    if (job.id !== id) return;
    this.put(poll.owner, id, { owner: poll.owner, job, gone: false });
    if (isRunning(job)) this.schedule(id, poll);
    else this.polls.delete(id);
  }

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    this.document.addEventListener('visibilitychange', this.onVisibility);
  }

  private stopListening(): void {
    if (!this.listening) return;
    this.listening = false;
    this.document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private resumePaused(): void {
    if (this.document.hidden) return;
    for (const [id, poll] of this.polls) {
      if (!poll.paused) continue;
      poll.paused = false;
      void this.tick(id, poll);
    }
    this.stopListening();
  }

  private put(owner: string, id: string, entry: Entry): void {
    if (this.confirmed.has(id) && entry.job && entry.job.status !== 'confirmed') return;
    this.entries.update((all) => ({ ...all, [id]: { ...entry, owner } }));
  }

  private drop(owner: string, id: string): void {
    this.entries.update((all) => {
      if (all[id]?.owner !== owner) return all;
      const rest = { ...all };
      delete rest[id];
      return rest;
    });
  }

  private owner(): string {
    return this.session.user()?.id ?? '';
  }

  private forgetPreviousUser(): void {
    const generation = this.session.generation;
    if (generation === this.generationSeen) return;
    this.generationSeen = generation;
    for (const id of [...this.polls.keys()]) this.stop(id);
    this.confirming.clear();
    this.confirmed.clear();
    this.status = null;
    this.entries.set({});
  }
}
