import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { matchRoutes } from 'react-router-dom';
import { areas, activePage, destinationAfterLogin } from '../src/components/layout/navigation.ts';

const source = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const app = ts.createSourceFile('App.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const routes = [];
function attribute(node, name) {
  return node.attributes.properties.find(p => ts.isJsxAttribute(p) && p.name.text === name)?.initializer;
}
function collect(node) {
  if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(app) === 'Route') {
    const path = attribute(node, 'path')?.text;
    const component = attribute(node, 'element')?.expression;
    const wrapper = component && ts.isJsxElement(component) ? component.openingElement : component;
    routes.push({ path, protected: wrapper?.tagName?.getText(app) === 'ProtectedRoute',
      role: wrapper?.attributes && attribute(wrapper, 'userType')?.text });
  }
  ts.forEachChild(node, collect);
}
collect(app);
const profiles = { tecnico: 'technician', cliente: 'customer', loja: 'company' };
for (const [area, role] of Object.entries(profiles)) {
  test('menu, aliases and login destinations for ' + area, () => {
    for (const group of areas[area].groups) for (const entry of group.items) {
      for (const path of [entry.to, ...entry.aliases]) {
        const route = matchRoutes(routes, path)?.at(-1)?.route;
        assert.equal(route?.path, path, 'Missing exact route for ' + path);
        assert.equal(activePage(areas[area].groups, path)?.to, entry.to);
        assert.equal(destinationAfterLogin(role, path + '?origem=teste'), path + '?origem=teste');
        if ([...Object.keys(profiles), 'store'].some(prefix => path.startsWith('/' + prefix + '/'))) {
          assert.ok(route.protected, path);
          assert.equal(route.role, role, path);
        } else if (!['/oportunidades','/marketplace'].includes(path)) {
          assert.ok(route.protected, path);
        }
      }
    }
    for (const other of Object.keys(profiles).filter(other => other !== area)) {
      assert.equal(destinationAfterLogin(role, areas[other].profile), areas[area].home);
    }
  });
}
