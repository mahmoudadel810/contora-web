import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { Component, input, model } from '@angular/core';
import { MatChipInputEvent, MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';

const TAG = /^[a-z0-9][a-z0-9 _-]{0,39}$/;

export function normaliseTag(value: string): string | null {
  const tag = value.trim().toLowerCase();
  return TAG.test(tag) ? tag : null;
}

export function addTag(tags: string[], value: string): string[] {
  const tag = normaliseTag(value);
  if (!tag || tags.includes(tag) || tags.length >= 20) return tags;
  return [...tags, tag].sort();
}

@Component({
  selector: 'app-tag-editor',
  imports: [MatChipsModule, MatFormFieldModule, MatIconModule],
  template: `
    <mat-form-field appearance="outline" class="full-width">
      <mat-label>{{ label() }}</mat-label>
      <mat-chip-grid #grid [disabled]="disabled()" aria-label="Tags">
        @for (tag of tags(); track tag) {
          <mat-chip-row (removed)="remove(tag)">
            {{ tag }}
            <button matChipRemove [attr.aria-label]="'Remove ' + tag">
              <mat-icon>cancel</mat-icon>
            </button>
          </mat-chip-row>
        }
        <input
          placeholder="Add a tag…"
          [matChipInputFor]="grid"
          [matChipInputSeparatorKeyCodes]="separators"
          [matChipInputAddOnBlur]="true"
          (matChipInputTokenEnd)="add($event)"
        />
      </mat-chip-grid>
      <mat-hint>Letters, digits, spaces, - and _ · Enter or comma to add</mat-hint>
    </mat-form-field>
  `,
})
export class TagEditor {
  readonly tags = model<string[]>([]);
  readonly label = input('Tags');
  readonly disabled = input(false);
  protected readonly separators = [ENTER, COMMA];

  protected add(event: MatChipInputEvent): void {
    this.tags.set(addTag(this.tags(), event.value));
    event.chipInput.clear();
  }

  protected remove(tag: string): void {
    this.tags.set(this.tags().filter((t) => t !== tag));
  }
}
