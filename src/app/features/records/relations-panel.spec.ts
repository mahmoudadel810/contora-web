import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { RelationList, RelationView } from '../../core/models';
import { describeOther, groupRelations, RelationsPanel } from './relations-panel';

const relation = (id: string, label: string): RelationView => ({
  id,
  kind: 'partOf',
  direction: 'outgoing',
  label,
  other: {
    id: `r-${id}`,
    name: `Record ${id}`,
    contentTypeName: 'Invoice',
    folderId: 'f1',
    folderPath: [{ id: 'f1', name: 'Finance' }],
  },
  createdBy: { id: 'u1', displayName: 'Ada' },
  createdAt: '2026-09-28T10:00:00.000Z',
});

describe('groupRelations', () => {
  it('returns no groups for no relations', () => {
    expect(groupRelations([])).toEqual([]);
  });

  it('groups by label in the dialog order and keeps the list order inside a group', () => {
    const groups = groupRelations([
      relation('1', 'Has part'),
      relation('2', 'References'),
      relation('3', 'Has part'),
      relation('4', 'Related to'),
      relation('5', 'Referenced by'),
    ]);
    expect(groups.map((g) => g.label)).toEqual([
      'Related to',
      'References',
      'Referenced by',
      'Has part',
    ]);
    expect(groups[3].items.map((r) => r.id)).toEqual(['1', '3']);
  });

  it('puts labels it does not know last, alphabetically', () => {
    const groups = groupRelations([
      relation('1', 'Zeta'),
      relation('2', 'Alpha'),
      relation('3', 'Part of'),
    ]);
    expect(groups.map((g) => g.label)).toEqual(['Part of', 'Alpha', 'Zeta']);
  });
});

describe('RelationsPanel', () => {
  let fixture: ComponentFixture<RelationsPanel>;
  let backend: HttpTestingController;

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const list = (items: RelationView[], total = items.length): RelationList => ({ items, total });

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [RelationsPanel],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RelationsPanel);
    fixture.componentRef.setInput('recordId', 'a');
    await settle();
  });

  afterEach(() => backend.verify());

  it('shows the empty state with an add action', async () => {
    backend.expectOne('/api/v1/records/a/relations').flush(list([]));
    await settle();
    expect(text()).toContain('Related records (0)');
    expect(text()).toContain('No related records yet.');
    const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];
    expect(buttons.filter((b) => b.textContent?.includes('Add relation'))).toHaveLength(1);
  });

  it('renders groups, links and named remove buttons, and counts the real total', async () => {
    backend
      .expectOne('/api/v1/records/a/relations')
      .flush(list([relation('1', 'Part of'), relation('2', 'References')], 201));
    await settle();
    const host = fixture.nativeElement as HTMLElement;
    expect(text()).toContain('Related records (201)');
    expect([...host.querySelectorAll('h3')].map((h) => h.textContent?.trim())).toEqual([
      'References',
      'Part of',
    ]);
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/records/r-2');
    expect(host.querySelector('[aria-label="Remove relation to Record 1"]')).not.toBeNull();
    expect(text()).toContain('Invoice · Finance');
    expect(text()).toContain('Showing the 2 newest of 201.');
  });

  it('ignores a late answer for the previous record', async () => {
    const first = backend.expectOne('/api/v1/records/a/relations');
    fixture.componentRef.setInput('recordId', 'b');
    await settle();
    backend.expectOne('/api/v1/records/b/relations').flush(list([relation('2', 'Part of')]));
    first.flush(list([relation('1', 'Has part')]));
    await settle();
    expect(text()).toContain('Record 2');
    expect(text()).not.toContain('Record 1');
  });

  it('offers a retry after a failed load', async () => {
    backend
      .expectOne('/api/v1/records/a/relations')
      .flush({ statusCode: 500, message: 'Boom' }, { status: 500, statusText: 'Error' });
    await settle();
    expect(text()).toContain('Could not load related records: Boom');
    const retry = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Retry'),
    );
    retry?.click();
    await settle();
    backend.expectOne('/api/v1/records/a/relations').flush(list([]));
    await settle();
    expect(text()).toContain('No related records yet.');
  });
});

describe('describeOther', () => {
  it('joins the content type and the folder path, skipping what is missing', () => {
    const r = relation('1', 'Part of');
    r.other.folderPath = [
      { id: 'f0', name: 'Finance' },
      { id: 'f1', name: 'Invoices' },
    ];
    expect(describeOther(r)).toBe('Invoice · Finance / Invoices');
    r.other.contentTypeName = null;
    expect(describeOther(r)).toBe('Finance / Invoices');
  });
});
