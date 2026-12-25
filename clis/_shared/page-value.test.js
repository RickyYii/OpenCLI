import vm from 'node:vm';
import { expect, it, vi } from 'vitest';
import { withPageValue } from './page-value.js';

function newWindow() {
    const window = vm.createContext({});
    window.window = window;
    return window;
}

it('sends a small value inline in a single command', async () => {
    const window = newWindow();
    const page = { evaluate: vi.fn(async (code) => vm.runInContext(code, window)) };
    expect(await withPageValue(page, 'aGk=', (value) => page.evaluate(`${value}.length`))).toBe(4);
    expect(page.evaluate).toHaveBeenCalledOnce();
});

it('stops when the page reloads between pieces instead of using a partial value', async () => {
    const page = { evaluate: async (code) => vm.runInContext(code, newWindow()) };
    const use = vi.fn();
    await expect(withPageValue(page, 'x'.repeat(1200 * 1024), use)).rejects.toMatchObject({ code: 'COMMAND_EXEC' });
    expect(use).not.toHaveBeenCalled();
});
