import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
    magnify, dockGeometry, spring, bounce, intersects, WINDOW_ANIMATIONS,
    MESH_ROWS, MESH_STRIDE, prepareMeshFrame, deformMeshVertex, smootherstep,
    criticalStep, windowPhase, windowOpacity, windowTransform, meshTextureTarget, meshBounds,
} from '../lib/physics.js';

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

const meshModes = Object.keys(WINDOW_ANIMATIONS).filter(mode => WINDOW_ANIMATIONS[mode].mesh);
const meshBuffer = () => new Float64Array((MESH_ROWS + 1) * MESH_STRIDE);
const source = {width: 800, height: 600};
const destination = {x: 220, y: 680, width: 48, height: 60};

const windowPositions = [
    {name: 'top-left', x: 12, y: 36, width: 480, height: 320},
    {name: 'center', x: 380, y: 210, width: 520, height: 340},
    {name: 'top-right', x: 770, y: 36, width: 500, height: 320},
    {name: 'maximized', x: 0, y: 32, width: 1280, height: 768},
    {name: 'bottom-edge', x: 410, y: 480, width: 460, height: 320},
    {name: 'secondary monitor', x: -1000, y: -180, width: 760, height: 480},
];

for (const [mode, config] of Object.entries(WINDOW_ANIMATIONS)) {
    test(`${mode} converges on the actual dock rectangle from every window position`, () => {
        const mesh = meshBuffer();
        const out = {};
        const bounds = {};
        for (const {x, y, width, height} of windowPositions) {
            const dock = {x: 590, y: 721, width: 56, height: 70};
            const target = {x: dock.x - x, y: dock.y - y, width: dock.width, height: dock.height};
            for (const phase of [0, 1]) {
                if (config.mesh) {
                    prepareMeshFrame(mode, phase, width, height, target, mesh);
                    meshBounds(mesh, MESH_ROWS, bounds);
                } else {
                    windowTransform(mode, phase, width, height, target, out);
                    bounds.x1 = out.x;
                    bounds.y1 = out.y;
                    bounds.x2 = out.x + width * out.scaleX;
                    bounds.y2 = out.y + height * out.scaleY;
                }
                const expected = phase ? dock : {x, y, width, height};
                near(x + bounds.x1, expected.x);
                near(y + bounds.y1, expected.y);
                near(bounds.x2 - bounds.x1, expected.width);
                near(bounds.y2 - bounds.y1, expected.height);
            }
        }
    });
}

test('offscreen texture padding maps the original actor content exactly onto the target', () => {
    const textureTarget = {};
    const mesh = meshBuffer();
    const bounds = {};
    for (const {width, height} of windowPositions) {
        for (const resourceScale of [1, 1.25, 1.5, 1.75, 2, 3]) {
            for (const padding of [0, 3, 5]) {
                const paint = {x: -8, y: -4, width: width + 16, height: height + 12};
                const w = Math.ceil(paint.width * resourceScale) + padding;
                const h = Math.ceil(paint.height * resourceScale) + padding;
                meshTextureTarget(w, h, width, height, paint, destination, resourceScale, textureTarget);
                for (const mode of meshModes) {
                    prepareMeshFrame(mode, 1, w, h, textureTarget, mesh);
                    meshBounds(mesh, MESH_ROWS, bounds);
                    const scaleX = (bounds.x2 - bounds.x1) / w;
                    const scaleY = (bounds.y2 - bounds.y1) / h;
                    near(textureTarget.originX + bounds.x1 / resourceScale - textureTarget.originX * scaleX, destination.x);
                    near(textureTarget.originY + bounds.y1 / resourceScale - textureTarget.originY * scaleY, destination.y);
                    near(width * scaleX, destination.width);
                    near(height * scaleY, destination.height);
                }
            }
        }
    }
    // Zero or invalid resourceScale falls back cleanly to 1x logical units.
    const paint = {x: -8, y: -4, width: 816, height: 612};
    meshTextureTarget(816, 612, 800, 600, paint, destination, 0, textureTarget);
    prepareMeshFrame('genie', 1, 816, 612, textureTarget, mesh);
    meshBounds(mesh, MESH_ROWS, bounds);
    near(textureTarget.originX + bounds.x1 - textureTarget.originX * ((bounds.x2 - bounds.x1) / 816), destination.x);
    near(textureTarget.originY + bounds.y1 - textureTarget.originY * ((bounds.y2 - bounds.y1) / 612), destination.y);
});

for (const mode of meshModes) {
    test(`${mode} starts and ends at the exact source and target rectangle`, () => {
        const mesh = meshBuffer();
        const {width, height} = source;
        for (const phase of [0, 1]) {
            prepareMeshFrame(mode, phase, width, height, destination, mesh);
            for (let row = 0; row <= MESH_ROWS; row++) {
                for (const u of [0, 0.25, 0.5, 0.75, 1]) {
                    const v = row / MESH_ROWS;
                    const vertex = {x: width * u, y: height * v};
                    assert.equal(deformMeshVertex(mesh, MESH_ROWS, width, height, vertex), undefined);
                    near(vertex.x, phase ? destination.x + u * destination.width : width * u);
                    near(vertex.y, phase ? destination.y + v * destination.height : height * v);
                }
            }
        }
    });

    test(`${mode} preserves row and vertex order for varied monitors and window sizes`, () => {
        const mesh = meshBuffer();
        const scenes = [
            {width: 800, height: 600, target: destination},
            {width: 2400, height: 700, target: {x: -1200, y: 760, width: 56, height: 42}},
            {width: 350, height: 1400, target: {x: 1200, y: -900, width: 72, height: 72}},
            {width: 48, height: 32, target: {x: 40, y: 22, width: 72, height: 72}},
        ];
        for (const {width, height, target} of scenes) {
            for (let frame = 0; frame <= 120; frame++) {
                const phase = frame / 120;
                prepareMeshFrame(mode, phase, width, height, target, mesh);
                let lastY = -Infinity;
                for (let row = 0; row <= MESH_ROWS; row++) {
                    let lastX = -Infinity;
                    for (let column = 0; column <= 12; column++) {
                        const vertex = {x: width * column / 12, y: height * row / MESH_ROWS};
                        deformMeshVertex(mesh, MESH_ROWS, width, height, vertex);
                        assert.ok(Number.isFinite(vertex.x) && Number.isFinite(vertex.y));
                        assert.ok(vertex.x > lastX, `${mode} crossed columns at ${phase}`);
                        assert.ok(vertex.y > lastY, `${mode} crossed rows at ${phase}`);
                        lastX = vertex.x;
                        if (column === 12)
                            lastY = vertex.y;
                    }
                }
            }
        }
    });

    test(`${mode} mesh is proportional at higher display scale`, () => {
        const logical = meshBuffer();
        const doubled = meshBuffer();
        const target = {x: destination.x * 2, y: destination.y * 2,
            width: destination.width * 2, height: destination.height * 2};
        prepareMeshFrame(mode, 0.47, source.width, source.height, destination, logical);
        prepareMeshFrame(mode, 0.47, source.width * 2, source.height * 2, target, doubled);
        for (let i = 0; i < logical.length; i++)
            near(doubled[i], logical[i] * (i % MESH_STRIDE === 3 ? 1 : 2));
    });
}

test('Genie pinches the dock-facing edge before gliding and narrows along an S-curve', () => {
    const mesh = meshBuffer();
    prepareMeshFrame('genie', 0.35, source.width, source.height, destination, mesh);
    const first = mesh[1];
    const last = mesh[MESH_ROWS * MESH_STRIDE + 1];
    assert.ok(first > last && last < source.width);
    assert.ok(mesh[2] < destination.y * 0.3, 'glide lags the initial pinch');
    const endSlope = Math.abs(mesh[1] - mesh[MESH_STRIDE + 1]);
    const middleSlope = Math.abs(mesh[20 * MESH_STRIDE + 1] - mesh[21 * MESH_STRIDE + 1]);
    assert.ok(middleSlope > endSlope * 5, 'the funnel is tangent at the edge and curves through its middle');
    prepareMeshFrame('genie', 0.35, source.width, source.height, {...destination, y: -400}, mesh);
    assert.ok(mesh[1] < mesh[MESH_ROWS * MESH_STRIDE + 1], 'upper edge leads an upward target');
});

test('the four mesh modes produce distinct intermediate deformations', () => {
    const frames = meshModes.map(mode => {
        const mesh = meshBuffer();
        prepareMeshFrame(mode, 0.5, source.width, source.height, destination, mesh);
        return mesh;
    });
    for (let a = 0; a < frames.length; a++) {
        for (let b = a + 1; b < frames.length; b++)
            assert.notDeepEqual(frames[a], frames[b]);
    }
});

test('Scale ends at exact icon bounds, tracks its center, and restores symmetrically', () => {
    const out = {};
    const {width, height} = source;
    for (let i = 0; i <= 120; i++) {
        const p = i / 120;
        windowTransform('scale', p, width, height, destination, out);
        const cx = out.x + width * out.scaleX / 2;
        const cy = out.y + height * out.scaleY / 2;
        const t = smootherstep(p);
        near(cx, width / 2 + (destination.x + destination.width / 2 - width / 2) * t);
        near(cy, height / 2 + (destination.y + destination.height / 2 - height / 2) * t);
        near(windowPhase('scale', 0, 1, p), windowPhase('scale', 1, 0, 1 - p));
        assert.ok(out.scaleX > 0 && out.scaleY > 0);
    }
    near(out.x, destination.x);
    near(out.y, destination.y);
    near(out.scaleX * width, destination.width);
    near(out.scaleY * height, destination.height);
    assert.equal(out.opacity, 0);
    windowTransform('scale', 0, width, height, destination, out);
    assert.deepEqual(out, {x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 255});
});

test('opacity stays solid until the final taper and is monotonic', () => {
    let previous = 255;
    for (let i = 0; i <= 100; i++) {
        const p = i / 100;
        const opacity = windowOpacity(p);
        if (p <= 0.96)
            assert.equal(opacity, 255);
        assert.ok(opacity <= previous && opacity >= 0);
        previous = opacity;
    }
    assert.equal(previous, 0);
    assert.equal(windowOpacity(-0.02), 255);
});

test('critical spring has exact endpoints, no undershoot, and a smooth terminal slope', () => {
    let previous = 0;
    for (let frame = 0; frame <= 240; frame++) {
        const value = criticalStep(frame / 240);
        assert.ok(value >= previous - 1e-10 && value <= 1 + 1e-10);
        previous = value;
    }
    near(criticalStep(0), 0);
    near(criticalStep(1), 1);
    assert.ok(1 - criticalStep(0.999) < 1e-7);
    assert.ok(criticalStep(0.001) < 4e-5);
});

test('Spring Zoom has a small centered restore overshoot and settles exactly', () => {
    const out = {};
    const {width, height} = source;
    let maxScale = 1;
    for (let frame = 0; frame <= 120; frame++) {
        const p = windowPhase('spring-zoom', 1, 0, frame / 120);
        windowTransform('spring-zoom', p, width, height, destination, out);
        maxScale = Math.max(maxScale, out.scaleX);
        if (p < 0) {
            near(out.x + out.scaleX * width / 2, width / 2);
            near(out.y + out.scaleY * height / 2, height / 2);
        }
    }
    assert.ok(maxScale > 1.005 && maxScale < 1.025);
    assert.deepEqual(out, {x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 255});
    windowTransform('spring-zoom', windowPhase('spring-zoom', 0, 1, 1), width, height, destination, out);
    near(out.x, destination.x);
    near(out.y, destination.y);
    near(out.scaleX * width, destination.width);
    near(out.scaleY * height, destination.height);
});

test('every custom path can resume from an interrupted phase without a jump', () => {
    for (const [mode, config] of Object.entries(WINDOW_ANIMATIONS)) {
        if (!config.duration)
            continue;
        const stopped = windowPhase(mode, 0, 1, 0.42);
        near(windowPhase(mode, stopped, 0, 0), stopped);
        near(windowPhase(mode, stopped, 0, 1), 0);
        const overshoot = -0.01;
        if (mode === 'spring-zoom') {
            near(windowPhase(mode, overshoot, 1, 0), overshoot);
            near(windowPhase(mode, overshoot, 1, 1), 1);
        }
    }
});

test('dodge overlap uses geometric intersection across monitor offsets', () => {
    const dock = {x: -400, y: 900, width: 300, height: 80};
    assert.ok(intersects(dock, {x: -500, y: 200, width: 450, height: 750}));
    assert.ok(!intersects(dock, {x: 0, y: 0, width: 500, height: 980}));
});
