import { Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { ActionStatus, PlanBlock } from '../../../core/api/assistant.types';
import { actionStatusText } from '../assistant-copy';
import type { PlanOutcome, PlanProgress } from '../assistant.store';

/** One step as the plan shows it: its live status and why it needs its own click, if it does. */
export interface PlanStepView {
  actionId: string;
  step: number;
  title: string;
  status: ActionStatus;
  /** Null when "Confirm all" may confirm it; otherwise the reason, shown next to the step. */
  ownClick: string | null;
}

/**
 * A multi-step plan (§7.3): its steps with their status, a progress bar and "Confirm all". The
 * store runs the confirms one after another and skips every step that needs its own click
 * (destructive, reviewEach, derived, needsFile); the plan says which ones those are.
 */
@Component({
  selector: 'app-assistant-plan-block',
  imports: [MatButtonModule, MatProgressBarModule],
  template: `
    <h3 class="title">{{ block().title }}</h3>
    <p class="meta">{{ progress().done }} of {{ steps().length }} steps done</p>
    <mat-progress-bar
      mode="determinate"
      [value]="percent()"
      [attr.aria-label]="'Plan progress: ' + progress().done + ' of ' + steps().length + ' done'"
    />
    <ol>
      @for (step of steps(); track step.actionId) {
        <li>
          <span class="name">{{ step.title }}</span>
          <span class="meta">
            {{ statusText(step.status) }}
            @if (step.ownClick && step.status === 'pending') {
              · {{ step.ownClick }}
            }
          </span>
        </li>
      }
    </ol>
    @if (outcome(); as o) {
      <p class="meta" role="status">
        Confirmed {{ o.confirmed.length }}.
        @if (o.skipped.length) {
          {{
            o.skipped.length === 1
              ? '1 step needs its own click.'
              : o.skipped.length + ' steps need their own click.'
          }}
        }
        @if (o.failed) {
          The plan stopped at a step that failed; the later steps are still waiting.
        }
      </p>
    }
    @if (hasPending()) {
      <button
        mat-flat-button
        type="button"
        class="all"
        [disabled]="progress().running || !canConfirmAll()"
        (click)="confirmAll.emit()"
      >
        {{ progress().running ? 'Confirming…' : 'Confirm all' }}
      </button>
      @if (!canConfirmAll() && !progress().running) {
        <p class="meta">Every waiting step needs its own click on its card.</p>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--ct-space-2);
      padding: var(--ct-space-3);
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-surface);
      min-inline-size: 0;
    }
    .title {
      margin: 0;
      font: var(--ct-font-body-strong);
    }
    ol {
      display: grid;
      gap: var(--ct-space-2);
      margin: 0;
      padding-inline-start: var(--ct-space-5);
    }
    li {
      min-inline-size: 0;
    }
    .name {
      display: block;
      font: var(--ct-font-body);
      overflow-wrap: anywhere;
    }
    .meta {
      margin: 0;
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
      overflow-wrap: anywhere;
    }
    .all {
      justify-self: start;
    }
  `,
})
export class AssistantPlanBlock {
  readonly block = input.required<PlanBlock>();
  readonly steps = input.required<PlanStepView[]>();
  readonly progress = input.required<PlanProgress>();
  readonly outcome = input<PlanOutcome | null>(null);

  readonly confirmAll = output<void>();

  protected readonly statusText = actionStatusText;

  protected readonly percent = computed(() => {
    const total = this.steps().length;
    return total ? Math.round((this.progress().done / total) * 100) : 0;
  });
  protected readonly hasPending = computed(() => this.steps().some((s) => s.status === 'pending'));
  protected readonly canConfirmAll = computed(() =>
    this.steps().some((s) => s.status === 'pending' && s.ownClick === null),
  );
}
