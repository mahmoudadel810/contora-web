import { TestBed } from '@angular/core/testing';
import { BrandMark } from './brand-mark';

describe('BrandMark', () => {
  const render = (inputs: Record<string, unknown>) => {
    const fixture = TestBed.createComponent(BrandMark);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('svg') as SVGSVGElement;
  };

  it('is hidden from assistive technology when it only decorates the name next to it', () => {
    const svg = render({});
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('role')).toBeNull();
    expect(svg.querySelectorAll('path').length).toBe(3);
  });

  it('is an image named after the product when it stands alone', () => {
    const svg = render({ decorative: false });
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-hidden')).toBeNull();
    expect(svg.getAttribute('aria-label')).toBe('Contora');
    expect(svg.querySelector('title')?.textContent).toBe('Contora');
  });

  it('is drawn at the requested size', () => {
    const svg = render({ size: 48 });
    expect(svg.getAttribute('width')).toBe('48');
    expect(svg.getAttribute('height')).toBe('48');
  });
});
