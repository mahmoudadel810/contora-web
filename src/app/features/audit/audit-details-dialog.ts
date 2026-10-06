import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import type { AuditEntry } from '../../core/models';
import { Actor } from '../../core/ui/actor';
import { ActionLabelPipe } from '../../core/ui/pipes';
import { RelativeTime } from '../../core/ui/relative-time';

export interface ContextLine {
  key: string;
  value: string;
  structured: boolean;
}

export function contextLines(context: Record<string, unknown> | null | undefined): ContextLine[] {
  return Object.entries(context ?? {}).map(([key, value]) => {
    if (value === null || value === undefined) return { key, value: '—', structured: false };
    if (typeof value === 'object') {
      return { key, value: JSON.stringify(value, null, 2), structured: true };
    }
    return { key, value: String(value), structured: false };
  });
}

@Component({
  selector: 'app-audit-details-dialog',
  imports: [MatDialogModule, MatButtonModule, Actor, RelativeTime, ActionLabelPipe],
  template: `
    <h2 mat-dialog-title>{{ entry.action | actionLabel }}</h2>
    <mat-dialog-content>
      <dl class="details">
        <dt>When</dt>
        <dd><app-relative-time [value]="entry.createdAt" format="absolute" /></dd>
        <dt>Who</dt>
        <dd>
          <app-actor [entry]="entry" [size]="24" />
          @if (entry.actor?.email; as email) {
            <span class="muted">{{ email }}</span>
          }
        </dd>
        @if (entry.resource; as r) {
          <dt>Resource</dt>
          <dd>{{ r.type }} {{ r.label ?? r.id }}</dd>
        }
        @for (line of lines; track line.key) {
          <dt>{{ line.key }}</dt>
          <dd>
            @if (line.structured) {
              <pre>{{ line.value }}</pre>
            } @else {
              {{ line.value }}
            }
          </dd>
        }
      </dl>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .details {
      display: grid;
      grid-template-columns: minmax(6em, max-content) 1fr;
      gap: 6px 16px;
      margin: 0;
    }
    dt {
      font: var(--mat-sys-label-large);
      opacity: 0.75;
    }
    dd {
      margin: 0;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    pre {
      margin: 0;
      font-size: 12px;
      white-space: pre-wrap;
    }
  `,
})
export class AuditDetailsDialog {
  protected readonly entry = inject<AuditEntry>(MAT_DIALOG_DATA);
  protected readonly lines = contextLines(this.entry.context);
}
