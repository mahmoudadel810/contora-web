import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { RequestTimeoutError } from '../api/api.service';
import { LoadState, Loader } from './load-state';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Loader', () => {
  it('applies the result, and reports loading only while the task runs', async () => {
    const loader = new Loader();
    const task = deferred<number>();
    const applied: number[] = [];
    const run = loader.run(
      () => task.promise,
      (v) => applied.push(v),
    );
    expect(loader.loading()).toBe(true);
    task.resolve(7);
    expect(await run).toBe(true);
    expect(applied).toEqual([7]);
    expect(loader.loading()).toBe(false);
    expect(loader.error()).toBeNull();
  });

  it('keeps the error instead of throwing, and clears it on the next run', async () => {
    const loader = new Loader();
    const boom = new Error('boom');
    expect(
      await loader.run(
        () => Promise.reject(boom),
        () => undefined,
      ),
    ).toBe(false);
    expect(loader.error()).toBe(boom);
    expect(loader.loading()).toBe(false);
    const next = deferred<string>();
    const run = loader.run(
      () => next.promise,
      () => undefined,
    );
    expect(loader.error()).toBeNull();
    next.resolve('ok');
    await run;
  });

  it('ignores the answer and the failure of a load that a newer one replaced', async () => {
    const loader = new Loader();
    const old = deferred<string>();
    const oldFail = deferred<string>();
    const latest = deferred<string>();
    const applied: string[] = [];
    const first = loader.run(
      () => old.promise,
      (v) => applied.push(v),
    );
    const second = loader.run(
      () => oldFail.promise,
      (v) => applied.push(v),
    );
    const third = loader.run(
      () => latest.promise,
      (v) => applied.push(v),
    );
    latest.resolve('latest');
    old.resolve('old');
    oldFail.reject(new Error('late failure'));
    expect(await Promise.all([first, second, third])).toEqual([false, false, true]);
    expect(applied).toEqual(['latest']);
    expect(loader.error()).toBeNull();
    expect(loader.loading()).toBe(false);
  });

  it('stays loading while the latest load runs, even when an older one settles', async () => {
    const loader = new Loader();
    const old = deferred<string>();
    const latest = deferred<string>();
    const first = loader.run(
      () => old.promise,
      () => undefined,
    );
    const second = loader.run(
      () => latest.promise,
      () => undefined,
    );
    old.resolve('old');
    await first;
    expect(loader.loading()).toBe(true);
    latest.resolve('latest');
    await second;
    expect(loader.loading()).toBe(false);
  });
});

describe('LoadState', () => {
  let fixture: ComponentFixture<LoadState>;
  const host = () => fixture.nativeElement as HTMLElement;
  const render = async (inputs: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [LoadState] });
    fixture = TestBed.createComponent(LoadState);
  });

  it('renders nothing when idle and without error', async () => {
    await render({});
    expect(host().querySelector('mat-progress-bar')).toBeNull();
    expect(host().querySelector('[role="alert"]')).toBeNull();
  });

  it('shows a named progress bar while loading', async () => {
    await render({ loading: true, what: 'the trash' });
    const bar = host().querySelector('mat-progress-bar');
    expect(bar).not.toBeNull();
    expect(bar?.getAttribute('aria-label')).toBe('Loading the trash');
    expect(host().querySelector('[role="alert"]')).toBeNull();
  });

  it('shows the readable API message with a Retry button that emits', async () => {
    const retries: unknown[] = [];
    fixture.componentInstance.retry.subscribe(() => retries.push(true));
    const error = new HttpErrorResponse({
      status: 503,
      error: { statusCode: 503, code: 'UNAVAILABLE', message: 'Storage is not reachable' },
    });
    await render({ error, what: 'the trash' });
    const alert = host().querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Could not load the trash: Storage is not reachable');
    const retry = [...host().querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Retry'),
    );
    retry?.click();
    expect(retries).toHaveLength(1);
  });

  it('shows a request timeout like any other failure, with Retry', async () => {
    await render({ error: new RequestTimeoutError(30_000), what: 'this folder' });
    const alert = host().querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(
      'Could not load this folder: The server took too long to respond',
    );
    expect(
      [...host().querySelectorAll('button')].some((b) => b.textContent?.includes('Retry')),
    ).toBe(true);
  });

  it('prefers the progress bar over an old error while a retry runs', async () => {
    await render({ error: new Error('Cannot reach the server'), loading: true });
    expect(host().querySelector('mat-progress-bar')).not.toBeNull();
    expect(host().querySelector('[role="alert"]')).toBeNull();
  });
});
