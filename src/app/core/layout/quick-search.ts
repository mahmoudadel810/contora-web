import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';

export interface QuickSearchRequest {
  q: string | null;
}

export interface QuickSearchState {
  focusSearch?: boolean;
}

@Injectable({ providedIn: 'root' })
export class QuickSearch {
  private readonly router = inject(Router);
  private readonly requestsSubject = new Subject<QuickSearchRequest>();
  readonly requests = this.requestsSubject.asObservable();

  search(text: string): Promise<boolean> {
    const q = text.trim();
    if (!q) return this.open();
    if (this.onSearchPage()) {
      this.requestsSubject.next({ q });
      return Promise.resolve(true);
    }
    return this.router.navigate(['/search'], { queryParams: { q } });
  }

  open(): Promise<boolean> {
    if (this.onSearchPage()) {
      this.requestsSubject.next({ q: null });
      return Promise.resolve(true);
    }
    const state: QuickSearchState = { focusSearch: true };
    return this.router.navigate(['/search'], { state });
  }

  private onSearchPage(): boolean {
    const segments = this.router.parseUrl(this.router.url).root.children['primary']?.segments ?? [];
    return segments.length === 1 && segments[0].path === 'search';
  }
}
