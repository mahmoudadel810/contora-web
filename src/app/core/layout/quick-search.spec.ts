import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { QuickSearch, type QuickSearchRequest } from './quick-search';

@Component({ template: '' })
class Blank {}

describe('QuickSearch', () => {
  let quick: QuickSearch;
  let router: Router;
  let requests: QuickSearchRequest[];

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'search', component: Blank },
          { path: 'dashboard', component: Blank },
        ]),
      ],
    });
    quick = TestBed.inject(QuickSearch);
    router = TestBed.inject(Router);
    requests = [];
    quick.requests.subscribe((r) => requests.push(r));
    await router.navigateByUrl('/dashboard');
  });

  it('opens the search page with the text as ?q=', async () => {
    await quick.search('  invoice acme ');
    expect(router.url).toBe('/search?q=invoice%20acme');
    expect(requests).toEqual([]);
  });

  it('hands a search to the search page when it is already open', async () => {
    await router.navigateByUrl('/search?q=old&tag=x');
    await quick.search('new');
    expect(requests).toEqual([{ q: 'new' }]);
    expect(router.url).toBe('/search?q=old&tag=x');
  });

  it('opens the search page to type in when the text is empty', async () => {
    await quick.search('   ');
    expect(router.url).toBe('/search');
    expect(router.lastSuccessfulNavigation()?.extras.state).toEqual({ focusSearch: true });
    await quick.open();
    expect(requests).toEqual([{ q: null }]);
  });
});
