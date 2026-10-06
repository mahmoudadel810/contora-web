import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { PlanBlock } from '../../../core/api/assistant.types';
import type { PlanProgress } from '../assistant.store';
import { AssistantPlanBlock, type PlanStepView } from './plan-block';

const plan: PlanBlock = {
  kind: 'plan',
  id: 'pb',
  planId: 'p1',
  title: 'File the invoices',
  steps: [],
};

const progress = (over: Partial<PlanProgress> = {}): PlanProgress => ({
  total: 3,
  done: 1,
  failed: 0,
  pending: 2,
  running: false,
  ...over,
});

const step = (n: number, over: Partial<PlanStepView> = {}): PlanStepView => ({
  actionId: `a${n}`,
  step: n,
  title: `Step ${n}`,
  status: 'pending',
  ownClick: null,
  ...over,
});

describe('AssistantPlanBlock', () => {
  let fixture: ComponentFixture<AssistantPlanBlock>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AssistantPlanBlock] });
  });

  function render(steps: PlanStepView[], p = progress()) {
    fixture = TestBed.createComponent(AssistantPlanBlock);
    fixture.componentRef.setInput('block', plan);
    fixture.componentRef.setInput('steps', steps);
    fixture.componentRef.setInput('progress', p);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const confirmAll = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes('Confirm'));

  it('shows the steps, their status and the progress', () => {
    const el = render([step(1, { status: 'done' }), step(2), step(3)]);
    expect(el.textContent).toContain('1 of 3 steps done');
    const items = el.querySelectorAll('li');
    expect(items[0].textContent).toContain('Done');
    expect(items[1].textContent).toContain('Waiting for you');
    expect(el.querySelector('mat-progress-bar')?.getAttribute('aria-label')).toBe(
      'Plan progress: 1 of 3 done',
    );
  });

  it('says which steps need their own click', () => {
    const el = render([
      step(1),
      step(2, { ownClick: 'Destructive: confirm it on its card' }),
      step(3, { ownClick: 'Suggested from document content: confirm it on its card' }),
    ]);
    const items = el.querySelectorAll('li');
    expect(items[0].textContent).not.toContain('its card');
    expect(items[1].textContent).toContain('Destructive: confirm it on its card');
    expect(items[2].textContent).toContain('Suggested from document content');
  });

  it('shows a step whose target is hidden as no longer available, outside "Confirm all"', () => {
    const el = render([
      step(1, { title: 'This item is no longer available', ownClick: 'No longer available' }),
    ]);
    expect(el.querySelector('li')?.textContent).toContain('This item is no longer available');
    expect(el.querySelector('li')?.textContent).toContain('No longer available');
    expect(confirmAll(el)!.disabled).toBe(true);
  });

  it('emits "Confirm all"', () => {
    const el = render([step(1), step(2)]);
    let emitted = 0;
    fixture.componentInstance.confirmAll.subscribe(() => emitted++);
    confirmAll(el)!.click();
    expect(emitted).toBe(1);
  });

  it('disables "Confirm all" when every waiting step needs its own click, and says so', () => {
    const el = render([step(1, { ownClick: 'Review it on its card' })]);
    expect(confirmAll(el)!.disabled).toBe(true);
    expect(el.textContent).toContain('Every waiting step needs its own click');
  });

  it('disables "Confirm all" while the plan runs', () => {
    const el = render([step(1), step(2)], progress({ running: true }));
    const button = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirming'),
    );
    expect(button?.disabled).toBe(true);
  });
});
