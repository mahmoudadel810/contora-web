import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import {
  MAX_SELECTED_RECORDS,
  type AssistantContext,
  type AssistantPage,
} from '../../core/api/assistant.types';

const OBJECT_ID = /^[a-f0-9]{24}$/;

const idOr = (value: string | null | undefined): string | null =>
  value && OBJECT_ID.test(value) ? value : null;

const SIMPLE_PAGES: Record<string, AssistantPage> = {
  '': 'dashboard',
  dashboard: 'dashboard',
  repository: 'repository',
  'my-records': 'my-records',
  trash: 'trash',
  'content-types': 'content-types',
  audit: 'audit',
  admin: 'admin',
  members: 'members',
  search: 'search',
};

function base(page: AssistantPage): AssistantContext {
  return {
    page,
    recordId: null,
    folderId: null,
    contentTypeId: null,
    search: null,
    selectedRecordIds: [],
  };
}

export function contextFromUrl(url: string): AssistantContext {
  const parsed = new URL(url, 'http://app.invalid');
  const [first = '', second, ...rest] = parsed.pathname.split('/').filter(Boolean);
  const query = parsed.searchParams;

  if (second === undefined) {
    const page = Object.hasOwn(SIMPLE_PAGES, first) ? SIMPLE_PAGES[first] : 'other';
    const context = base(page);
    if (page === 'search') context.search = { q: query.get('q'), tag: query.get('tag') };
    return context;
  }
  if (rest.length > 0) {
    return base(first === 'admin' ? 'admin' : 'other');
  }
  switch (first) {
    case 'repository':
      return { ...base('repository'), folderId: idOr(second) };
    case 'records':
      return second === 'new'
        ? { ...base('repository'), folderId: idOr(query.get('folderId')) }
        : { ...base('record'), recordId: idOr(second) };
    case 'content-types':
      return second === 'new'
        ? base('content-types')
        : { ...base('content-type'), contentTypeId: idOr(second) };
    case 'admin':
    case 'reports':
      return base('admin');
    default:
      return base('other');
  }
}

export interface ContextOverride {
  search?: { q: string | null; tag: string | null } | null;
  selectedRecordIds?: string[];
}

const pathOf = (url: string): string => new URL(url, 'http://app.invalid').pathname;

@Injectable({ providedIn: 'root' })
export class AssistantContextService {
  private readonly router = inject(Router);
  private readonly url = signal(this.router.url);
  private readonly override = signal<{ path: string; values: ContextOverride } | null>(null);

  readonly context = computed<AssistantContext>(() => {
    const url = this.url();
    const fromRoute = contextFromUrl(url);
    const set = this.override();
    const override = set && set.path === pathOf(url) ? set.values : {};
    return {
      ...fromRoute,
      search: override.search !== undefined ? override.search : fromRoute.search,
      selectedRecordIds: (override.selectedRecordIds ?? fromRoute.selectedRecordIds).slice(
        0,
        MAX_SELECTED_RECORDS,
      ),
    };
  });

  constructor() {
    const subscription = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe((event) => {
        const url = event.urlAfterRedirects;
        if (this.override()?.path !== pathOf(url)) this.override.set(null);
        this.url.set(url);
      });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  set(override: ContextOverride): void {
    const navigation = this.router.currentNavigation();
    const path = pathOf(
      navigation
        ? this.router.serializeUrl(navigation.finalUrl ?? navigation.extractedUrl)
        : this.router.url,
    );
    const values: ContextOverride = { ...override };
    if (override.selectedRecordIds) {
      values.selectedRecordIds = override.selectedRecordIds.filter((id) => OBJECT_ID.test(id));
    }
    this.override.update((current) => ({
      path,
      values: current?.path === path ? { ...current.values, ...values } : values,
    }));
  }

  snapshot(): AssistantContext {
    const context = this.context();
    return {
      ...context,
      search: context.search ? { ...context.search } : null,
      selectedRecordIds: [...context.selectedRecordIds],
    };
  }
}
