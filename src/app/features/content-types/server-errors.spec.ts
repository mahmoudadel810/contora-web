import { FormArray, FormControl, FormGroup } from '@angular/forms';
import { applyServerErrors, clearServerErrors, serverError } from './server-errors';

const refusal = (path: string, message: string) => ({
  status: 400,
  code: 'VALIDATION_FAILED',
  message: 'Invalid content type',
  details: [{ path, message }],
});

describe('server errors that survive re-validation', () => {
  const form = () =>
    new FormGroup({
      name: new FormControl('Invoice'),
      price: new FormControl<number | null>(-5, [serverError]),
    });

  it('keeps the message through updateValueAndValidity while the value is unchanged', () => {
    const f = form();
    applyServerErrors(f, refusal('price', 'Must be at least 0'));
    expect(f.controls.price.errors).toEqual({ server: 'Must be at least 0' });
    expect(f.controls.price.touched).toBe(true);
    f.controls.price.updateValueAndValidity();
    expect(f.controls.price.errors).toEqual({ server: 'Must be at least 0' });
    expect(f.invalid).toBe(true);
  });

  it('forgets the message once the value changes, even back to the refused one', () => {
    const f = form();
    applyServerErrors(f, refusal('price', 'Must be at least 0'));
    f.controls.price.setValue(5);
    expect(f.controls.price.errors).toBeNull();
    f.controls.price.setValue(-5);
    expect(f.controls.price.errors).toBeNull();
  });

  it('falls back to setErrors for a control without the validator', () => {
    const f = form();
    applyServerErrors(f, refusal('name', 'Name is taken'));
    expect(f.controls.name.errors).toEqual({ server: 'Name is taken' });
  });

  it('clears recorded messages on request', () => {
    const f = form();
    applyServerErrors(f, refusal('price', 'Must be at least 0'));
    clearServerErrors([f.controls.price]);
    expect(f.controls.price.errors).toBeNull();
  });
});

describe('server errors on a field of a form array', () => {
  const form = () =>
    new FormGroup({
      fields: new FormArray([
        new FormGroup({
          label: new FormControl('Status', [serverError]),
          options: new FormControl('Open, Open', [serverError]),
        }),
      ]),
    });
  const options = (f: ReturnType<typeof form>) => f.controls.fields.at(0).controls.options;

  it('shows a message on one option on the field’s options control', () => {
    const f = form();
    applyServerErrors(f, {
      ...refusal('fields.0.options.1', 'Options must be unique'),
      details: [
        { path: 'fields.0.options.1', message: 'Options must be unique' },
        { path: 'fields.0.options.2', message: 'Option is too long' },
      ],
    });
    expect(options(f).errors).toEqual({ server: 'Options must be unique' });
    expect(options(f).touched).toBe(true);
  });

  it('records and clears without value events, so a label’s followers do not run', () => {
    const f = form();
    const label = f.controls.fields.at(0).controls.label;
    const changes = vi.fn();
    label.valueChanges.subscribe(changes);
    applyServerErrors(f, refusal('fields.0.label', 'Label is reserved'));
    expect(label.errors).toEqual({ server: 'Label is reserved' });
    expect(f.invalid).toBe(true);
    clearServerErrors([label]);
    expect(label.errors).toBeNull();
    expect(f.valid).toBe(true);
    expect(changes).not.toHaveBeenCalled();
  });
});
