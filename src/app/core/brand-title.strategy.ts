import { inject, Injectable } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { BRAND } from './brand';

export function brandTitle(title: string | undefined | null): string {
  return title ? `${title} · ${BRAND.name}` : BRAND.name;
}

@Injectable({ providedIn: 'root' })
export class BrandTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.title.setTitle(brandTitle(this.buildTitle(snapshot)));
  }
}
