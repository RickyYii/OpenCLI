import { describe, expect, it } from 'vitest';
import { buildAxSnapshot, buildAxSnapshotFromTrees, findAxRefReplacement } from './ax-snapshot.js';

describe('AX snapshot prototype', () => {
  it('builds compact refs from Accessibility.getFullAXTree output', () => {
    const result = buildAxSnapshot({
      nodes: [
        { nodeId: '1', role: { value: 'RootWebArea' }, name: { value: 'Example' }, childIds: ['2', '3'] },
        { nodeId: '2', role: { value: 'heading' }, name: { value: 'Expenses' }, backendDOMNodeId: 20 },
        {
          nodeId: '3',
          role: { value: 'combobox' },
          name: { value: 'Category' },
          backendDOMNodeId: 30,
          properties: [{ name: 'expanded', value: { value: false } }],
        },
      ],
    });

    expect(result.text).toContain('source: ax');
    expect(result.text).toContain('[1]heading "Expenses"');
    expect(result.text).toContain('[2]combobox "Category" expanded=false');
    expect(result.refs.get('2')).toEqual({
      ref: '2',
      backendNodeId: 30,
      role: 'combobox',
      name: 'Category',
    });
  });

  it('keeps the visible nodes below the wrappers Chrome marks as ignored', () => {
    // Trimmed from a real tree: <html>, <body> and layout <div>s are all ignored.
    const wrapper = (nodeId: string, childIds: string[]) => ({ nodeId, ignored: true, role: { value: 'none' }, childIds, backendDOMNodeId: Number(nodeId) });
    const tree = {
      nodes: [
        { nodeId: '1', ignored: false, role: { value: 'RootWebArea' }, name: { value: 'Shop' }, childIds: ['2'], backendDOMNodeId: 1 },
        wrapper('2', ['3']),
        wrapper('3', ['4', '6', '8']),
        { nodeId: '4', ignored: false, role: { value: 'heading' }, name: { value: 'Fake shop' }, childIds: [], backendDOMNodeId: 4 },
        wrapper('6', ['7']),
        { nodeId: '7', ignored: false, role: { value: 'button' }, name: { value: 'Checkout' }, childIds: [], backendDOMNodeId: 7 },
        // aria-hidden: Chrome ignores the whole subtree, so nothing may surface.
        wrapper('8', ['9']),
        wrapper('9', []),
      ],
    };

    expect(buildAxSnapshot(tree).text.split('\n')).toEqual([
      'source: ax', '---', 'RootWebArea "Shop"', '  [1]heading "Fake shop"', '  [2]button "Checkout"', '---', 'interactive: 2',
    ]);
    expect(buildAxSnapshot(tree, { target: 'role=button' }).text).toContain('[1]button "Checkout"');
  });

  it('tracks nth only for duplicate role/name pairs', () => {
    const result = buildAxSnapshot({
      nodes: [
        { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2', '3'] },
        { nodeId: '2', role: { value: 'button' }, name: { value: 'Save' }, backendDOMNodeId: 10 },
        { nodeId: '3', role: { value: 'button' }, name: { value: 'Save' }, backendDOMNodeId: 11 },
      ],
    });

    expect(result.refs.get('1')).toMatchObject({ role: 'button', name: 'Save', nth: 0 });
    expect(result.refs.get('2')).toMatchObject({ role: 'button', name: 'Save', nth: 1 });
  });

  it('finds stale ref replacements by role/name/nth', () => {
    const replacement = findAxRefReplacement({
      nodes: [
        { nodeId: '1', role: { value: 'button' }, name: { value: 'Save' }, backendDOMNodeId: 10 },
        { nodeId: '2', role: { value: 'button' }, name: { value: 'Save' }, backendDOMNodeId: 42 },
      ],
    }, {
      ref: '2',
      role: 'button',
      name: 'Save',
      backendNodeId: 11,
      nth: 1,
    });

    expect(replacement).toMatchObject({ ref: '2', backendNodeId: 42, role: 'button', name: 'Save', nth: 1 });
  });

  it('finds the replacement of a duplicate in the order the snapshot numbered it', () => {
    // Chrome lists nodes by depth: the shallow second button comes first.
    const button = (nodeId: string, backendDOMNodeId: number) => ({ nodeId, role: { value: 'button' }, name: { value: 'Buy' }, backendDOMNodeId });
    const tree = (first: number, second: number) => ({
      nodes: [
        { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2', '3'] },
        { nodeId: '2', role: { value: 'region' }, name: { value: 'First' }, childIds: ['4'] },
        button('3', second),
        button('4', first),
      ],
    });
    const [firstBuy] = [...buildAxSnapshot(tree(10, 20)).refs.values()].filter((ref) => ref.role === 'button');
    expect(firstBuy.backendNodeId).toBe(10);
    expect(findAxRefReplacement(tree(11, 21), firstBuy)?.backendNodeId).toBe(11);
  });

  it('combines frame AX trees while keeping ref metadata frame-scoped', () => {
    const result = buildAxSnapshotFromTrees([
      {
        tree: {
          nodes: [
            { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2'] },
            { nodeId: '2', role: { value: 'button' }, name: { value: 'Save' }, backendDOMNodeId: 10 },
          ],
        },
      },
      {
        frame: { frameId: 'frame-1', url: 'https://app.example/embed' },
        tree: {
          nodes: [
            { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2'] },
            { nodeId: '2', role: { value: 'button' }, name: { value: 'Save' }, backendDOMNodeId: 20 },
          ],
        },
      },
    ]);

    expect(result.text).toContain('[1]button "Save"');
    expect(result.text).toContain('frame "https://app.example/embed":');
    expect(result.text).toContain('  [2]button "Save"');
    expect(result.refs.get('1')).toEqual({
      ref: '1',
      backendNodeId: 10,
      role: 'button',
      name: 'Save',
    });
    expect(result.refs.get('2')).toEqual({
      ref: '2',
      backendNodeId: 20,
      role: 'button',
      name: 'Save',
      frame: { frameId: 'frame-1', url: 'https://app.example/embed' },
    });
  });

  it('splices child frames inline underneath parent Iframe AX nodes in document order', () => {
    const result = buildAxSnapshotFromTrees([
      {
        tree: {
          nodes: [
            { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2', '3', '4'] },
            { nodeId: '2', role: { value: 'button' }, name: { value: 'Before Frame' }, backendDOMNodeId: 10 },
            { nodeId: '3', role: { value: 'Iframe' }, name: { value: 'Payment Widget' }, backendDOMNodeId: 11 },
            { nodeId: '4', role: { value: 'button' }, name: { value: 'After Frame' }, backendDOMNodeId: 12 },
          ],
        },
      },
      {
        frame: { frameId: 'pay-frame', url: 'https://pay.example/checkout' },
        tree: {
          nodes: [
            { nodeId: 'f1', role: { value: 'RootWebArea' }, childIds: ['f2'] },
            { nodeId: 'f2', role: { value: 'button' }, name: { value: 'Pay $10' }, backendDOMNodeId: 99 },
          ],
        },
      },
    ]);

    // Refs are numbered in inline visual/tree order: 1 (Before) -> 2 (Pay $10 inside Iframe) -> 3 (After)
    const idxBefore = result.text.indexOf('[1]button "Before Frame"');
    const idxIframe = result.text.indexOf('Iframe "Payment Widget" src="https://pay.example/checkout"');
    const idxInside = result.text.indexOf('    [2]button "Pay $10"');
    const idxAfter = result.text.indexOf('[3]button "After Frame"');

    expect(idxBefore).toBeGreaterThan(-1);
    expect(idxIframe).toBeGreaterThan(idxBefore);
    expect(idxInside).toBeGreaterThan(idxIframe);
    expect(idxAfter).toBeGreaterThan(idxInside);
    expect(result.text).not.toContain('frame "https://pay.example/checkout":');
    expect(result.refs.get('2')).toEqual({
      ref: '2',
      backendNodeId: 99,
      role: 'button',
      name: 'Pay $10',
      frame: { frameId: 'pay-frame', url: 'https://pay.example/checkout' },
    });
  });

  it('supports target subtree scoping and maxChars truncation metadata', () => {
    const tree = {
      nodes: [
        { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2', '4'] },
        { nodeId: '2', role: { value: 'navigation' }, name: { value: 'Sidebar' }, backendDOMNodeId: 20, childIds: ['3'] },
        { nodeId: '3', role: { value: 'link' }, name: { value: 'Home' }, backendDOMNodeId: 21 },
        { nodeId: '4', role: { value: 'dialog' }, name: { value: 'Confirm Delete' }, backendDOMNodeId: 40, childIds: ['5', '6'] },
        { nodeId: '5', role: { value: 'button' }, name: { value: 'Cancel' }, backendDOMNodeId: 41 },
        { nodeId: '6', role: { value: 'button' }, name: { value: 'Confirm' }, backendDOMNodeId: 42 },
      ],
    };

    const scoped = buildAxSnapshot(tree, { target: 'role=dialog[name="Confirm Delete"]' });
    expect(scoped.text).toContain('target: role=dialog[name="Confirm Delete"]');
    expect(scoped.text).toContain('dialog "Confirm Delete"');
    expect(scoped.text).toContain('[1]button "Cancel"');
    expect(scoped.text).toContain('[2]button "Confirm"');
    expect(scoped.text).not.toContain('Sidebar');
    expect(scoped.text).not.toContain('Home');

    // Scoping by ref token uses the numbers the snapshot prints
    expect(buildAxSnapshot(tree).text).toContain('[2]navigation "Sidebar"');
    const scopedByRef = buildAxSnapshot(tree, { target: 'e2' });
    expect(scopedByRef.text).toContain('navigation "Sidebar"');
    expect(scopedByRef.text).toContain('link "Home"');
    expect(scopedByRef.text).not.toContain('Confirm Delete');

    // Missing target throws structured TargetError
    expect(() => buildAxSnapshot(tree, { target: 'role=dialog[name="Missing"]' })).toThrow(/matched 0 accessibility nodes/);

    // maxChars budgeting
    const full = buildAxSnapshot(tree);
    const capped = buildAxSnapshot(tree, { maxChars: 90 });
    expect(capped.truncated).toBe(true);
    expect(capped.totalChars).toBe(full.text.length);
    expect(capped.text.length).toBeLessThanOrEqual(90);

    const uncapped = buildAxSnapshot(tree, { maxChars: 5000 });
    expect(uncapped.truncated).toBe(false);
    expect(uncapped.totalChars).toBe(full.text.length);
  });
});
