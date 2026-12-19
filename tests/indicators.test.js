import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Exercise the real model/render methods without a running GNOME Shell.
// Only the GI imports and actor boundary are substituted.
function loadClass(file, name, globals = {}) {
    const source = readFileSync(new URL(`../lib/${file}`, import.meta.url), 'utf8')
        .replace(/^import .*;\n/gm, '').replace(`export class ${name}`, `class ${name}`);
    return vm.runInNewContext(`${source}\n${name}`, globals);
}

class Widget {
    constructor(properties = {}) {
        Object.assign(this, properties);
        this.children = [];
        this.classes = new Set();
    }
    add_child(child) { this.children.push(child); child.parent = this; }
    get_children() { return [...this.children]; }
    destroy() { this.parent.children.splice(this.parent.children.indexOf(this), 1); }
    set_size(width, height) { Object.assign(this, {width, height}); }
    set_position(x, y) { Object.assign(this, {x, y}); }
    add_style_class_name(name) { this.classes.add(name); }
    remove_style_class_name(name) { this.classes.delete(name); }
}
const Dock = loadClass('dock.js', 'Dock', {St: {Widget}});
const AppModel = loadClass('apps.js', 'AppModel');

test('indicator row follows the window count and focus without leaving stale dots', () => {
    const dock = Object.create(Dock.prototype);
    dock.size = 56;
    const entry = {dot: new Widget(), item: {running: true, windowCount: 3, focused: true}};
    dock.styleEntry(entry);
    assert.equal(entry.dot.get_children().length, 3);
    assert.equal(entry.dot.visible, true);
    assert.ok(entry.dot.classes.has('focused'));
    const dots = entry.dot.get_children();
    assert.equal(dots[0].width, 7);
    assert.equal(dots[2].x + dots[2].width, entry.dot.width);
    assert.ok(dots[1].x > dots[0].x + dots[0].width);
    entry.item = {running: true, windowCount: 1, focused: false};
    dock.styleEntry(entry);
    assert.equal(entry.dot.get_children().length, 1);
    assert.equal(entry.dot.classes.has('focused'), false);
    entry.item = {running: false, windowCount: 0};
    dock.styleEntry(entry);
    assert.equal(entry.dot.get_children().length, 0);
    assert.equal(entry.dot.visible, false);
    // Non-application slots (Trash, launcher and thumbnails) have no dots.
    entry.item = {};
    dock.styleEntry(entry);
    assert.equal(entry.dot.visible, false);
});

test('many-window indicator rows remain inside a crowded icon slot', () => {
    const dock = Object.create(Dock.prototype);
    dock.size = 24;
    const entry = {dot: new Widget(), item: {running: true, windowCount: 8}};
    dock.styleEntry(entry);
    assert.equal(entry.dot.get_children().length, 8);
    assert.ok(entry.dot.width <= dock.size);
});

test('indicator styling has a contrasting outline in both themes and focused state', () => {
    const css = readFileSync(new URL('../stylesheet.css', import.meta.url), 'utf8');
    const rule = selector => css.slice(css.indexOf(`${selector} {`) + selector.length + 2).split('}')[0];
    assert.match(rule('.floating-dock-dot'), /border:\s*1px solid/);
    assert.match(rule('.floating-dock-dot'), /background-color:\s*#172b45/);
    assert.match(rule('.dark .floating-dock-dot'), /background-color:\s*#f4f8ff/);
    assert.match(rule('.floating-dock-indicators.focused .floating-dock-dot'), /background-color:\s*#0875df/);
});

function appModel(windows, pinned = true) {
    const app = {get_id: () => 'example.desktop', get_name: () => 'Example', get_windows: () => windows};
    const model = Object.create(AppModel.prototype);
    Object.assign(model, {
        favorites: {getFavorites: () => pinned ? [app] : []},
        system: {get_running: () => [app]}, tracker: {focus_app: app},
        windowApps: new WeakMap(), animationApps: new Map(),
    });
    return model;
}

test('app items retain the exact taskbar window count as windows open and close', () => {
    const windows = [{}, {minimized: true}, {}, {skip_taskbar: true}];
    for (const pinned of [true, false]) {
        const model = appModel(windows, pinned);
        assert.equal(model.items(false, 0)[0].windowCount, 3);
    }
    const model = appModel(windows);
    windows.pop();
    windows.pop();
    assert.equal(model.items(false, 0)[0].windowCount, 2);
    windows.length = 1;
    assert.equal(model.items(false, 0)[0].windowCount, 1);
    windows.length = 0;
    const item = model.items(false, 0)[0];
    assert.equal(item.windowCount, 0);
    assert.equal(item.running, false);
});
