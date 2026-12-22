import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closureOf, hasReact, jsRefs, staticImports } from './public-bundle.ts';

test("hasReact spots React's production markers", () => {
  assert.equal(hasReact('x=Symbol.for("react.transitional.element")'), true);
  assert.equal(hasReact('https://react.dev/errors/'), true);
  assert.equal(hasReact('__reactFiber$'), true);
  assert.equal(hasReact('reactive'), false);
  assert.equal(hasReact('react-to-scroll'), false);
  assert.equal(hasReact(''), false);
});

test('jsRefs finds script names that exist in /_astro', () => {
  const assets = new Set(['a.B1.js', 'b.C2.js', 'c.D3.js', 'd.E4.js', 'e.F5.js']);
  const html = '<script type="module" src="/_astro/a.B1.js"></script><link rel="modulepreload" href="/_astro/b.C2.js"><script src="/_astro/missing.js">';
  assert.deepEqual(jsRefs(html, assets), ['a.B1.js', 'b.C2.js']);
  const js = 'import{x}from"./c.D3.js";import("./d.E4.js");__vite__mapDeps(["_astro/e.F5.js"])';
  assert.deepEqual(jsRefs(js, assets), ['c.D3.js', 'd.E4.js', 'e.F5.js']);
});

test('staticImports ignores dynamic imports', () => {
  const assets = new Set(['c.js', 'd.js', 'e.js', 'f.js']);
  const js = 'import{x}from"./c.js";import"./f.js";import("./d.js");export{y}from"./e.js"';
  assert.deepEqual(staticImports(js, assets), ['c.js', 'e.js', 'f.js']);
});

test('closureOf follows static and dynamic imports and stops on cycles', () => {
  const files: Record<string, string> = {
    'a.js': 'import{x}from"./c.js";',
    'c.js': 'const d=()=>import("./d.js");',
    'd.js': 'import"./a.js";',
  };
  const assets = new Set(Object.keys(files));
  const got = closureOf(['a.js'], (n) => files[n], assets);
  assert.deepEqual(got, new Set(['a.js', 'c.js', 'd.js']));
});
