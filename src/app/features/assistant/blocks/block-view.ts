import { Component, computed, inject, input, signal } from '@angular/core';
import type { ConfirmOptions } from '../../../core/api/assistant.api';
import type { Block } from '../../../core/api/assistant.types';
import { ownClickReason } from '../assistant-copy';
import { AssistantStore, isExpired, type PlanOutcome } from '../assistant.store';
import { AssistantConfirmCard } from './confirm-card';
import { AssistantContentTypeBlock } from './content-type-block';
import { AssistantFileBlock } from './file-block';
import { AssistantFoldersBlock } from './folders-block';
import { AssistantNoticeBlock } from './notice-block';
import { AssistantPlanBlock, type PlanStepView } from './plan-block';
import { AssistantRecordBlock } from './record-block';
import { AssistantRecordsBlock } from './records-block';
import { AssistantTableBlock } from './table-block';

/**
 * One block of an answer. The blocks themselves only render and emit; this is where they meet
 * the store: a confirm card gets its action's state, a plan its steps' live status and progress.
 */
@Component({
  selector: 'app-assistant-block',
  imports: [
    AssistantConfirmCard,
    AssistantContentTypeBlock,
    AssistantFileBlock,
    AssistantFoldersBlock,
    AssistantNoticeBlock,
    AssistantPlanBlock,
    AssistantRecordBlock,
    AssistantRecordsBlock,
    AssistantTableBlock,
  ],
  template: `
    @if (records(); as b) {
      <app-assistant-records-block [block]="b" />
    } @else if (record(); as b) {
      <app-assistant-record-block [block]="b" />
    } @else if (file(); as b) {
      <app-assistant-file-block [block]="b" />
    } @else if (folders(); as b) {
      <app-assistant-folders-block [block]="b" />
    } @else if (contentType(); as b) {
      <app-assistant-content-type-block [block]="b" />
    } @else if (table(); as b) {
      <app-assistant-table-block [block]="b" />
    } @else if (notice(); as b) {
      <app-assistant-notice-block [block]="b" />
    } @else if (confirmBlock(); as b) {
      <app-assistant-confirm-card
        [block]="b"
        [action]="store.action(b.actionId)"
        [timeoutMs]="store.actionTimeoutMs()"
        (confirmAction)="confirm(b.actionId, $event)"
        (cancelAction)="cancel(b.actionId)"
      />
    } @else if (plan(); as b) {
      <app-assistant-plan-block
        [block]="b"
        [steps]="planSteps()"
        [progress]="store.planProgress(b.planId)"
        [outcome]="outcome()"
        (confirmAll)="confirmAll(b.planId)"
      />
    }
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
  `,
})
export class AssistantBlockView {
  readonly block = input.required<Block>();
  protected readonly store = inject(AssistantStore);
  protected readonly outcome = signal<PlanOutcome | null>(null);

  protected readonly records = computed(() => this.narrow('records'));
  protected readonly record = computed(() => this.narrow('record'));
  protected readonly file = computed(() => this.narrow('file'));
  protected readonly folders = computed(() => this.narrow('folders'));
  protected readonly contentType = computed(() => this.narrow('contentType'));
  protected readonly table = computed(() => this.narrow('table'));
  protected readonly notice = computed(() => this.narrow('notice'));
  protected readonly confirmBlock = computed(() => this.narrow('confirm'));
  protected readonly plan = computed(() => this.narrow('plan'));

  protected readonly planSteps = computed<PlanStepView[]>(() => {
    const plan = this.plan();
    if (!plan) return [];
    return plan.steps.map((step) => {
      const action = this.store.action(step.actionId);
      const status = action?.status ?? step.status;
      return {
        actionId: step.actionId,
        step: step.step,
        title: step.title,
        status: status === 'pending' && action && isExpired(action) ? 'expired' : status,
        ownClick: ownClickReason(action),
      };
    });
  });

  private narrow<K extends Block['kind']>(kind: K): Extract<Block, { kind: K }> | null {
    const block = this.block();
    return block.kind === kind ? (block as Extract<Block, { kind: K }>) : null;
  }

  protected confirm(actionId: string, options: ConfirmOptions): void {
    void this.store.confirm(actionId, options);
  }

  protected cancel(actionId: string): void {
    void this.store.cancel(actionId);
  }

  protected async confirmAll(planId: string): Promise<void> {
    this.outcome.set(await this.store.confirmAll(planId));
  }
}
