process.env.E2E_BASE_URL ??= 'http://localhost:4330';
if (/:(3000|4200|4300|4310|4350)(\/|$)/.test(process.env.E2E_BASE_URL)) {
  console.error(`Refusing to run the access flow against ${process.env.E2E_BASE_URL}; use :4330`);
  process.exit(2);
}

const { accessFlow } = await import('./access-flow.mjs');
const { BASE, launch, SHOTS, watch } = await import('./support.mjs');

const failures = [];
const browser = await launch();
const watchPage = (page, label) => watch(page, label, failures);
let exitCode = 0;

console.log(`Access grants UI test against ${BASE}`);
try {
  console.log('Access flow (grant, level change, revoke, shared with me, security events)');
  await accessFlow(browser, failures, watchPage);
  if (failures.length > 0) throw new Error(`Browser reported problems:\n${failures.join('\n')}`);
  console.log('PASS');
} catch (error) {
  exitCode = 1;
  console.error('FAIL', error instanceof Error ? error.message : error);
  const pages = browser.contexts().flatMap((context) => context.pages());
  await Promise.all(
    pages.map((page, i) =>
      page.screenshot({ path: `${SHOTS}access-failure-${i}.png`, fullPage: true }).catch(() => undefined),
    ),
  );
  console.error(`Screenshots in ${SHOTS}`);
} finally {
  await browser.close();
}
process.exit(exitCode);
