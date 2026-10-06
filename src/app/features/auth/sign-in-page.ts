import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { applyFieldErrors, errorText } from '../../core/ui/form-errors';
import { AuthLayout } from './auth-layout';

export function safeReturnUrl(value: string | null): string {
  if (!value || !value.startsWith('/')) return '/dashboard';
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return '/dashboard';
  }
  const offSite = (url: string) => /^\/[/\\]/.test(url) || url.includes('\\');
  return offSite(value) || offSite(decoded) ? '/dashboard' : value;
}

@Component({
  selector: 'app-sign-in-page',
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    RouterLink,
    AuthLayout,
  ],
  template: `
    <app-auth-layout heading="Sign in">
      <form [formGroup]="form" (ngSubmit)="submit()" class="stack">
        <mat-form-field appearance="outline">
          <mat-label>Email</mat-label>
          <input matInput type="email" formControlName="email" autocomplete="email" />
          <mat-error>{{ error('email', 'Email') }}</mat-error>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Password</mat-label>
          <input
            matInput
            type="password"
            formControlName="password"
            autocomplete="current-password"
          />
          <mat-error>{{ error('password', 'Password') }}</mat-error>
        </mat-form-field>
        @if (failure()) {
          <p class="failure" role="alert">{{ failure() }}</p>
        }
        <button mat-flat-button type="submit" [disabled]="busy()">Sign in</button>
        <p>
          No account yet?
          <a routerLink="/sign-up" [queryParams]="route.snapshot.queryParams">Create one</a>
        </p>
      </form>
    </app-auth-layout>
  `,
})
export class SignInPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly route = inject(ActivatedRoute);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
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
      await this.auth.signIn(this.form.getRawValue());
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
