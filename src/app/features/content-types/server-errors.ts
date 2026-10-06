import type { AbstractControl, FormGroup, ValidatorFn } from '@angular/forms';
import { fieldErrors, toApiError, type ApiError } from '../../core/api/api-error';

const refused = new WeakMap<AbstractControl, { value: string; message: string }>();

const snapshot = (value: unknown): string => JSON.stringify(value ?? null);

const OPTION_PATH = /^(fields\.\d+\.options)\.\d+$/;

export const serverError: ValidatorFn = (control) => {
  const entry = refused.get(control);
  if (!entry) return null;
  if (snapshot(control.value) !== entry.value) {
    refused.delete(control);
    return null;
  }
  return { server: entry.message };
};

export function applyServerErrors(form: FormGroup, error: unknown): ApiError {
  const apiError = toApiError(error);
  const messages = new Map<string, string>();
  for (const [path, message] of fieldErrors(apiError)) {
    const target = path.replace(OPTION_PATH, '$1');
    if (!messages.has(target)) messages.set(target, message);
  }
  for (const [path, message] of messages) {
    const control = form.get(path.split('.'));
    if (!control) continue;
    if (control.hasValidator(serverError)) {
      refused.set(control, { value: snapshot(control.value), message });
      control.updateValueAndValidity({ emitEvent: false });
    } else {
      control.setErrors({ server: message });
    }
    control.markAsTouched();
  }
  return apiError;
}

export function clearServerErrors(controls: Iterable<AbstractControl>): void {
  for (const control of controls) {
    if (refused.delete(control)) control.updateValueAndValidity({ emitEvent: false });
  }
}
