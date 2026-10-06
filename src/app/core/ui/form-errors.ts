import { AbstractControl, FormGroup, type ValidatorFn } from '@angular/forms';
import { fieldErrors, toApiError, type ApiError } from '../api/api-error';

export function applyFieldErrors(form: FormGroup, error: unknown, prefix = ''): ApiError {
  const apiError = toApiError(error);
  for (const [path, message] of fieldErrors(apiError)) {
    const relative = prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path;
    const control = form.get(relative.split('.'));
    if (control) {
      control.setErrors({ server: message });
      control.markAsTouched();
    }
  }
  return apiError;
}

export function errorText(control: AbstractControl | null, label: string): string | null {
  if (!control || !control.touched || !control.errors) return null;
  const errors = control.errors;
  if (typeof errors['server'] === 'string') return errors['server'];
  if (errors['required']) return `${label} is required`;
  if (errors['email']) return `${label} must be a valid email`;
  if (errors['minlength']) return `${label} is too short`;
  if (errors['maxlength']) return `${label} is too long`;
  if (errors['min']) return `${label} is too small`;
  if (errors['max']) return `${label} is too large`;
  if (errors['pattern']) return `${label} has an invalid format`;
  if (errors['decimals']) return 'At most two decimals';
  if (typeof errors['mismatch'] === 'string') return errors['mismatch'];
  if (errors['mismatch']) return `${label} does not match`;
  return `${label} is invalid`;
}

export function matchesField(sibling: string, message?: string): ValidatorFn {
  return (control) => {
    const other = control.parent?.get(sibling);
    if (!other || !control.value) return null;
    return control.value === other.value ? null : { mismatch: message ?? true };
  };
}
