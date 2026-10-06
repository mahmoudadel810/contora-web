import { afterNextRender, Component, ElementRef, inject, Injector, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { AccessGrantsApi } from '../../core/api/access-grants.api';
import { toApiError } from '../../core/api/api-error';
import type { RefusedMention } from './mentions';

export interface MentionAccessPerson extends RefusedMention {
  name: string | null;
}

export interface MentionAccessData {
  recordId: string;
  canGrant: boolean;
  people: MentionAccessPerson[];
}

export interface MentionAccessResult {
  removed: string[];
  granted: string[];
}

type Outcome = 'granted' | 'removed';

@Component({
  selector: 'app-mention-access-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title tabindex="-1">Check who you mentioned</h2>
    <mat-dialog-content>
      <p class="cdk-visually-hidden" role="status">{{ announcement() }}</p>
      <ul class="people">
        @for (person of data.people; track person.id) {
          <li [attr.data-person]="person.id">
            <p class="message">{{ message(person) }}</p>
            @switch (outcomes()[person.id]) {
              @case ('granted') {
                <p class="done">Access given to {{ nameOf(person) }}</p>
              }
              @case ('removed') {
                <p class="done">Mention of {{ nameOf(person) }} removed</p>
              }
              @default {
                <div class="actions">
                  @if (grantable(person)) {
                    <button
                      mat-flat-button
                      type="button"
                      [disabled]="busy()"
                      [attr.aria-label]="'Give access to ' + nameOf(person)"
                      (click)="grant(person)"
                    >
                      Give access
                    </button>
                  }
                  <button
                    mat-stroked-button
                    type="button"
                    [disabled]="busy()"
                    [attr.aria-label]="'Remove mention of ' + nameOf(person)"
                    (click)="remove(person)"
                  >
                    Remove mention
                  </button>
                </div>
              }
            }
          </li>
        }
      </ul>
      @if (failure()) {
        <p class="failure" role="alert">{{ failure() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Cancel</button>
    </mat-dialog-actions>
  `,
  styles: `
    .people {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--ct-space-4);
    }
    .message {
      margin: 0 0 var(--ct-space-2);
      overflow-wrap: anywhere;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ct-space-2);
    }
    .done {
      margin: 0;
      color: var(--ct-color-text-secondary);
    }
  `,
})
export class MentionAccessDialog {
  protected readonly data = inject<MentionAccessData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<MentionAccessDialog, MentionAccessResult>);
  private readonly grants = inject(AccessGrantsApi);
  protected readonly outcomes = signal<Record<string, Outcome>>({});
  protected readonly busy = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly announcement = signal('');
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected nameOf(person: MentionAccessPerson): string {
    return person.name ?? 'This person';
  }

  protected grantable(person: MentionAccessPerson): boolean {
    return this.data.canGrant && person.reason === 'no_access';
  }

  protected message(person: MentionAccessPerson): string {
    const name = this.nameOf(person);
    if (person.reason === 'unavailable') return `${name} can't be mentioned.`;
    return this.grantable(person)
      ? `${name} can't see this record. Give ${name} View access to it?`
      : `${name} can't see this record. Ask an admin to give access, or remove the mention.`;
  }

  protected async grant(person: MentionAccessPerson): Promise<void> {
    this.busy.set(true);
    this.failure.set(null);
    try {
      await this.grants.grantRecordView(person.id, this.data.recordId);
      this.settle(person, 'granted');
    } catch (error) {
      this.failure.set(toApiError(error).message);
    } finally {
      this.busy.set(false);
    }
  }

  protected remove(person: MentionAccessPerson): void {
    this.failure.set(null);
    this.settle(person, 'removed');
  }

  private settle(person: MentionAccessPerson, outcome: Outcome): void {
    const outcomes = { ...this.outcomes(), [person.id]: outcome };
    this.outcomes.set(outcomes);
    this.announcement.set(
      outcome === 'granted'
        ? `Access given to ${this.nameOf(person)}`
        : `Mention of ${this.nameOf(person)} removed`,
    );
    const next = this.data.people.find((p) => !outcomes[p.id]);
    if (!next) {
      const ids = (wanted: Outcome) => this.data.people.filter((p) => outcomes[p.id] === wanted);
      this.ref.close({
        removed: ids('removed').map((p) => p.id),
        granted: ids('granted').map((p) => p.id),
      });
      return;
    }
    afterNextRender(() => this.focusActions(next.id), { injector: this.injector });
  }

  private focusActions(id: string): void {
    const host = this.host.nativeElement;
    const row = Array.from(host.querySelectorAll<HTMLElement>('li[data-person]')).find(
      (li) => li.dataset['person'] === id,
    );
    const target =
      row?.querySelector<HTMLElement>('button') ?? host.querySelector<HTMLElement>('h2');
    target?.focus();
  }
}
