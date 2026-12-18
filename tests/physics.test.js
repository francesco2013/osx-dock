import {test} from 'node:test';
import assert from 'node:assert/strict';
import {magnify, dockGeometry, spring, bounce, genieVertex, intersects} from '../lib/physics.js';

const near = (a, b, epsilon = 1e-8) => assert.ok(Math.abs(a - b) < epsilon, `${a} != ${b}`);

test('cosine bell is symmetric, continuous and compact', () => {
    near(magnify(0, 150, 1.65), 1.65);
    near(magnify(75, 150, 1.65), 1.325);
    near(magnify(-75, 150, 1.65), 1.325);
    near(magnify(150, 150, 1.65), 1);
    near(magnify(151, 150, 1.65), 1);
    assert.ok(magnify(149.999, 150, 1.65) - 1 < 1e-8);
});

test('base dock is centered and expanded geometry keeps pointer anchor', () => {
    const items = [{}, {}, {separator: true}, {}, {}];
    const base = dockGeometry(items, 56, 8, 12, 1000, 500, 1.65, 150, 0);
    near(base.left + base.width / 2, 500);
    const pointer = base.centers[0];
    const expanded = dockGeometry(items, 56, 8, 12, 1000, pointer, 1.65, 150, 1);
    near(expanded.centers[0], pointer);
    assert.ok(expanded.width > base.width);
    assert.equal(expanded.scales[2], 1);
    for (let i = 1; i < items.length; i++)
        assert.ok(expanded.centers[i] > expanded.centers[i - 1]);
});

test('magnification fits a crowded monitor without clipping', () => {
    const items = Array.from({length: 16}, () => ({}));
    const result = dockGeometry(items, 40, 6, 12, 800, 400, 2.5, 200, 1);
    assert.ok(result.width <= 800 + 1e-8);
    assert.ok(result.left >= 0);
    assert.ok(result.left + result.width <= 800 + 1e-8);
    assert.ok(result.scales.every(scale => scale >= 1 && scale <= 2.5));
});

test('critical spring has the same result at 60 and 120 fps', () => {
    const integrate = fps => {
        const s = {value: 0, velocity: 0};
        for (let i = 0; i < fps; i++)
            spring(s, 1, 1 / fps, 20);
        return s;
    };
    const a = integrate(60);
    const b = integrate(120);
    near(a.value, b.value);
    near(a.velocity, b.velocity);
    near(a.value, 1, 1e-6);
});

test('bounce rests at cycle boundaries, damps, and settles to zero', () => {
    near(bounce(0, 20), 0);
    near(bounce(0.72, 20), 0);
    assert.ok(bounce(0.36, 20) > bounce(1.08, 20));
    near(bounce(0.36, 20, 0), 0);
});

test('genie vertices start unchanged and end inside exact icon rectangle', () => {
    const target = {x: 220, y: 680, width: 48, height: 60};
    for (const [x, y] of [[0, 0], [800, 0], [0, 600], [800, 600], [400, 300]]) {
        assert.deepEqual(genieVertex(x, y, 800, 600, target, 0), {x, y});
        const p = genieVertex(x, y, 800, 600, target, 1);
        near(p.x, target.x + x / 800 * target.width);
        near(p.y, target.y + y / 600 * target.height);
    }
    const middle = genieVertex(0, 300, 800, 600, target, 0.5);
    assert.ok(Number.isFinite(middle.x) && Number.isFinite(middle.y));
});

test('dodge overlap uses geometric intersection across monitor offsets', () => {
    const dock = {x: -400, y: 900, width: 300, height: 80};
    assert.ok(intersects(dock, {x: -500, y: 200, width: 450, height: 750}));
    assert.ok(!intersects(dock, {x: 0, y: 0, width: 500, height: 980}));
});
