import { Component, effect, inject, input } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { PeopleStore } from '../../core/api/people.store';
import { hasUserField } from '../../core/fields';
import type { FieldDefinition } from '../../core/models';
import { rememberStoredUtc, utcForSave, utcToLocalInput } from '../../core/ui/datetime-local';
import { errorText } from '../../core/ui/form-errors';
import { AiFieldMarkChip, type AiFieldMark } from '../ai-extraction/ai-field-mark';

export type MetadataGroup = FormGroup<Record<string, FormControl<unknown>>>;

let nextFormId = 0;

const PHONE = /^\+?[0-9][0-9 ()\-.]{3,28}[0-9]$/;
const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

const NUMERIC = new Set<FieldDefinition['type']>(['number', 'currency', 'percentage']);

const twoDecimals: ValidatorFn = (control) => {
  const value = control.value;
  if (value === null || value === undefined || value === '') return null;
  const v = Number(value);
  return Math.round(v * 100) / 100 === v && Number.isSafeInteger(Math.round(v * 100))
    ? null
    : { decimals: true };
};

function validatorsFor(field: FieldDefinition): ValidatorFn[] {
  const validators: ValidatorFn[] = [];
  if (field.required && field.type !== 'boolean') validators.push(Validators.required);
  if (field.type === 'email') validators.push(Validators.email);
  if (field.type === 'url') validators.push(Validators.pattern(/^https?:\/\/\S+$/i));
  if (field.type === 'phone') validators.push(Validators.pattern(PHONE));
  if (field.type === 'time') validators.push(Validators.pattern(TIME));
  if (field.type === 'number' || field.type === 'currency') {
    if (field.min !== undefined) validators.push(Validators.min(field.min));
    if (field.max !== undefined) validators.push(Validators.max(field.max));
  }
  if (field.type === 'percentage') {
    validators.push(Validators.min(field.min ?? 0), Validators.max(field.max ?? 100));
  }
  if (field.type === 'currency' || field.type === 'percentage') validators.push(twoDecimals);
  if ((field.type === 'text' || field.type === 'textarea') && field.maxLength !== undefined) {
    validators.push(Validators.maxLength(field.maxLength));
  }
  return validators;
}

function initialValue(
  field: FieldDefinition,
  values: Record<string, unknown>,
  useDefaults: boolean,
): unknown {
  const value =
    field.key in values ? values[field.key] : useDefaults ? field.defaultValue : undefined;
  if (field.type === 'boolean') return value === true;
  if (NUMERIC.has(field.type)) return typeof value === 'number' ? value : null;
  if (field.type === 'multiselect' || field.type === 'checkboxes') {
    return Array.isArray(value) ? [...(value as string[])] : [];
  }
  if (field.type === 'datetime') return typeof value === 'string' ? utcToLocalInput(value) : '';
  return typeof value === 'string' ? value : '';
}

export function buildMetadataGroup(
  fields: FieldDefinition[],
  values: Record<string, unknown> = {},
  useDefaults = true,
): MetadataGroup {
  const controls: Record<string, FormControl<unknown>> = {};
  for (const field of fields) {
    const control = new FormControl<unknown>(initialValue(field, values, useDefaults), {
      validators: validatorsFor(field),
    });
    if (field.type === 'datetime') {
      const stored =
        field.key in values ? values[field.key] : useDefaults ? field.defaultValue : undefined;
      if (typeof stored === 'string') rememberStoredUtc(control, stored);
    }
    controls[field.key] = control;
  }
  return new FormGroup(controls);
}

export function metadataFromGroup(
  fields: FieldDefinition[],
  group: MetadataGroup,
): Record<string, unknown> {
  const raw = group.getRawValue();
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    const value = raw[field.key];
    if (field.type === 'boolean') {
      out[field.key] = value === true;
      continue;
    }
    if (value === '' || value === null || value === undefined) continue;
    if (Array.isArray(value)) {
      if (value.length > 0) out[field.key] = value;
      continue;
    }
    if (NUMERIC.has(field.type)) {
      const parsed = typeof value === 'number' ? value : Number(value);
      if (Number.isFinite(parsed)) out[field.key] = parsed;
      continue;
    }
    if (field.type === 'datetime') {
      const iso = typeof value === 'string' ? utcForSave(group.controls[field.key], value) : null;
      if (iso) out[field.key] = iso;
      continue;
    }
    out[field.key] = typeof value === 'string' ? value.trim() : value;
  }
  return out;
}

export function applyMetadataErrors(
  group: MetadataGroup,
  details: { path: string; message: string }[],
): void {
  for (const detail of details) {
    const control = group.controls[detail.path.replace(/^metadata\./, '')];
    if (control) {
      control.setErrors({ server: detail.message });
      control.markAsTouched();
    }
  }
}

export { formatMetadataValue } from '../../core/ui/format-field';

@Component({
  selector: 'app-metadata-form',
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatRadioModule,
    AiFieldMarkChip,
  ],
  template: `
    <div [formGroup]="group()" class="grid">
      @for (field of fields(); track field.key) {
        <div
          class="field-cell"
          [class.span]="field.type === 'textarea'"
          [class.ai-warn]="aiMarks()[field.key]?.warn"
        >
          @if (aiMarks()[field.key]; as mark) {
            <app-ai-field-mark [mark]="mark" [field]="field.label" />
          }
          @switch (field.type) {
            @case ('boolean') {
              <mat-checkbox [formControlName]="field.key">{{ field.label }}</mat-checkbox>
            }
            @case ('textarea') {
              <mat-form-field appearance="outline" class="span">
                <mat-label>{{ field.label }}</mat-label>
                <textarea
                  matInput
                  [formControlName]="field.key"
                  rows="3"
                  [required]="field.required"
                ></textarea>
                <mat-error>{{ message(field) }}</mat-error>
              </mat-form-field>
            }
            @case ('multiselect') {
              <mat-form-field appearance="outline">
                <mat-label>{{ field.label }}</mat-label>
                <mat-select [formControlName]="field.key" [required]="field.required" multiple>
                  @for (option of field.options ?? []; track option) {
                    <mat-option [value]="option">{{ option }}</mat-option>
                  }
                </mat-select>
                <mat-error>{{ message(field) }}</mat-error>
              </mat-form-field>
            }
            @case ('user') {
              <mat-form-field appearance="outline">
                <mat-label>{{ field.label }}</mat-label>
                <mat-select [formControlName]="field.key" [required]="field.required">
                  @if (!field.required) {
                    <mat-option value="">—</mat-option>
                  }
                  @for (person of people.active(); track person.id) {
                    <mat-option [value]="person.id">{{ person.displayName }}</mat-option>
                  }
                </mat-select>
                <mat-error>{{ message(field) }}</mat-error>
              </mat-form-field>
            }
            @case ('select') {
              <mat-form-field appearance="outline">
                <mat-label>{{ field.label }}</mat-label>
                <mat-select [formControlName]="field.key" [required]="field.required">
                  @if (!field.required) {
                    <mat-option value="">—</mat-option>
                  }
                  @for (option of field.options ?? []; track option) {
                    <mat-option [value]="option">{{ option }}</mat-option>
                  }
                </mat-select>
                <mat-error>{{ message(field) }}</mat-error>
              </mat-form-field>
            }
            @case ('radio') {
              <div class="choices">
                <span class="choices-label" [id]="idOf(field, 'label')"
                  >{{ field.label }}
                  @if (field.required) {
                    <span aria-hidden="true">*</span>
                  }
                </span>
                <mat-radio-group
                  [formControlName]="field.key"
                  [attr.aria-labelledby]="idOf(field, 'label')"
                  [attr.aria-required]="field.required"
                  [attr.aria-invalid]="message(field) ? 'true' : null"
                  [attr.aria-describedby]="message(field) ? idOf(field, 'error') : null"
                  [required]="field.required"
                >
                  @if (!field.required) {
                    <mat-radio-button value="">None</mat-radio-button>
                  }
                  @for (option of field.options ?? []; track option) {
                    <mat-radio-button [value]="option">{{ option }}</mat-radio-button>
                  }
                </mat-radio-group>
                @if (message(field); as error) {
                  <p class="choices-error" role="alert" [id]="idOf(field, 'error')">{{ error }}</p>
                }
              </div>
            }
            @case ('checkboxes') {
              <div
                class="choices"
                role="group"
                [attr.aria-labelledby]="idOf(field, 'label')"
                [attr.aria-describedby]="checkboxesDescription(field)"
              >
                <span class="choices-label" [id]="idOf(field, 'label')"
                  >{{ field.label }}
                  @if (field.required) {
                    <span aria-hidden="true">*</span>
                  }
                </span>
                @if (field.required) {
                  <span class="choices-hint" [id]="idOf(field, 'hint')">Choose at least one</span>
                }
                <div class="choices-list">
                  @for (option of field.options ?? []; track option) {
                    <mat-checkbox
                      [checked]="isChecked(field, option)"
                      [disabled]="group().controls[field.key].disabled"
                      (change)="toggle(field, option, $event.checked)"
                      >{{ option }}</mat-checkbox
                    >
                  }
                </div>
                @if (message(field); as error) {
                  <p class="choices-error" role="alert" [id]="idOf(field, 'error')">{{ error }}</p>
                }
              </div>
            }
            @case ('currency') {
              <mat-form-field appearance="outline">
                <mat-label>{{ field.label }}</mat-label>
                <input
                  matInput
                  type="number"
                  step="0.01"
                  [formControlName]="field.key"
                  [required]="field.required"
                />
                <span matTextSuffix>&nbsp;{{ field.currency }}</span>
                <mat-error>{{ message(field) }}</mat-error>
              </mat-form-field>
            }
            @case ('percentage') {
              <mat-form-field appearance="outline">
                <mat-label>{{ field.label }}</mat-label>
                <input
                  matInput
                  type="number"
                  step="0.01"
                  [formControlName]="field.key"
                  [required]="field.required"
                />
                <span matTextSuffix>&nbsp;%</span>
                <mat-error>{{ message(field) }}</mat-error>
              </mat-form-field>
            }
            @default {
              <mat-form-field appearance="outline">
                <mat-label>{{ field.label }}</mat-label>
                <input
                  matInput
                  [type]="inputType(field)"
                  [formControlName]="field.key"
                  [required]="field.required"
                />
                <mat-error>{{ message(field) }}</mat-error>
              </mat-form-field>
            }
          }
        </div>
      }
    </div>
  `,
  styles: `
    .field-cell {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .field-cell > mat-form-field {
      width: 100%;
    }
    .ai-warn {
      --mat-form-field-outlined-outline-color: var(--ct-color-warning);
      --mat-form-field-outlined-hover-outline-color: var(--ct-color-warning);
      --mat-form-field-outlined-outline-width: 2px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 4px 16px;
      align-items: center;
    }
    .span {
      grid-column: 1 / -1;
    }
    .choices {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-bottom: 16px;
    }
    .choices-label {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .choices-list,
    mat-radio-group {
      display: flex;
      flex-wrap: wrap;
      gap: 0 8px;
    }
    .choices-hint {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .choices-error {
      margin: 0;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-error);
    }
  `,
})
export class MetadataForm {
  protected readonly uid = `metadata-form-${nextFormId++}`;
  readonly fields = input.required<FieldDefinition[]>();
  readonly group = input.required<MetadataGroup>();
  readonly aiMarks = input<Partial<Record<string, AiFieldMark>>>({});
  protected readonly people = inject(PeopleStore);

  constructor() {
    effect(() => {
      if (hasUserField(this.fields())) {
        this.people.load().catch(() => undefined);
      }
    });
  }

  protected inputType(field: FieldDefinition): string {
    if (field.type === 'number') return 'number';
    if (field.type === 'date') return 'date';
    if (field.type === 'email') return 'email';
    if (field.type === 'url') return 'url';
    if (field.type === 'phone') return 'tel';
    if (field.type === 'datetime') return 'datetime-local';
    if (field.type === 'time') return 'time';
    return 'text';
  }

  protected idOf(field: FieldDefinition, part: 'label' | 'hint' | 'error'): string {
    return `${this.uid}-${field.key}-${part}`;
  }

  protected checkboxesDescription(field: FieldDefinition): string | null {
    const ids = [
      field.required ? this.idOf(field, 'hint') : null,
      this.message(field) ? this.idOf(field, 'error') : null,
    ].filter((id) => id !== null);
    return ids.length > 0 ? ids.join(' ') : null;
  }

  protected isChecked(field: FieldDefinition, option: string): boolean {
    const value = this.group().controls[field.key]?.value;
    return Array.isArray(value) && value.includes(option);
  }

  protected toggle(field: FieldDefinition, option: string, checked: boolean): void {
    const control = this.group().controls[field.key];
    if (!control) return;
    const current = Array.isArray(control.value) ? (control.value as string[]) : [];
    const next = new Set(checked ? [...current, option] : current.filter((o) => o !== option));
    control.setValue((field.options ?? []).filter((o) => next.has(o)));
    control.markAsTouched();
  }

  protected message(field: FieldDefinition): string | null {
    const control: AbstractControl | undefined = this.group().controls[field.key];
    return errorText(control ?? null, field.label);
  }
}
