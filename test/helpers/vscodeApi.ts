import Module from 'node:module';

/**
 * Tests that compile one entry module with their own `require` still load its dependencies (such as
 * src/i18n) through Node. Serve those a stable proxy to the current test's `vscode` stub, so a module
 * cached by an earlier test reads the stub of the test that is running now.
 */
let current: Record<PropertyKey, unknown> = {};
const proxy = new Proxy({}, {
  get: (_t, key) => key === '__esModule' ? true : current[key],
  has: (_t, key) => key in current,
});
let installed = false;
export function provideVscode(api: object) {
  current = api as Record<PropertyKey, unknown>;
  if (installed) return; installed = true;
  const original = Module.prototype.require;
  Module.prototype.require = function (this: NodeJS.Module, id: string) {
    return id === 'vscode' ? proxy : original.call(this, id);
  } as typeof Module.prototype.require;
}
