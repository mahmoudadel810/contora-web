import { FIELD_TYPES, type FieldType } from '../../core/models';

export interface FieldTypeInfo {
  readonly type: FieldType;
  readonly name: string;
  readonly icon: string;
}

export const FIELD_TYPE_CATALOG: readonly FieldTypeInfo[] = [
  { type: 'text', name: 'Text', icon: 'short_text' },
  { type: 'textarea', name: 'Long text', icon: 'notes' },
  { type: 'number', name: 'Number', icon: 'numbers' },
  { type: 'currency', name: 'Currency', icon: 'payments' },
  { type: 'percentage', name: 'Percentage', icon: 'percent' },
  { type: 'date', name: 'Date', icon: 'calendar_today' },
  { type: 'datetime', name: 'Date and time', icon: 'event' },
  { type: 'time', name: 'Time', icon: 'schedule' },
  { type: 'boolean', name: 'Yes/no', icon: 'toggle_on' },
  { type: 'select', name: 'Dropdown', icon: 'arrow_drop_down_circle' },
  { type: 'multiselect', name: 'Multi-select', icon: 'checklist' },
  { type: 'radio', name: 'Radio buttons', icon: 'radio_button_checked' },
  { type: 'checkboxes', name: 'Checkboxes', icon: 'check_box' },
  { type: 'email', name: 'Email', icon: 'mail' },
  { type: 'phone', name: 'Phone', icon: 'call' },
  { type: 'url', name: 'Link', icon: 'link' },
  { type: 'user', name: 'Person', icon: 'person' },
];

const BY_TYPE = new Map(FIELD_TYPE_CATALOG.map((info) => [info.type, info]));

export function fieldTypeInfo(type: FieldType): FieldTypeInfo {
  return BY_TYPE.get(type) ?? { type, name: type, icon: 'help' };
}

export function addFieldName(info: FieldTypeInfo): string {
  return `Add ${info.name} field`;
}

export function isFieldType(value: unknown): value is FieldType {
  return typeof value === 'string' && (FIELD_TYPES as readonly string[]).includes(value);
}
