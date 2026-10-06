import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { HighlightedText } from './highlighted-text';

describe('HighlightedText', () => {
  let fixture: ComponentFixture<HighlightedText>;
  const host = () => fixture.nativeElement as HTMLElement;
  const marks = () => [...host().querySelectorAll('mark')].map((m) => m.textContent);

  const render = async (text: string, query?: string) => {
    TestBed.configureTestingModule({ imports: [HighlightedText] });
    fixture = TestBed.createComponent(HighlightedText);
    fixture.componentRef.setInput('text', text);
    if (query !== undefined) fixture.componentRef.setInput('query', query);
    fixture.detectChanges();
    await fixture.whenStable();
  };

  it('marks the original letters, harakat included, for a query without them', async () => {
    await render('فاتورة مؤسسة أَحْمَد للتجارة', 'احمد');
    expect(marks()).toEqual(['أَحْمَد']);
    expect(host().textContent).toBe('فاتورة مؤسسة أَحْمَد للتجارة');
  });

  it('marks every match, ignoring case', async () => {
    await render('Invoice ACME for acme', 'Acme');
    expect(marks()).toEqual(['ACME', 'acme']);
    expect(host().textContent).toBe('Invoice ACME for acme');
  });

  it('shows the text without marks for an empty query or no match', async () => {
    await render('Invoice ACME');
    expect(marks()).toEqual([]);
    expect(host().textContent).toBe('Invoice ACME');
    fixture.componentRef.setInput('query', 'zzz');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(marks()).toEqual([]);
    expect(host().textContent).toBe('Invoice ACME');
  });

  it('follows a new query', async () => {
    await render('Invoice ACME', 'invoice');
    expect(marks()).toEqual(['Invoice']);
    fixture.componentRef.setInput('query', 'acme');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(marks()).toEqual(['ACME']);
  });

  it('renders markup in the text as text, not as elements', async () => {
    await render('<b onmouseover="x">ACME</b>', 'acme');
    expect(host().querySelector('b')).toBeNull();
    expect(marks()).toEqual(['ACME']);
    expect(host().textContent).toBe('<b onmouseover="x">ACME</b>');
  });
});
