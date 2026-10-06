import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PageHeader, type Crumb } from './page-header';

@Component({
  imports: [PageHeader],
  template: `
    <app-page-header
      [title]="title"
      [subtitle]="subtitle"
      [breadcrumbs]="crumbs"
      [back]="back"
      [backToParent]="backToParent"
      breadcrumbLabel="Folder path"
    >
      <span pageHeaderMeta class="meta">v2</span>
      <button type="button">New folder</button>
    </app-page-header>
  `,
})
class Host {
  title = 'Invoices';
  subtitle: string | null = 'Everything filed for 2026';
  crumbs: Crumb[] = [
    { label: 'Repository', link: ['/repository', 'root'] },
    { label: 'Finance', link: ['/repository', 'f1'] },
  ];
  back: Crumb | null = null;
  backToParent = true;
}

describe('PageHeader', () => {
  const render = async (patch: Partial<Host> = {}) => {
    TestBed.configureTestingModule({ imports: [Host], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Host);
    Object.assign(fixture.componentInstance, patch);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };
  const backButton = (host: HTMLElement) => host.querySelector<HTMLAnchorElement>('a.back');

  it('renders one h1 with the title, the subtitle, the meta content and the actions', async () => {
    const host = await render();
    const headings = host.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent?.trim()).toBe('Invoices');
    expect(host.querySelector('.subtitle')?.textContent?.trim()).toBe('Everything filed for 2026');
    expect(host.querySelector('.title-row .meta')?.textContent).toBe('v2');
    expect(host.querySelector('.actions button')?.textContent).toBe('New folder');
  });

  it('renders the ancestors as a labelled breadcrumb of links', async () => {
    const host = await render();
    const nav = host.querySelector('nav');
    expect(nav?.getAttribute('aria-label')).toBe('Folder path');
    const links = [...(nav?.querySelectorAll('a') ?? [])];
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Repository', 'Finance']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/repository/root',
      '/repository/f1',
    ]);
  });

  it('leaves out the breadcrumb and subtitle when there are none', async () => {
    const host = await render({ crumbs: [], subtitle: null });
    expect(host.querySelector('nav')).toBeNull();
    expect(host.querySelector('.subtitle')).toBeNull();
  });

  it('leads Back to the last breadcrumb, the parent, before the title', async () => {
    const host = await render();
    const back = backButton(host);
    expect(back?.getAttribute('aria-label')).toBe('Back to Finance');
    expect(back?.getAttribute('href')).toBe('/repository/f1');
    expect(back?.nextElementSibling?.tagName).toBe('H1');
  });

  it('lets an explicit back win over the breadcrumbs', async () => {
    const host = await render({ back: { label: 'Overview', link: '/admin' } });
    expect(backButton(host)?.getAttribute('aria-label')).toBe('Back to Overview');
    expect(backButton(host)?.getAttribute('href')).toBe('/admin');
  });

  it('shows an explicit back on a page without breadcrumbs', async () => {
    const host = await render({ crumbs: [], back: { label: 'Repository', link: ['/repository'] } });
    expect(host.querySelector('nav')).toBeNull();
    expect(backButton(host)?.getAttribute('aria-label')).toBe('Back to Repository');
  });

  it('shows no Back on a top-level page, or when the parent is opted out', async () => {
    expect(backButton(await render({ crumbs: [] }))).toBeNull();
    TestBed.resetTestingModule();
    expect(backButton(await render({ backToParent: false }))).toBeNull();
  });
});
