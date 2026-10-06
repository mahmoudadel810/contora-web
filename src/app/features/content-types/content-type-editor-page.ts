import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import type { Subscription } from 'rxjs';
import {
  CdkDrag,
  CdkDragHandle,
  CdkDragPlaceholder,
  CdkDropList,
  type CdkDragDrop,
} from '@angular/cdk/drag-drop';
import {
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  type ValidatorFn,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { ContentTypesApi } from '../../core/api/content-types.api';
import { SessionStore } from '../../core/auth/session.store';
import type { ContentType, ContentTypeBody, FieldDefinition, FieldType } from '../../core/models';
import { rememberStoredUtc, utcForSave, utcToLocalInput } from '../../core/ui/datetime-local';
import { errorText } from '../../core/ui/form-errors';
import { Loader, LoadState } from '../../core/ui/load-state';
import { NotifyService } from '../../core/ui/notify.service';
import { PageHeader } from '../../core/ui/page-header';
import { buildMetadataGroup, MetadataForm } from '../records/metadata-form';
import { addFieldName, FIELD_TYPE_CATALOG, fieldTypeInfo, isFieldType } from './field-type-catalog';
import { generateFieldKey } from './field-keys';
import { fieldRules } from './field-summary';
import { fieldsChanged } from './schema-change';
import { applyServerErrors, clearServerErrors, serverError } from './server-errors';

type FieldGroup = FormGroup<{
  key: FormControl<string>;
  label: FormControl<string>;
  type: FormControl<FieldType>;
  required: FormControl<boolean>;
  options: FormControl<string>;
  defaultValue: FormControl<string | number | boolean | string[] | null>;
  min: FormControl<number | null>;
  max: FormControl<number | null>;
  maxLength: FormControl<number | null>;
  currency: FormControl<string>;
}>;

type FieldControlName = keyof FieldGroup['controls'];

type BuilderView = 'fields' | 'preview';

const KEY_PATTERN = /^[a-z][a-zA-Z0-9]{0,39}$/;
const CURRENCY_CODE = /^[A-Z]{3}$/;
const LABEL_INPUT_ID = 'field-label';

type SettingsKind = 'options' | 'multi-options' | 'numeric' | 'boolean' | 'user' | 'other';

function settingsKind(type: FieldType): SettingsKind {
  if (type === 'select' || type === 'radio') return 'options';
  if (type === 'multiselect' || type === 'checkboxes') return 'multi-options';
  if (type === 'number' || type === 'currency' || type === 'percentage') return 'numeric';
  if (type === 'boolean' || type === 'user') return type;
  return 'other';
}

function defaultInputType(type: FieldType): string {
  if (type === 'date') return 'date';
  if (type === 'datetime') return 'datetime-local';
  if (type === 'time') return 'time';
  if (type === 'phone') return 'tel';
  return 'text';
}

const currencyCode: ValidatorFn = (control) => {
  if (control.parent?.get('type')?.value !== 'currency') return null;
  const code = String(control.value ?? '')
    .trim()
    .toUpperCase();
  if (code === '') return { required: true };
  return CURRENCY_CODE.test(code) ? null : { pattern: true };
};

const requiredText: ValidatorFn = (control) =>
  String(control.value ?? '').trim() === '' ? { required: true } : null;

function present(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && `${value}` !== '';
}

@Component({
  selector: 'app-content-type-editor-page',
  imports: [
    ReactiveFormsModule,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    CdkDragPlaceholder,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    MatMenuModule,
    LoadState,
    PageHeader,
    MetadataForm,
  ],
  template: `
    <app-page-header
      [title]="heading()"
      [breadcrumbs]="[{ label: 'Content types', link: '/content-types' }]"
    >
      @if (original(); as t) {
        <span pageHeaderMeta class="chip">schema v{{ t.schemaVersion }}</span>
      }
      @if (original()?.status === 'archived') {
        <span pageHeaderMeta class="chip warn">archived — no new records</span>
      }
    </app-page-header>
    @if (!isNew()) {
      <app-load-state
        [loading]="loader.loading()"
        [error]="loader.error()"
        what="this content type"
        (retry)="load()"
      />
    }
    @if (!readonly() && (isNew() || (!loader.error() && original()))) {
      <form [formGroup]="form" (ngSubmit)="save()" class="stack editor">
        <div class="row">
          <mat-form-field appearance="outline" class="name">
            <mat-label>Name</mat-label>
            <input matInput formControlName="name" />
            <mat-error>{{ error('name', 'Name') }}</mat-error>
          </mat-form-field>
          <mat-form-field appearance="outline" class="description">
            <mat-label>Description</mat-label>
            <input matInput formControlName="description" />
          </mat-form-field>
          <mat-checkbox formControlName="aiExtraction"
            >Suggest field values from uploaded files (AI)</mat-checkbox
          >
        </div>
        <div class="schema-status" role="status">
          @if (schemaChange(); as version) {
            <p class="ct-banner schema-banner">
              <mat-icon aria-hidden="true">warning</mat-icon>
              <span
                >Saving changes creates schema version {{ version + 1 }}; existing records keep
                version {{ version }}.</span
              >
            </p>
          }
        </div>
        <div class="tabs" role="tablist" aria-label="Form builder">
          @for (tab of tabs; track tab.view) {
            <button
              type="button"
              role="tab"
              [id]="'builder-tab-' + tab.view"
              [attr.aria-selected]="view() === tab.view"
              [attr.aria-controls]="view() === tab.view ? 'builder-panel-' + tab.view : null"
              [tabIndex]="view() === tab.view ? 0 : -1"
              (click)="view.set(tab.view)"
              (keydown)="onTabKey($event)"
            >
              {{ tab.name }}
            </button>
          }
        </div>
        @if (view() === 'fields') {
          <div
            class="builder-panel"
            role="tabpanel"
            id="builder-panel-fields"
            aria-labelledby="builder-tab-fields"
          >
            <div class="builder">
              <section class="palette" aria-labelledby="palette-heading">
                <h2 id="palette-heading" class="panel-title palette-heading">Field types</h2>
                <button
                  mat-stroked-button
                  type="button"
                  class="palette-menu"
                  [matMenuTriggerFor]="paletteMenu"
                  [matMenuTriggerRestoreFocus]="false"
                >
                  <mat-icon>add</mat-icon> Add field
                </button>
                <mat-menu #paletteMenu="matMenu">
                  @for (t of palette; track t.type) {
                    <button
                      mat-menu-item
                      type="button"
                      [attr.aria-label]="addName(t)"
                      (click)="addFromPalette(t.type)"
                    >
                      <mat-icon>{{ t.icon }}</mat-icon> {{ t.name }}
                    </button>
                  }
                </mat-menu>
                <div
                  class="palette-list"
                  role="list"
                  aria-labelledby="palette-heading"
                  cdkDropList
                  id="field-palette"
                  cdkDropListSortingDisabled
                  [cdkDropListConnectedTo]="['field-canvas']"
                  [cdkDropListEnterPredicate]="noDrop"
                >
                  @for (t of palette; track t.type) {
                    <div role="listitem" class="palette-item" cdkDrag [cdkDragData]="t.type">
                      <button
                        type="button"
                        class="palette-button"
                        [attr.aria-label]="addName(t)"
                        (click)="addFromPalette(t.type)"
                      >
                        <mat-icon aria-hidden="true">{{ t.icon }}</mat-icon>
                        <span>{{ t.name }}</span>
                      </button>
                      <div class="drop-placeholder" *cdkDragPlaceholder></div>
                    </div>
                  }
                </div>
              </section>

              <section class="canvas-section" aria-labelledby="fields-heading">
                <h2 id="fields-heading" class="panel-title">Fields</h2>
                <div
                  class="canvas"
                  role="list"
                  aria-labelledby="fields-heading"
                  cdkDropList
                  id="field-canvas"
                  [cdkDropListData]="fields.controls"
                  (cdkDropListDropped)="drop($event)"
                >
                  @for (
                    group of fields.controls;
                    track group;
                    let i = $index, first = $first, last = $last
                  ) {
                    <mat-card
                      appearance="outlined"
                      class="field"
                      role="listitem"
                      cdkDrag
                      cdkDragLockAxis="y"
                      [cdkDragData]="group"
                      [class.selected]="group === selected()"
                      [attr.aria-current]="group === selected() ? 'true' : null"
                    >
                      <div class="field-row">
                        <span
                          class="handle"
                          cdkDragHandle
                          title="Drag to reorder"
                          aria-hidden="true"
                          ><mat-icon>drag_indicator</mat-icon></span
                        >
                        <span class="field-tile" aria-hidden="true"
                          ><mat-icon>{{ typeInfo(group.controls.type.value).icon }}</mat-icon></span
                        >
                        <div class="field-summary">
                          <button
                            type="button"
                            class="select-field"
                            [attr.aria-describedby]="describedBy(group, i)"
                            (click)="select(group)"
                            (focus)="select(group)"
                          >
                            {{ labelOf(group) }}
                          </button>
                          <span class="field-meta" [id]="'field-meta-' + i"
                            >{{ typeInfo(group.controls.type.value).name }} ·
                            <code class="key-meta">{{
                              group.controls.key.value || 'no key yet'
                            }}</code>
                            @if (group.controls.required.value) {
                              · <span class="required-chip">Required</span>
                            }
                          </span>
                        </div>
                        <button
                          mat-icon-button
                          type="button"
                          (click)="moveField(i, -1)"
                          [disabled]="first"
                          aria-label="Move up"
                        >
                          <mat-icon>arrow_upward</mat-icon>
                        </button>
                        <button
                          mat-icon-button
                          type="button"
                          (click)="moveField(i, 1)"
                          [disabled]="last"
                          aria-label="Move down"
                        >
                          <mat-icon>arrow_downward</mat-icon>
                        </button>
                        <button
                          mat-icon-button
                          type="button"
                          (click)="removeField(i)"
                          aria-label="Remove field"
                        >
                          <mat-icon>delete</mat-icon>
                        </button>
                      </div>
                      @for (message of cardErrors(group); track message; let e = $index) {
                        <p class="failure field-error" [id]="errorId(i, e)">{{ message }}</p>
                      }
                      <div class="drop-placeholder" *cdkDragPlaceholder></div>
                    </mat-card>
                  } @empty {
                    <p class="canvas-empty" role="listitem">
                      No fields yet. Add one from the field types, or drag one here.
                    </p>
                  }
                </div>
              </section>

              <section class="properties" aria-labelledby="properties-heading">
                <h2 id="properties-heading" class="panel-title">Field settings</h2>
                @for (group of selectedList(); track group) {
                  <div [formGroup]="group" class="props">
                    <mat-form-field appearance="outline">
                      <mat-label>Label</mat-label>
                      <input matInput [id]="labelInputId" formControlName="label" />
                      <mat-error>{{ fieldError(group, 'label', 'Label') }}</mat-error>
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Type</mat-label>
                      <mat-select formControlName="type" (selectionChange)="onTypeChange(group)">
                        @for (t of palette; track t.type) {
                          <mat-option [value]="t.type">{{ t.name }}</mat-option>
                        }
                      </mat-select>
                    </mat-form-field>
                    <mat-checkbox formControlName="required">Required</mat-checkbox>
                    @switch (settingsOf(group.controls.type.value)) {
                      @case ('options') {
                        <mat-form-field appearance="outline">
                          <mat-label>Options (comma separated)</mat-label>
                          <input matInput formControlName="options" placeholder="Open, Paid" />
                          <mat-error>{{ fieldError(group, 'options', 'Options') }}</mat-error>
                        </mat-form-field>
                        <mat-form-field appearance="outline">
                          <mat-label>Default value</mat-label>
                          <mat-select formControlName="defaultValue">
                            <mat-option [value]="null">None</mat-option>
                            @for (option of optionsOf(group); track option) {
                              <mat-option [value]="option">{{ option }}</mat-option>
                            }
                          </mat-select>
                        </mat-form-field>
                      }
                      @case ('multi-options') {
                        <mat-form-field appearance="outline">
                          <mat-label>Options (comma separated)</mat-label>
                          <input
                            matInput
                            formControlName="options"
                            placeholder="Legal, Finance, HR"
                          />
                          <mat-error>{{ fieldError(group, 'options', 'Options') }}</mat-error>
                        </mat-form-field>
                        <mat-form-field appearance="outline">
                          <mat-label>Default values</mat-label>
                          <mat-select formControlName="defaultValue" multiple>
                            @for (option of optionsOf(group); track option) {
                              <mat-option [value]="option">{{ option }}</mat-option>
                            }
                          </mat-select>
                        </mat-form-field>
                      }
                      @case ('user') {
                        <p class="muted">
                          People pick a member of this organisation when filling it in.
                        </p>
                      }
                      @case ('boolean') {
                        <mat-form-field appearance="outline">
                          <mat-label>Default value</mat-label>
                          <mat-select formControlName="defaultValue">
                            <mat-option [value]="null">None</mat-option>
                            <mat-option [value]="true">Yes</mat-option>
                            <mat-option [value]="false">No</mat-option>
                          </mat-select>
                        </mat-form-field>
                      }
                      @case ('numeric') {
                        @if (group.controls.type.value === 'currency') {
                          <mat-form-field appearance="outline">
                            <mat-label>Currency code</mat-label>
                            <input
                              matInput
                              formControlName="currency"
                              class="currency-code"
                              placeholder="EUR"
                              autocomplete="off"
                            />
                            <mat-error>{{
                              fieldError(group, 'currency', 'Currency code')
                            }}</mat-error>
                          </mat-form-field>
                        }
                        <div class="pair">
                          <mat-form-field appearance="outline">
                            <mat-label>Min</mat-label>
                            <input matInput type="number" formControlName="min" />
                            <mat-error>{{ fieldError(group, 'min', 'Min') }}</mat-error>
                          </mat-form-field>
                          <mat-form-field appearance="outline">
                            <mat-label>Max</mat-label>
                            <input matInput type="number" formControlName="max" />
                            <mat-error>{{ fieldError(group, 'max', 'Max') }}</mat-error>
                          </mat-form-field>
                        </div>
                        <mat-form-field appearance="outline">
                          <mat-label>Default value</mat-label>
                          <input
                            matInput
                            type="number"
                            formControlName="defaultValue"
                            [attr.step]="group.controls.type.value === 'number' ? null : '0.01'"
                          />
                          <mat-error>{{
                            fieldError(group, 'defaultValue', 'Default value')
                          }}</mat-error>
                        </mat-form-field>
                      }
                      @default {
                        @if (
                          group.controls.type.value === 'text' ||
                          group.controls.type.value === 'textarea'
                        ) {
                          <mat-form-field appearance="outline"
                            ><mat-label>Max length</mat-label
                            ><input matInput type="number" formControlName="maxLength"
                          /></mat-form-field>
                        }
                        @if (group.controls.type.value === 'textarea') {
                          <mat-form-field appearance="outline">
                            <mat-label>Default value</mat-label>
                            <textarea matInput rows="3" formControlName="defaultValue"></textarea>
                            <mat-error>{{
                              fieldError(group, 'defaultValue', 'Default value')
                            }}</mat-error>
                          </mat-form-field>
                        } @else {
                          <mat-form-field appearance="outline">
                            <mat-label>Default value</mat-label>
                            <input
                              matInput
                              [type]="defaultInputType(group.controls.type.value)"
                              formControlName="defaultValue"
                            />
                            <mat-error>{{
                              fieldError(group, 'defaultValue', 'Default value')
                            }}</mat-error>
                          </mat-form-field>
                        }
                      }
                    }
                    <section class="advanced" aria-labelledby="advanced-heading">
                      <h3 id="advanced-heading">Advanced</h3>
                      <div class="key-line">
                        <span class="key-name" id="field-key-name">Key</span>
                        <code
                          class="key-value"
                          role="textbox"
                          aria-readonly="true"
                          tabindex="0"
                          aria-labelledby="field-key-name"
                          >{{ group.controls.key.value || '—' }}</code
                        >
                        <button
                          mat-icon-button
                          type="button"
                          class="copy-key"
                          aria-label="Copy key"
                          [disabled]="!group.controls.key.value"
                          (click)="copyKey(group.controls.key.value)"
                        >
                          <mat-icon>content_copy</mat-icon>
                        </button>
                      </div>
                      <p class="hint">
                        {{
                          isSaved(group)
                            ? 'Fixed: records store their values under this key.'
                            : 'Made from the name you give the field; fixed once saved.'
                        }}
                      </p>
                      @if (!group.controls.label.invalid && fieldError(group, 'key', 'Key'); as e) {
                        <p class="failure" role="alert">{{ e }}</p>
                      }
                    </section>
                  </div>
                } @empty {
                  <p class="muted">Select a field to change its settings.</p>
                }
              </section>
            </div>
          </div>
        } @else {
          <div
            class="preview ct-panel"
            role="tabpanel"
            id="builder-panel-preview"
            aria-labelledby="builder-tab-preview"
            tabindex="0"
            (keydown.enter)="keepPreviewLocal($event)"
          >
            <p class="muted">
              How people see the metadata of a new record of this type. Nothing typed here is saved.
            </p>
            @if (previewFields().length === 0) {
              <p class="empty">Add a field to see it here.</p>
            } @else {
              <app-metadata-form [fields]="previewFields()" [group]="previewGroup()" />
            }
          </div>
        }
        <div class="row">
          <span class="spacer"></span>
          @if (failure()) {
            <p class="failure">{{ failure() }}</p>
          }
          <button mat-flat-button type="submit" [disabled]="busy()">
            {{ isNew() ? 'Create' : 'Save changes' }}
          </button>
        </div>
      </form>
    } @else if (readonly() && !loader.error() && original(); as t) {
      <section class="summary" aria-labelledby="fields-heading">
        @if (t.description) {
          <p>{{ t.description }}</p>
        }
        <h2 id="fields-heading">Fields</h2>
        @if (t.fields.length === 0) {
          <p class="empty">This content type has no fields.</p>
        } @else {
          <div class="table-wrap">
            <table
              class="full fields-table stack-table"
              role="table"
              aria-labelledby="fields-heading"
            >
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">Label</th>
                  <th scope="col" role="columnheader">Key</th>
                  <th scope="col" role="columnheader">Type</th>
                  <th scope="col" role="columnheader">Required</th>
                  <th scope="col" role="columnheader">Options and default</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                @for (field of t.fields; track field.key) {
                  <tr role="row">
                    <td role="cell" class="stack-title">{{ field.label }}</td>
                    <td role="cell" data-label="Key">
                      <code>{{ field.key }}</code>
                    </td>
                    <td role="cell" data-label="Type">{{ typeInfo(field.type).name }}</td>
                    <td role="cell" data-label="Required">{{ field.required ? 'Yes' : 'No' }}</td>
                    <td role="cell" data-label="Options and default">{{ rules(field) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    }
  `,
  styles: `
    .summary {
      max-width: 1040px;
    }
    .fields-table {
      border-collapse: collapse;
    }
    @media (min-width: 600px) {
      .fields-table th,
      .fields-table td {
        text-align: start;
        padding: var(--ct-space-2) var(--ct-space-3);
        border-bottom: 1px solid var(--ct-color-border);
        vertical-align: top;
      }
      .fields-table th {
        font: var(--mat-sys-title-small);
      }
    }
    .editor {
      max-width: 1280px;
    }
    .name {
      width: 280px;
      max-width: 100%;
    }
    .description {
      flex: 1;
      min-width: min(240px, 100%);
    }
    .schema-banner {
      margin: 0;
      background: var(--ct-color-warning-soft);
      border-color: var(--ct-color-warning-border);
    }
    .schema-banner > .mat-icon {
      color: var(--ct-color-warning);
    }
    .tabs {
      display: flex;
      gap: var(--ct-space-2);
      border-block-end: 1px solid var(--ct-color-border);
    }
    [role='tab'] {
      background: none;
      border: 0;
      border-block-end: 2px solid transparent;
      padding: var(--ct-space-2) var(--ct-space-4);
      font: var(--ct-font-body-strong);
      color: var(--ct-color-text-secondary);
      cursor: pointer;
    }
    [role='tab'][aria-selected='true'] {
      color: var(--ct-color-primary-text);
      border-block-end-color: var(--ct-color-primary);
    }
    button:not(.mat-mdc-button-base):focus-visible,
    .key-value:focus-visible,
    .preview:focus-visible {
      outline: var(--ct-focus-width) solid var(--ct-color-focus);
      outline-offset: var(--ct-focus-offset);
      border-radius: var(--ct-radius-sm);
    }
    .builder-panel {
      container-type: inline-size;
    }
    .builder {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--ct-space-4);
      align-items: start;
    }
    .panel-title {
      margin: 0 0 var(--ct-space-2);
      font: var(--ct-font-section);
    }
    .palette-heading,
    .palette-list {
      display: none;
    }
    .palette-list {
      gap: var(--ct-space-1);
    }
    .palette-button {
      display: flex;
      align-items: center;
      gap: var(--ct-space-2);
      inline-size: 100%;
      padding: var(--ct-space-2);
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-surface);
      color: var(--ct-color-text);
      font: var(--ct-font-body);
      text-align: start;
      cursor: grab;
    }
    .palette-button:hover {
      background: var(--ct-color-surface-hover);
    }
    .palette-button .mat-icon,
    .field-tile {
      color: var(--ct-color-on-primary-soft);
    }
    .canvas {
      display: grid;
      gap: var(--ct-space-2);
      min-block-size: 96px;
    }
    .canvas-empty {
      margin: 0;
      padding: var(--ct-space-6) var(--ct-space-4);
      border: 1px dashed var(--ct-color-border-strong);
      border-radius: var(--ct-radius-md);
      color: var(--ct-color-text-secondary);
      text-align: center;
    }
    .field {
      padding: var(--ct-space-2) var(--ct-space-3);
    }
    .field.selected {
      background: var(--ct-color-surface-selected);
      box-shadow: inset 0 0 0 2px var(--ct-color-primary);
    }
    .field-row {
      display: flex;
      align-items: center;
      gap: var(--ct-space-2);
    }
    .handle {
      display: flex;
      color: var(--ct-color-text-secondary);
      cursor: grab;
      touch-action: none;
    }
    .field-tile {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 32px;
      block-size: 32px;
      border-radius: var(--ct-radius-sm);
      background: var(--ct-color-primary-soft);
    }
    .field-summary {
      flex: 1;
      min-inline-size: 0;
      display: grid;
    }
    .select-field {
      background: none;
      border: 0;
      padding: 0;
      font: var(--ct-font-body-strong);
      color: var(--ct-color-text);
      text-align: start;
      cursor: pointer;
      overflow-wrap: anywhere;
    }
    .field-meta,
    .hint {
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
      overflow-wrap: anywhere;
    }
    .key-meta,
    .key-value {
      font-family: ui-monospace, monospace;
      overflow-wrap: anywhere;
    }
    .required-chip {
      padding-inline: var(--ct-space-1);
      border-radius: var(--ct-radius-sm);
      background: var(--ct-color-warning-soft);
      color: var(--ct-color-text);
    }
    .field-error {
      margin: var(--ct-space-1) 0 0;
      margin-inline-start: calc(
        var(--ct-space-6) + var(--ct-space-2) + var(--ct-space-8) + var(--ct-space-2)
      );
      font: var(--ct-font-meta);
    }
    .drop-placeholder {
      min-block-size: 48px;
      border: 2px dashed var(--ct-color-primary);
      border-radius: var(--ct-radius-md);
      background: var(--ct-color-primary-soft);
    }
    .cdk-drag-preview {
      box-shadow: var(--ct-elevation-3);
    }
    .cdk-drag-animating,
    .canvas.cdk-drop-list-dragging .field:not(.cdk-drag-placeholder) {
      transition: transform var(--ct-motion-base) var(--ct-ease);
    }
    .properties {
      padding: var(--ct-space-4);
      background: var(--ct-color-surface);
      border: 1px solid var(--ct-color-border);
      border-radius: var(--ct-radius-lg);
    }
    .props {
      display: grid;
    }
    .props mat-form-field {
      inline-size: 100%;
    }
    .pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--ct-space-2);
    }
    .props > mat-checkbox {
      margin-block-end: var(--ct-space-3);
    }
    .currency-code {
      text-transform: uppercase;
    }
    .advanced {
      border-block-start: 1px solid var(--ct-color-border);
      padding-block-start: var(--ct-space-2);
    }
    .advanced h3 {
      margin: 0;
      font: var(--ct-font-body-strong);
    }
    .key-line {
      display: flex;
      align-items: center;
      gap: var(--ct-space-1);
      font: var(--ct-font-meta);
      color: var(--ct-color-text-secondary);
    }
    .hint {
      margin: 0 0 var(--ct-space-2);
    }
    .preview {
      padding: var(--ct-space-4);
    }
    @container (min-width: 900px) {
      .builder {
        grid-template-columns: 200px minmax(0, 1fr) 320px;
      }
      .palette-heading {
        display: block;
      }
      .palette-list {
        display: grid;
      }
      .palette-menu {
        display: none;
      }
      .properties {
        position: sticky;
        top: var(--ct-space-4);
      }
    }
  `,
})
export class ContentTypeEditorPage implements OnInit {
  readonly id = input<string>();
  private readonly session = inject(SessionStore);
  private readonly api = inject(ContentTypesApi);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly savedFields = new WeakSet<FieldGroup>();
  private readonly keyFollowers = new WeakMap<FieldGroup, Subscription>();

  protected readonly palette = FIELD_TYPE_CATALOG;
  protected readonly tabs: readonly { view: BuilderView; name: string }[] = [
    { view: 'fields', name: 'Fields' },
    { view: 'preview', name: 'Preview' },
  ];
  protected readonly labelInputId = LABEL_INPUT_ID;
  protected readonly addName = addFieldName;
  protected readonly typeInfo = fieldTypeInfo;
  protected readonly original = signal<ContentType | null>(null);
  protected readonly isNew = computed(() => !this.id());
  protected readonly readonly = computed(() => !this.session.isAdmin());
  protected readonly heading = computed(() => {
    if (this.isNew()) return 'New content type';
    const name = this.original()?.name;
    if (!name) return 'Content type';
    return this.readonly() ? name : `Edit ${name}`;
  });
  protected readonly busy = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly loader = new Loader();
  protected readonly rules = fieldRules;
  protected readonly settingsOf = settingsKind;
  protected readonly defaultInputType = defaultInputType;
  protected readonly selected = signal<FieldGroup | null>(null);
  protected readonly selectedList = computed(() => {
    const group = this.selected();
    return group ? [group] : [];
  });
  protected readonly view = signal<BuilderView>('fields');
  protected readonly noDrop = (): boolean => false;
  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    description: ['', [Validators.maxLength(500)]],
    aiExtraction: [false],
    fields: new FormArray<FieldGroup>([]),
  });
  private readonly formChanges = toSignal(this.form.valueChanges, { initialValue: null });

  protected readonly schemaChange = computed(() => {
    this.formChanges();
    const saved = this.original();
    if (this.isNew() || !saved) return null;
    return fieldsChanged(saved.fields, this.toBody().fields) ? saved.schemaVersion : null;
  });

  protected readonly previewFields = computed<FieldDefinition[]>(() => {
    this.formChanges();
    return this.toBody().fields.map((field, index) => ({
      ...field,
      key: `preview${index}`,
      label: field.label || 'Untitled field',
    }));
  });
  protected readonly previewGroup = computed(() => buildMetadataGroup(this.previewFields()));

  protected get fields(): FormArray<FieldGroup> {
    return this.form.controls.fields;
  }

  async ngOnInit(): Promise<void> {
    if (this.id()) await this.load();
    else this.addField();
  }

  protected async load(): Promise<void> {
    const id = this.id();
    if (!id) return;
    await this.loader.run(
      () => this.api.get(id),
      (type) => {
        this.original.set(type);
        this.form.patchValue({
          name: type.name,
          description: type.description,
          aiExtraction: type.aiExtraction === true,
        });
        this.fields.clear();
        for (const field of type.fields) {
          const group = this.fieldGroup(field);
          this.savedFields.add(group);
          this.fields.push(group);
        }
        this.selected.set(this.fields.at(0) ?? null);
      },
    );
  }

  protected error(path: string, label: string): string | null {
    return errorText(this.form.get(path), label);
  }

  protected fieldError(group: FieldGroup, name: FieldControlName, label: string): string | null {
    return errorText(group.controls[name], label);
  }

  protected cardErrors(group: FieldGroup): string[] {
    const c = group.controls;
    const messages = [
      errorText(c.label, 'Label'),
      c.label.invalid ? null : errorText(c.key, 'Key'),
      errorText(c.options, 'Options'),
      errorText(c.currency, 'Currency code'),
      errorText(c.min, 'Min'),
      errorText(c.max, 'Max'),
      errorText(c.maxLength, 'Max length'),
      errorText(c.defaultValue, 'Default value'),
    ].filter((message): message is string => message !== null);
    return [...new Set(messages)];
  }

  protected errorId(card: number, error: number): string {
    return `field-error-${card}-${error}`;
  }

  protected describedBy(group: FieldGroup, card: number): string {
    const errors = this.cardErrors(group).map((_, error) => this.errorId(card, error));
    return [`field-meta-${card}`, ...errors].join(' ');
  }

  protected labelOf(group: FieldGroup): string {
    return group.controls.label.value.trim() || 'Untitled field';
  }

  protected isSaved(group: FieldGroup): boolean {
    return this.savedFields.has(group);
  }

  protected select(group: FieldGroup): void {
    this.selected.set(group);
  }

  protected optionsOf(group: FieldGroup): string[] {
    return group.controls.options.value
      .split(',')
      .map((o) => o.trim())
      .filter((o) => o !== '');
  }

  protected onTypeChange(group: FieldGroup): void {
    clearServerErrors(Object.values(group.controls));
    group.controls.defaultValue.setValue(null);
    group.controls.currency.updateValueAndValidity();
  }

  protected onTabKey(event: KeyboardEvent): void {
    let next: BuilderView | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      next = this.view() === 'fields' ? 'preview' : 'fields';
    } else if (event.key === 'Home') next = 'fields';
    else if (event.key === 'End') next = 'preview';
    if (!next) return;
    event.preventDefault();
    this.view.set(next);
    document.getElementById(`builder-tab-${next}`)?.focus();
  }

  protected keepPreviewLocal(event: Event): void {
    if (event.target instanceof HTMLInputElement) event.preventDefault();
  }

  protected async copyKey(key: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(key);
      this.notify.success('Key copied');
    } catch {
      this.notify.info('Select the key and copy it manually');
    }
  }

  protected addFromPalette(type: FieldType, index = this.fields.length): void {
    this.addField(type, index);
    afterNextRender(() => document.getElementById(LABEL_INPUT_ID)?.focus(), {
      injector: this.injector,
    });
  }

  protected addField(type: FieldType = 'text', index = this.fields.length): void {
    const group = this.fieldGroup(undefined, type);
    const following = group.controls.label.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((label) => {
        if (!this.savedFields.has(group)) group.controls.key.setValue(this.keyFor(group, label));
      });
    this.keyFollowers.set(group, following);
    this.fields.insert(index, group);
    this.selected.set(group);
  }

  protected removeField(index: number): void {
    const group = this.fields.at(index);
    this.keyFollowers.get(group)?.unsubscribe();
    this.fields.removeAt(index);
    const next = this.fields.at(Math.min(index, this.fields.length - 1)) ?? null;
    this.selected.set(next);
    this.focusAfterRender((host) =>
      next
        ? this.cardOf(host, next)?.querySelector<HTMLElement>('button.select-field')
        : this.paletteControl(host),
    );
  }

  private focusAfterRender(find: (host: HTMLElement) => HTMLElement | null | undefined): void {
    afterNextRender(() => find(this.host.nativeElement)?.focus(), { injector: this.injector });
  }

  private cardOf(host: HTMLElement, group: FieldGroup): HTMLElement | undefined {
    const index = this.fields.controls.indexOf(group);
    return host.querySelectorAll<HTMLElement>('#field-canvas > mat-card')[index];
  }

  private paletteControl(host: HTMLElement): HTMLElement | null {
    const list = host.querySelector<HTMLElement>('.palette-list');
    if (list && getComputedStyle(list).display !== 'none') {
      return list.querySelector<HTMLElement>('button');
    }
    return host.querySelector<HTMLElement>('button.palette-menu');
  }

  private keyFor(group: FieldGroup, label: string): string {
    if (label.trim() === '') return '';
    const taken = new Set([
      ...(this.original()?.fields ?? []).map((field) => field.key),
      ...this.fields.controls
        .filter((other) => other !== group)
        .map((other) => other.controls.key.value),
    ]);
    return generateFieldKey(label, taken);
  }

  protected moveField(index: number, delta: number): void {
    const group = this.fields.at(index);
    if (!this.moveTo(index, index + delta)) return;
    const same = delta < 0 ? 'Move up' : 'Move down';
    const other = delta < 0 ? 'Move down' : 'Move up';
    this.focusAfterRender((host) => {
      const card = this.cardOf(host, group);
      const button = card?.querySelector<HTMLButtonElement>(`button[aria-label="${same}"]`);
      return button && !button.disabled
        ? button
        : card?.querySelector<HTMLButtonElement>(`button[aria-label="${other}"]`);
    });
  }

  protected drop(event: CdkDragDrop<FieldGroup[], unknown, unknown>): void {
    if (event.previousContainer === event.container) {
      this.moveTo(event.previousIndex, event.currentIndex);
    } else if (event.isPointerOverContainer && isFieldType(event.item.data)) {
      this.addFromPalette(event.item.data, event.currentIndex);
    }
  }

  private moveTo(from: number, to: number): boolean {
    if (from === to || to < 0 || to >= this.fields.length) return false;
    const control = this.fields.at(from);
    this.fields.removeAt(from, { emitEvent: false });
    this.fields.insert(to, control);
    return true;
  }

  protected async save(): Promise<void> {
    clearServerErrors(this.fields.controls.flatMap((group) => Object.values(group.controls)));
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.showFirstInvalidField();
      return;
    }
    this.busy.set(true);
    this.failure.set(null);
    try {
      const id = this.id();
      const body = this.toBody();
      const saved = id ? await this.api.update(id, body) : await this.api.create(body);
      this.original.set(saved);
      for (const group of this.fields.controls) {
        this.savedFields.add(group);
        this.keyFollowers.get(group)?.unsubscribe();
      }
      this.notify.success(id ? `Saved (schema v${saved.schemaVersion})` : 'Content type created');
      if (!id) await this.router.navigate(['/content-types', saved.id]);
    } catch (error) {
      this.failure.set(applyServerErrors(this.form, error).message);
      this.showFirstInvalidField();
    } finally {
      this.busy.set(false);
    }
  }

  private showFirstInvalidField(): void {
    const invalid = this.fields.controls.find((group) => group.invalid);
    if (!invalid) return;
    this.view.set('fields');
    this.selected.set(invalid);
  }

  private fieldGroup(field?: FieldDefinition, type: FieldType = 'text'): FieldGroup {
    const group: FieldGroup = this.fb.group({
      key: this.fb.control(field?.key ?? '', [
        Validators.required,
        Validators.pattern(KEY_PATTERN),
        serverError,
      ]),
      label: this.fb.control(field?.label ?? '', [
        requiredText,
        Validators.maxLength(80),
        serverError,
      ]),
      type: this.fb.control<FieldType>(field?.type ?? type, [serverError]),
      required: this.fb.control(field?.required ?? false, [serverError]),
      options: this.fb.control(field?.options?.join(', ') ?? '', [serverError]),
      defaultValue: new FormControl<string | number | boolean | string[] | null>(
        field?.type === 'datetime' && typeof field.defaultValue === 'string'
          ? utcToLocalInput(field.defaultValue)
          : (field?.defaultValue ?? null),
        [serverError],
      ),
      min: new FormControl<number | null>(field?.min ?? null, [serverError]),
      max: new FormControl<number | null>(field?.max ?? null, [serverError]),
      maxLength: new FormControl<number | null>(field?.maxLength ?? null, [serverError]),
      currency: this.fb.control(field?.currency ?? '', [currencyCode, serverError]),
    });
    group.controls.currency.updateValueAndValidity();
    if (field?.type === 'datetime' && typeof field.defaultValue === 'string') {
      rememberStoredUtc(group.controls.defaultValue, field.defaultValue);
    }
    return group;
  }

  private toBody(): ContentTypeBody {
    const raw = this.form.getRawValue();
    const fields = raw.fields.map((value, index) => {
      const field: FieldDefinition = {
        key: value.key.trim(),
        label: value.label.trim(),
        type: value.type,
        required: value.required,
      };
      const kind = settingsKind(value.type);
      if (kind === 'options' || kind === 'multi-options') {
        field.options = value.options
          .split(',')
          .map((o) => o.trim())
          .filter((o) => o !== '');
      }
      if (value.type === 'currency') field.currency = value.currency.trim().toUpperCase();
      if (kind === 'numeric') {
        if (present(value.min)) field.min = Number(value.min);
        if (present(value.max)) field.max = Number(value.max);
      }
      if ((value.type === 'text' || value.type === 'textarea') && present(value.maxLength)) {
        field.maxLength = Number(value.maxLength);
      }
      const fallback = value.defaultValue;
      if (Array.isArray(fallback)) {
        if (fallback.length > 0) field.defaultValue = fallback;
      } else if (fallback !== null && fallback !== '' && value.type !== 'user') {
        if (kind === 'numeric') field.defaultValue = Number(fallback);
        else if (value.type === 'datetime') {
          const control = this.fields.at(index).controls.defaultValue;
          const utc = typeof fallback === 'string' ? utcForSave(control, fallback) : null;
          if (utc) field.defaultValue = utc;
        } else field.defaultValue = fallback;
      }
      return field;
    });
    const body: ContentTypeBody = {
      name: raw.name.trim(),
      description: raw.description.trim(),
      fields,
    };
    if (raw.aiExtraction || this.original()?.aiExtraction !== undefined) {
      body.aiExtraction = raw.aiExtraction;
    }
    return body;
  }
}
