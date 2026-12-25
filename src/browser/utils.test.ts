import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { buildEvaluateExpression, serializeFunctionForEval, wrapForEval } from './utils.js';

describe('browser eval utils', () => {
  it('keeps existing string eval wrapping behavior', () => {
    expect(wrapForEval('21 + 21')).toBe('21 + 21');
    expect(wrapForEval('() => 42')).toBe('(() => 42)()');
  });

  it('serializes function eval arguments as JSON', () => {
    const code = buildEvaluateExpression((selector: string) => {
      return document.querySelector(selector)?.textContent ?? null;
    }, ['.title']);

    expect(code).toContain('document.querySelector(selector)');
    expect(code).toContain('(...[".title"])');
  });

  it('accepts compact async arrow functions', () => {
    const fn = new Function('return async()=>42')() as () => Promise<number>;
    expect(buildEvaluateExpression(fn)).toBe('(async()=>42)(...[])');
  });

  it('handles nested parens in default parameters and object/class method shorthand', () => {
    const arrowWithNestedDefault = (
      a = Math.max(1, (2 + 3)),
      { label = String('ok').toUpperCase() }: { label?: string } = {},
    ) => `${a}:${label}`;
    const arrowExpr = serializeFunctionForEval(arrowWithNestedDefault as (...args: never[]) => unknown);
    expect(eval(arrowExpr)).toBe('5:OK');

    const obj = {
      compute(x = Number('7'), y = (1 + 2)) {
        return x * y;
      },
      async fetchValue(v = (10 + 11)) {
        return v * 2;
      },
    };
    expect(eval(serializeFunctionForEval(obj.compute as (...args: never[]) => unknown))).toBe(21);
    return expect(eval(serializeFunctionForEval(obj.fetchValue as (...args: never[]) => unknown))).resolves.toBe(42);
  });

  it('preserves undefined arguments instead of coercing them to null so default params work', () => {
    const fn = (name: string, opts: { retries?: number } = { retries: 3 }) => ({
      name,
      retries: opts.retries,
      isNull: opts === null,
    });
    const code = buildEvaluateExpression(fn, ['sync', undefined]);
    expect(code).toContain('["sync",undefined]');
    expect(eval(code)).toEqual({ name: 'sync', retries: 3, isNull: false });

    const nestedFn = (items: Array<string | undefined>, cfg: { tag?: string }) => [
      items[1] === undefined,
      cfg.tag === undefined,
    ];
    expect(eval(buildEvaluateExpression(nestedFn, [['a', undefined], { tag: undefined }]))).toEqual([true, true]);
  });

  it('wraps multi-statement / const / top-level return / await snippets without lexical pollution or touching window.eval', async () => {
    const dom = new JSDOM('<!doctype html><title>OpenCLI</title>', { runScripts: 'outside-only' });
    const origEval = dom.window.eval;
    try {
      // Repeated `const x = ...` calls in the same global context must not throw Identifier already declared
      expect(dom.window.eval(wrapForEval('const x = 10; const y = 32; x + y'))).toBe(42);
      expect(dom.window.eval(wrapForEval('const x = 99; x + 1'))).toBe(100);
      expect((dom.window as any).x).toBeUndefined();

      // Top-level `return`
      expect(dom.window.eval(wrapForEval('const t = document.title; return t.toLowerCase();'))).toBe('opencli');
      expect(dom.window.eval(wrapForEval('return 7 * 6;'))).toBe(42);

      // Top-level `await` + `const` + completion expression or `return`
      await expect(dom.window.eval(wrapForEval('const v = await Promise.resolve(21); v * 2'))).resolves.toBe(42);
      await expect(dom.window.eval(wrapForEval('const v = await Promise.resolve(21); return v + 1;'))).resolves.toBe(22);

      // Trailing line comment on arrow expression must not swallow closing `)`
      expect(dom.window.eval(wrapForEval('() => 42 // trailing comment'))).toBe(42);

      // LESSONS.md 1c161bf2: window.eval must never be wrapped or replaced
      expect(dom.window.eval).toBe(origEval);
    } finally {
      dom.window.close();
    }
  });

  it.each([
    'title;',
    'const u = href.replace(/https?:\\/\\//, ""); u',
    'const t = title.replace(/"/g, ""); t',
    'const n = "a{b".replace(/{/g, ""); n;',
    '{ const t = title.replace(/"/g, ""); t }',
    'const total = 100, used = 30;\ntotal\n  - used',
    'const t = 1; t + 1; // done',
    'const s = `${[1, 2].map((x) => `{${x}`).join()}`; s',
    'const ok = true; if (ok)\n  title',
    'twice(4);\nfunction twice(x) { return x * 2 }',
  ])('returns the same completion value as plain eval: %s', (code) => {
    const sandbox = () => ({ title: 'say "hi"', href: 'https://example.com/a' });
    const plain = vm.runInNewContext(code, sandbox());
    expect(plain).toBeDefined();
    expect(vm.runInNewContext(wrapForEval(code), sandbox())).toBe(plain);
  });

  it('runs a loop without braces to the end instead of returning from its first iteration', () => {
    const sandbox = { clicked: [] as string[] };
    vm.runInNewContext(wrapForEval('for (const x of ["a", "b", "c"])\n  clicked.push(x)'), sandbox);
    expect(sandbox.clicked).toEqual(['a', 'b', 'c']);
  });

  it('still evaluates source that V8 accepts and acorn rejects', () => {
    expect(vm.runInNewContext(wrapForEval('const await = 41; await + 1'))).toBe(42);
  });

  it('rejects string eval with stray args', () => {
    expect(() => buildEvaluateExpression('document.title', ['ignored']))
      .toThrow('use page.evaluate(fn, ...args)');
  });

  it('rejects non-JSON-serializable function args', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(() => buildEvaluateExpression((value: unknown) => value, [circular]))
      .toThrow('JSON-serializable');
  });
});
