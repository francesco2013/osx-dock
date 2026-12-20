import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function loadClass(file, name, globals) {
    const source = readFileSync(new URL(`../lib/${file}`, import.meta.url), 'utf8')
        .replace(/^import .*;\n/gm, '').replace(`export class ${name}`, `class ${name}`);
    return vm.runInNewContext(`${source}\n${name}`, globals);
}

function fixture() {
    const events = [];
    const workspace = {};
    const otherWorkspace = {};
    const display = {focus_window: null, xserver_time_is_before: (a, b) => (a - b | 0) < 0};
    const AppModel = loadClass('apps.js', 'AppModel', {
        global: {display, workspace_manager: {get_active_workspace: () => workspace}},
        Main: {activateWindow(window) {
            events.push(`focus:${window.name}`);
            display.focus_window = window;
        }},
    });
    const model = Object.create(AppModel.prototype);
    model.windowApps = new WeakMap();
    let sequence = 0;
    const window = (name, time, options = {}) => ({
        name, time, workspace, sequence: ++sequence, minimized: false, ...options,
        located_on_workspace(active) { return this.workspace === active || this.sticky; },
        get_user_time() { return this.time; },
        get_stable_sequence() { return this.sequence; },
        unminimize() { events.push(`restore:${this.name}`); this.minimized = false; },
        raise() { events.push(`raise:${this.name}`); },
        minimize() { events.push(`minimize:${this.name}`); this.minimized = true; },
    });
    const windows = [];
    const app = {get_windows: () => windows};
    const item = {app};
    const previews = () => events.push('previews');
    model.launch = candidate => { assert.equal(candidate, app); events.push('launch'); };
    return {model, display, events, windows, window, item, previews, otherWorkspace};
}

test('multi-window-click schema defaults to the overview and supports all four choices', () => {
    const schema = readFileSync(new URL('../schemas/org.gnome.shell.extensions.floating-dock.gschema.xml', import.meta.url), 'utf8');
    const key = schema.match(/<key name="multi-window-click" type="s">([\s\S]*?)<\/key>/)?.[1];
    assert.ok(key);
    assert.match(key, /<default>'overview'<\/default>/);
    assert.deepEqual([...key.matchAll(/<choice value="([^"]+)"\/>/g)].map(match => match[1]),
        ['overview', 'show-all', 'previews', 'cycle']);
});

test('show-all restores and raises current-workspace windows in MRU order', () => {
    const {model, display, events, windows, window, item, previews, otherWorkspace} = fixture();
    const recent = window('recent', 90, {minimized: true});
    const oldest = window('oldest', 10, {minimized: true});
    const visible = window('visible', 50);
    const sticky = window('sticky', 35, {workspace: otherWorkspace, sticky: true});
    const remote = window('remote', 100, {workspace: otherWorkspace, minimized: true});
    const dialog = window('dialog', 150, {skip_taskbar: true});
    // Shell orders visible windows ahead of minimized windows; the MRU must
    // come from the user timestamps rather than the input list's first element.
    windows.push(visible, sticky, recent, oldest, remote, dialog);
    model.activate(item, previews, 'show-all');
    assert.deepEqual(events, ['restore:oldest', 'raise:oldest', 'raise:sticky',
        'raise:visible', 'restore:recent', 'raise:recent', 'focus:recent']);
    assert.equal(display.focus_window, recent);
    assert.equal(remote.minimized, true);
    assert.equal(recent.minimized, false);
    assert.equal(oldest.minimized, false);
});

test('show-all falls back to windows across workspaces when none are local', () => {
    const {model, display, events, windows, window, item, previews, otherWorkspace} = fixture();
    const recent = window('recent', 20, {workspace: otherWorkspace});
    const older = window('older', 0xfffffff0, {workspace: {}, minimized: true});
    windows.push(recent, older);
    model.activate(item, previews, 'show-all');
    assert.deepEqual(events, ['restore:older', 'raise:older', 'raise:recent', 'focus:recent']);
    assert.equal(display.focus_window, recent);
});

test('show-all preserves the focused window when user timestamps are tied', () => {
    const {model, display, events, windows, window, item, previews} = fixture();
    const focused = window('focused', 100);
    const other = window('other', 100);
    windows.push(focused, other);
    display.focus_window = focused;
    model.activate(item, previews, 'show-all');
    assert.deepEqual(events, ['raise:other', 'raise:focused', 'focus:focused']);
});

test('default overview and previews pass all app windows to their display callback', () => {
    const {model, events, windows, window, item} = fixture();
    windows.push(window('one', 10), window('two', 20, {minimized: true}), window('three', 30, {workspace: {}}));
    let previewWindows;
    model.activate(item, list => { previewWindows = list; events.push('overview'); });
    assert.deepEqual([...previewWindows], windows);
    model.activate(item, list => { previewWindows = list; events.push('previews'); }, 'previews');
    assert.deepEqual([...previewWindows], windows);
    assert.deepEqual(events, ['overview', 'previews']);
    assert.equal(windows[1].minimized, true);
});

test('cycle advances focus using the existing stable window order and wraps', () => {
    const {model, display, events, windows, window, item, previews} = fixture();
    const first = window('first', 10);
    const second = window('second', 20);
    const third = window('third', 30);
    windows.push(third, first, second);
    display.focus_window = first;
    for (let i = 0; i < 3; i++)
        model.activate(item, previews, 'cycle');
    assert.deepEqual(events, ['focus:second', 'focus:third', 'focus:first']);
    display.focus_window = null;
    model.activate(item, previews, 'cycle');
    assert.equal(display.focus_window, first);
});

test('single-window, launch and minimized-thumbnail clicks are independent of the mode', () => {
    for (const mode of ['overview', 'show-all', 'previews', 'cycle']) {
        const {model, display, events, windows, window, item, previews} = fixture();
        model.activate(item, previews, mode);
        const only = window('only', 10);
        windows.push(only);
        model.activate(item, previews, mode);
        assert.equal(display.focus_window, only);
        model.activate(item, previews, mode);
        const thumbnail = window('thumbnail', 20, {minimized: true});
        model.activate({window: thumbnail}, previews, mode);
        assert.deepEqual(events, ['launch', 'focus:only', 'minimize:only', 'focus:thumbnail']);
    }
});

test('Dock reads the live setting on each click and retains the preview callback', () => {
    const Dock = loadClass('dock.js', 'Dock', {});
    const {model, display, events, windows, window, item} = fixture();
    const first = window('first', 10);
    const second = window('second', 20);
    windows.push(first, second);
    const dock = Object.create(Dock.prototype);
    const entry = {item};
    let mode = 'overview';
    dock.model = model;
    dock.settings = {get_string(key) { assert.equal(key, 'multi-window-click'); return mode; }};
    dock.menu = {close() {}, show(candidate, preview) {
        assert.equal(candidate, entry);
        assert.equal(preview, true);
        events.push('previews');
    }};
    dock.windowOverview = {close() {}, show(app, candidates) {
        assert.equal(app, item.app);
        assert.deepEqual([...candidates], windows);
        events.push('overview');
        return true;
    }};
    dock.activate(entry);
    mode = 'show-all';
    dock.activate(entry);
    mode = 'previews';
    dock.activate(entry);
    mode = 'cycle';
    dock.activate(entry);
    assert.deepEqual(events, ['overview', 'raise:first', 'raise:second', 'focus:second', 'previews', 'focus:first']);
    assert.equal(display.focus_window, first);
});
