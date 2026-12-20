import {test} from 'node:test';
import assert from 'node:assert/strict';
import {overviewLayout, previewBufferGeometry} from '../lib/overviewLayout.js';

const wide = {x: 30, y: 70, width: 1540, height: 610};
const landscape = {width: 1280, height: 800};

function verify(windows, area) {
    const layout = overviewLayout(windows, area);
    assert.equal(layout.items.length, windows.length);
    for (const [index, item] of layout.items.entries()) {
        assert.ok(item.width > 0 && item.height > 0);
        assert.ok(item.x >= area.x - 0.001 && item.y >= area.y - 0.001);
        assert.ok(item.x + item.width <= area.x + area.width + 0.001);
        assert.ok(item.y + item.height + item.captionHeight <= area.y + area.height + 0.001);
        assert.ok(Math.abs(item.width / item.height - windows[index].width / windows[index].height) < 0.001);
        for (const other of layout.items.slice(0, index)) {
            assert.ok(item.x >= other.x + other.width - 0.001 || other.x >= item.x + item.width - 0.001 ||
                item.y >= other.y + other.height + other.captionHeight - 0.001 ||
                other.y >= item.y + item.height + item.captionHeight - 0.001);
        }
    }
    return layout;
}

test('two landscape windows fill the available width side by side', () => {
    const layout = verify([landscape, landscape], wide);
    assert.equal(layout.columns, 2);
    assert.equal(layout.items[0].y, layout.items[1].y);
    assert.ok(layout.items[0].width > 650);
});

test('three and four landscape windows use an adaptive row or two-by-two grid', () => {
    const three = verify([landscape, landscape, landscape], wide);
    assert.equal(three.columns, 3);
    const four = verify([landscape, landscape, landscape, landscape], wide);
    assert.equal(four.columns, 2);
});

test('mixed windows occupy a nonoverlapping grid including their title captions', () => {
    const windows = [landscape, {width: 480, height: 900}, {width: 1600, height: 900}, {width: 500, height: 500}, landscape];
    verify(windows, wide);
    verify(windows, {x: 20, y: 70, width: 760, height: 1320});
});

test('overview fits a crowded set of windows and handles an empty list', () => {
    verify(Array.from({length: 50}, () => landscape), wide);
    assert.deepEqual(overviewLayout([], wide), {columns: 0, items: []});
});

test('preview crops asymmetric client-side shadows to the visible window frame', () => {
    const frame = {x: 100, y: 200, width: 1200, height: 800};
    const buffer = {x: 76, y: 184, width: 1240, height: 840};
    assert.deepEqual(previewBufferGeometry(frame, buffer, 600, 400),
        {x: -12, y: -8, width: 620, height: 420});
});

test('windows without buffer margins fill the same preview outline', () => {
    const frame = {x: -900, y: 64, width: 1200, height: 800};
    assert.deepEqual(previewBufferGeometry(frame, frame, 600, 400),
        {x: 0, y: 0, width: 600, height: 400});
});

import {readFileSync} from 'node:fs';

test('overview stylesheet uses hover close button without blue contour outline', () => {
    const css = readFileSync(new URL('../stylesheet.css', import.meta.url), 'utf8');
    assert.ok(!css.includes('.floating-dock-overview-outline'), 'blue contour outline rule should be removed');
    assert.ok(!css.includes('#87ceff'), 'cyan/blue overview highlight color should be removed');
    assert.ok(css.includes('.floating-dock-overview-frame'), 'preview frame class should exist');
    assert.ok(css.includes('.floating-dock-overview-close'), 'close button class should exist');
    assert.ok(css.includes('.floating-dock-overview-close-icon'), 'close button icon class should exist');
});

test('window overview source implements hover zoom, close button and unmanaged cleanup', () => {
    const src = readFileSync(new URL('../lib/windowOverview.js', import.meta.url), 'utf8');
    assert.ok(!src.includes('floating-dock-overview-outline'), 'outline actor should not be created');
    assert.ok(src.includes('set_pivot_point(0.5, 0.5)'), 'card container should pivot around center for zoom');
    assert.ok(src.includes('HOVER_SCALE'), 'hover zoom scale should be defined');
    assert.ok(src.includes('window-close-symbolic'), 'close button should use standard close icon');
    assert.ok(src.includes('window.delete(global.get_current_time())'), 'close action should delete the MetaWindow');
    assert.ok(src.includes("'unmanaged'"), 'overview should listen for unmanaged windows');
    assert.ok(src.includes('windowConnections.destroy()'), 'window signals should be cleaned up on re-render/close');
});
