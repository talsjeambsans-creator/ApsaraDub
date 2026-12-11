import test from 'node:test';
import assert from 'node:assert/strict';
import { getLayoutContainerClasses, resolveNextLayoutMode } from './layoutHelper';

test('getLayoutContainerClasses returns full-width classes by default', () => {
  const classes = getLayoutContainerClasses();
  assert.equal(classes.headerInner.includes('w-full'), true);
  assert.equal(classes.mainContainer.includes('w-full'), true);
  assert.equal(classes.mainContainer.includes('max-w-5xl'), false);
  assert.equal(classes.footerInner.includes('w-full'), true);
  assert.equal(classes.historyGrid.includes('xl:grid-cols-4'), true);
  assert.equal(classes.douyinGrid.includes('xl:grid-cols-3'), true);
  assert.equal(classes.videoPreviewCol.includes('lg:col-span-4'), true);
  assert.equal(classes.videoActionsCol.includes('lg:col-span-8'), true);
});

test('getLayoutContainerClasses supports centered mode when requested', () => {
  const classes = getLayoutContainerClasses('centered');
  assert.equal(classes.headerInner.includes('max-w-6xl'), true);
  assert.equal(classes.mainContainer.includes('max-w-5xl'), true);
  assert.equal(classes.footerInner.includes('max-w-6xl'), true);
});

test('resolveNextLayoutMode toggles between fullscreen and centered', () => {
  assert.equal(resolveNextLayoutMode('fullscreen'), 'centered');
  assert.equal(resolveNextLayoutMode('centered'), 'fullscreen');
});
