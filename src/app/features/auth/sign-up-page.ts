import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { applyFieldErrors, errorText } from '../../core/ui/form-errors';
import { AuthLayout } from './auth-layout';
import { safeReturnUrl } from './sign-in-page';

@Component({
  selector: 'app-sign-up-page',
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    RouterLink,
    AuthLayout,
  ],
  template: `
    <app-auth-layout
      heading="Create your workspace"
      subtitle="You become the admin of a new tenant"
    >
      <form [formGroup]="form" (ngSubmit)="submit()" class="stack">
        <mat-form-field appearance="outline">
          <mat-label>Organisation name</mat-label>
          <input matInput formControlName="tenantName" autocomplete="organization" />
          <mat-error>{{ error('tenantName', 'Organisation name') }}</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Your name</mat-label>
          <input matInput formControlName="displayName" autocomplete="name" />
          <mat-error>{{ error('displayName', 'Name') }}</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Email</mat-label>
          <input matInput type="email" formControlName="email" autocomplete="email" />
          <mat-error>{{ error('email', 'Email') }}</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Password</mat-label>
          <input matInput type="password" formControlName="password" autocomplete="new-password" />
          <mat-hint>At least 8 characters</mat-hint>
          <mat-error>{{ error('password', 'Password') }}</mat-error>
        </mat-form-field>
        @if (failure()) {
          <p class="failure" role="alert">{{ failure() }}</p>
        }
        <button mat-flat-button type="submit" [disabled]="busy()">Create workspace</button>
        <p>Already registered? <a routerLink="/sign-in">Sign in</a></p>
      </form>
    </app-auth-layout>
  `,
})
export class SignUpPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    tenantName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    displayName: ['', [Validators.required, Validators.maxLength(80)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });
  protected readonly busy = signal(false);
  protected readonly failure = signal<string | null>(null);

  protected error(path: string, label: string): string | null {
    return errorText(this.form.get(path), label);
  }

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.busy.set(true);
    this.failure.set(null);
    try {
      await this.auth.signUp(this.form.getRawValue());
      await this.router.navigateByUrl(
        safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')),
      );
    } catch (error) {
      this.failure.set(applyFieldErrors(this.form, error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
