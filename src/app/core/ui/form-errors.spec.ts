import { FormControl, FormGroup, Validators } from '@angular/forms';
import { errorText, matchesField } from './form-errors';

describe('matchesField', () => {
  const form = () =>
    new FormGroup({
      newPassword: new FormControl('', { nonNullable: true }),
      confirmPassword: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, matchesField('newPassword')],
      }),
    });

  it('flags a value that differs from the sibling', () => {
    const f = form();
    f.controls.newPassword.setValue('Secret123!');
    f.controls.confirmPassword.setValue('Secret123?');
    expect(f.controls.confirmPassword.errors).toEqual({ mismatch: true });
    f.controls.confirmPassword.setValue('Secret123!');
    expect(f.controls.confirmPassword.errors).toBeNull();
  });

  it('carries its own message', () => {
    const f = new FormGroup({
      a: new FormControl('x'),
      b: new FormControl('y', [matchesField('a', 'The passwords do not match')]),
    });
    f.controls.b.updateValueAndValidity();
    f.controls.b.markAsTouched();
    expect(errorText(f.controls.b, 'Confirm new password')).toBe('The passwords do not match');
  });

  it('re-checks when asked after the sibling changes', () => {
    const f = form();
    f.controls.newPassword.setValue('one');
    f.controls.confirmPassword.setValue('one');
    f.controls.newPassword.setValue('two');
    f.controls.confirmPassword.updateValueAndValidity();
    expect(f.controls.confirmPassword.errors).toEqual({ mismatch: true });
  });

  it('leaves an empty value to required', () => {
    const f = form();
    f.controls.newPassword.setValue('one');
    f.controls.confirmPassword.setValue('');
    expect(f.controls.confirmPassword.errors).toEqual({ required: true });
  });
});

describe('errorText', () => {
  it('says which field does not match, once touched', () => {
    const control = new FormControl('x');
    control.setErrors({ mismatch: true });
    expect(errorText(control, 'Confirm new password')).toBeNull();
    control.markAsTouched();
    expect(errorText(control, 'Confirm new password')).toBe('Confirm new password does not match');
  });

  it('says how many decimals a value may have', () => {
    const control = new FormControl(12.345);
    control.setErrors({ decimals: true });
    control.markAsTouched();
    expect(errorText(control, 'Price')).toBe('At most two decimals');
  });

  it('prefers the server message', () => {
    const control = new FormControl('x');
    control.setErrors({ server: 'Wrong password', required: true });
    control.markAsTouched();
    expect(errorText(control, 'Current password')).toBe('Wrong password');
  });
});
