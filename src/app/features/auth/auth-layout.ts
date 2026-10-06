import { Component, input } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { BRAND } from '../../core/brand';
import { BrandMark } from '../../core/ui/brand-mark';

@Component({
  selector: 'app-auth-layout',
  imports: [MatCardModule, BrandMark],
  template: `
    <div class="auth-wrap">
      <div class="brand">
        <app-brand-mark [size]="36" /><span>{{ brand.name }}</span>
      </div>
      <mat-card appearance="outlined" class="auth-card">
        <mat-card-header>
          <mat-card-title>{{ heading() }}</mat-card-title>
          @if (subtitle()) {
            <mat-card-subtitle>{{ subtitle() }}</mat-card-subtitle>
          }
        </mat-card-header>
        <mat-card-content><ng-content /></mat-card-content>
      </mat-card>
    </div>
  `,
  styles: `
    .auth-wrap {
      min-height: 100vh;
      display: grid;
      place-content: center;
      gap: 16px;
      padding: 16px;
      box-sizing: border-box;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font: 650 26px/32px var(--ct-font-family);
      letter-spacing: -0.02em;
      justify-content: center;
    }
    .auth-card {
      width: min(440px, calc(100vw - 32px));
    }
    mat-card-content {
      padding-top: 16px;
    }
  `,
})
export class AuthLayout {
  readonly heading = input.required<string>();
  readonly subtitle = input('');
  protected readonly brand = BRAND;
}
