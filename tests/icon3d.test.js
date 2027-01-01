import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
    ICON3D_FRAMES, cacheFileName, hashString, icon3DPhase, icon3DPose,
    packSpriteSheet, renderIcon3DAnimation, renderIcon3DFrame,
} from '../lib/icon3d.js';

function circleIcon(size = 48) {
    const data = new Uint8ClampedArray(size * size * 4);
    const cx = (size - 1) / 2;
    const cy = (size - 1) / 2;
    const radius = size * 0.36;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4;
            const d = Math.hypot(x - cx, y - cy);
            if (d <= radius) {
                data[i] = 40;
                data[i + 1] = 140;
                data[i + 2] = 230;
                data[i + 3] = 255;
            }
        }
    }
    return {width: size, height: size, data};
}

function opaqueCount(image) {
    let count = 0;
    for (let i = 3; i < image.data.length; i += 4) {
        if (image.data[i] > 20)
            count++;
    }
    return count;
}

function bottomOpaque(image) {
    let maxY = 0;
    for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
            if (image.data[(y * image.width + x) * 4 + 3] > 20)
                maxY = y;
        }
    }
    return maxY;
}

test('3D renderer extrudes a flat icon into a thicker shaded sprite', () => {
    const flat = circleIcon();
    const rendered = renderIcon3DFrame(flat.data, flat.width, flat.height, {size: 64, supersample: 1});
    assert.equal(rendered.width, 64);
    assert.equal(rendered.height, 64);
    assert.ok(opaqueCount(rendered) > 400, 'the 3D sprite should keep a solid silhouette');
    assert.ok(bottomOpaque(rendered) > 40, 'extrusion and shadow should reach the lower part of the sprite');
    let shaded = 0;
    for (let i = 0; i < rendered.data.length; i += 4) {
        if (rendered.data[i + 3] > 200 && rendered.data[i + 2] < 180)
            shaded++;
    }
    assert.ok(shaded > 20, 'side faces and lighting should darken some pixels');
});

test('animation frames change with yaw and pack into a sprite sheet', () => {
    const flat = circleIcon();
    const frames = renderIcon3DAnimation(flat.data, flat.width, flat.height, {size: 48, frames: 4, supersample: 1});
    assert.equal(frames.length, 4);
    const sheet = packSpriteSheet(frames);
    assert.equal(sheet.width, 48 * 4);
    assert.equal(sheet.height, 48);
    let delta = 0;
    for (let i = 0; i < frames[0].data.length; i++)
        delta += Math.abs(frames[0].data[i] - frames[3].data[i]);
    assert.ok(delta > 500, 'first and last yaw frames should differ');
});

test('pose stays still under reduced motion and otherwise animates', () => {
    const still = icon3DPose({time: 1.2, phase: 0.4, hover: 1, reducedMotion: true});
    assert.equal(still.lift, 0);
    assert.equal(still.scale, 1);
    const idle = icon3DPose({time: 0.2, phase: 0, hover: 0});
    const later = icon3DPose({time: 1.4, phase: 0, hover: 0});
    assert.notEqual(idle.yaw, later.yaw);
    const hover = icon3DPose({time: 0.2, phase: 0, hover: 1, pointerX: 0.8, pointerY: -0.4});
    assert.ok(hover.lift > idle.lift);
    assert.ok(hover.frame >= 0 && hover.frame < ICON3D_FRAMES);
    assert.equal(typeof icon3DPhase('firefox.desktop'), 'number');
});

test('cache filenames stay stable and filesystem-safe', () => {
    const name = cacheFileName({id: 'org.gnome.Nautilus.desktop|icon', theme: 'Yaru', size: 92});
    assert.match(name, /^v1-Yaru-s92-/);
    assert.equal(name.includes('|'), false);
    assert.equal(cacheFileName({id: 'org.gnome.Nautilus.desktop|icon', theme: 'Yaru', size: 92}), name);
    assert.equal(hashString('abc'), hashString('abc'));
});

test('preferences, schema and dock wire the optional 3D icon setting', () => {
    const schema = readFileSync(new URL('../schemas/org.gnome.shell.extensions.floating-dock.gschema.xml', import.meta.url), 'utf8');
    const prefs = readFileSync(new URL('../prefs.js', import.meta.url), 'utf8');
    const dock = readFileSync(new URL('../lib/dock.js', import.meta.url), 'utf8');
    const cache = readFileSync(new URL('../lib/icon3dCache.js', import.meta.url), 'utf8');
    assert.match(schema, /name="icon-3d"/);
    assert.match(schema, /<default>false<\/default><summary>Use 3D animated app icons/);
    assert.match(prefs, /3D animated icons/);
    assert.match(prefs, /icon-3d/);
    assert.match(dock, /syncIcon3D/);
    assert.match(dock, /animateIcon3D/);
    assert.match(dock, /restoreFlatIcon/);
    assert.match(cache, /floating-dock', 'icon-3d'/);
    assert.match(cache, /loadIconPixbuf/);
});
