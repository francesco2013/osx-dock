import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GdkPixbuf from 'gi://GdkPixbuf';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const ID = 'floating-dock@francesco2013.github.io';
const APP = 'org.example.FloatingDockTest.desktop';
const UNPINNED_APP = 'org.example.FloatingDockUnpinnedTest.desktop';
const PINNED_ANCHOR_APP = 'org.example.FloatingDockPinnedAnchor.desktop';
const FRACTIONAL = GLib.getenv('DOCK_TEST_FRACTIONAL') === '1';
const wait = milliseconds => new Promise(resolve =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, milliseconds, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
function check(condition, message) {
    if (!condition)
        throw new Error(message);
    console.log(`DOCK TEST PASS: ${message}`);
}

export default class Driver extends Extension {
    enable() {
        // Shell can rebase enabled extensions while another extension is
        // disabled. This disposable driver runs exactly once per session.
        if (this.started)
            return;
        this.started = true;
        this.run().catch(error => console.error(`DOCK TEST FAIL: ${error.message}\n${error.stack}`));
    }

    async capture(name, dock, region = dock.monitor) {
        const path = GLib.build_filenamev([GLib.getenv('DOCK_TEST_WORK'), `${name}.png`]);
        const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.NONE, null);
        try {
            const shooter = new Shell.Screenshot();
            const {x, y, width, height} = region;
            await new Promise((resolve, reject) => shooter.screenshot_area(x, y, width, height, stream,
                (object, result) => {
                    try {
                        object.screenshot_area_finish(result);
                        resolve();
                    } catch (error) {
                        reject(error);
                    }
                }));
        } finally {
            stream.close(null);
        }
        console.log(`DOCK TEST CAPTURE: ${name}`);
        return path;
    }

    async animationFor(ext, window, mode, reverse) {
        const actor = window.get_compositor_private();
        let animation;
        for (let i = 0; i < 80; i++) {
            animation = ext.effects.active.get(actor);
            if (animation?.mode === mode && animation.reverse === reverse)
                break;
            await wait(15);
        }
        check(animation?.mode === mode && animation.reverse === reverse,
            `${mode} ${reverse ? 'restore' : 'minimize'} effect is active`);
        return animation;
    }

    async mappedWindow(window) {
        Main.activateWindow(window);
        for (let i = 0; i < 20 && (!window.get_compositor_private()?.mapped ||
            global.display.focus_window !== window); i++)
            await wait(50);
        check(window.get_compositor_private()?.mapped && global.display.focus_window === window,
            'window is mapped and focused before the next animation');
    }

    async testAnimationModes(ext, dock, window) {
        const actor = window.get_compositor_private();
        const key = `window:${window.get_stable_sequence()}`;
        const modes = ['scale', 'suck', 'ripple', 'fold', 'spring-zoom', 'system'];
        for (const mode of modes) {
            await this.mappedWindow(window);
            ext.settings.set_string('animation', mode);
            window.minimize();
            const minimize = await this.animationFor(ext, window, mode, false);
            const duration = minimize.timeline.get_duration();
            await wait(Math.round(duration * 0.42));
            check(!dock.entries.has(key), `${mode} keeps the dock layout stable during minimize`);
            await this.capture(`animation-${mode}`, dock);
            await wait(duration + 100);
            check(window.minimized && ext.effects.active.size === 0, `${mode} minimize completes`);
            check(!minimize.effect || !actor.get_effects().includes(minimize.effect), `${mode} minimize releases its mesh`);
            const thumbnail = dock.entries.get(key);
            check(!!thumbnail?.destination, `${mode} creates a measured thumbnail after minimize`);
            window.unminimize();
            const restore = await this.animationFor(ext, window, mode, true);
            check(restore.destination === thumbnail.destination, `${mode} restores from the thumbnail bounds`);
            await wait(duration + 150);
            check(!window.minimized && ext.effects.active.size === 0, `${mode} restore completes`);
            check(actor.scale_x === 1 && actor.scale_y === 1 && actor.opacity === 255 &&
                (!restore.effect || !actor.get_effects().includes(restore.effect)), `${mode} restores actor geometry and releases its mesh`);
        }

        ext.settings.set_string('animation', 'genie');
        await this.mappedWindow(window);
        window.minimize();
        await this.animationFor(ext, window, 'genie', false);
        await wait(85);
        window.unminimize();
        const reversal = await this.animationFor(ext, window, 'genie', true);
        check(reversal.from > 0 && reversal.from < 1, 'rapid reversal resumes the intermediate Genie phase');
        await wait(65);
        window.minimize();
        await this.animationFor(ext, window, 'genie', false);
        await wait(520);
        check(window.minimized && !ext.effects.active.size, 'rapid minimize/restore/minimize settles without stuck effects');
        window.unminimize();
        await wait(550);
        check(!window.minimized && !ext.effects.active.size && actor.opacity === 255, 'interrupted window can be restored normally');

        const interfaceSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const animationsEnabled = interfaceSettings.get_boolean('enable-animations');
        try {
            interfaceSettings.set_boolean('enable-animations', false);
            await wait(300);
            check(!St.Settings.get().enable_animations, 'Shell observes the reduced-motion preference');
            ext.settings.set_string('animation', 'genie');
            await this.mappedWindow(window);
            window.minimize();
            await wait(350);
            check(window.minimized && !ext.effects.active.size, 'reduced motion bypasses custom minimize');
            window.unminimize();
            await wait(350);
            check(!window.minimized && !ext.effects.active.size, 'reduced motion bypasses custom restore');
        } finally {
            interfaceSettings.set_boolean('enable-animations', animationsEnabled);
            await wait(300);
        }

        ext.settings.set_string('animation', 'ripple');
        const previousMonitor = window.get_monitor();
        const secondary = ext.docks.find(candidate => candidate.monitor.index !== previousMonitor);
        window.move_to_monitor(secondary.monitor.index);
        await wait(450);
        await this.mappedWindow(window);
        check(window.get_monitor() === secondary.monitor.index, 'window moved to secondary virtual monitor');
        window.minimize();
        const secondaryEffect = await this.animationFor(ext, window, 'ripple', false);
        const targetX = secondaryEffect.rect.x + secondaryEffect.target.x;
        const targetY = secondaryEffect.rect.y + secondaryEffect.target.y;
        check(targetX >= secondary.monitor.x && targetX < secondary.monitor.x + secondary.monitor.width &&
            targetY >= secondary.monitor.y && targetY < secondary.monitor.y + secondary.monitor.height,
            'animation targets the dock on the window’s own monitor');
        await wait(520);
        window.unminimize();
        await this.animationFor(ext, window, 'ripple', true);
        await wait(550);
        check(!window.minimized && !ext.effects.active.size, 'secondary-monitor animation completes');
        window.move_to_monitor(previousMonitor);
        await wait(450);
        // A maximized window used to fall back to a desktop fade. Exercise
        // the actual dock bounds while the auto-hidden dock is revealed.
        ext.settings.set_string('visibility', 'auto');
        ext.settings.set_string('animation', 'genie');
        window.maximize();
        await wait(1100);
        check(window.is_maximized() && dock.slide.value > dock.height, 'maximized window hides the auto-hide dock');
        window.minimize();
        const maximized = await this.animationFor(ext, window, 'genie', false);
        check(maximized.destination === dock.entries.get(`app:${APP}`).destination && dock.slide.value < 2,
            'maximized minimize reveals and targets the actual dock icon');
        await wait(550);
        await wait(1100);
        window.unminimize();
        const maximizedRestore = await this.animationFor(ext, window, 'genie', true);
        check(maximizedRestore.destination.thumbnail && dock.slide.value < 2,
            'maximized restore originates from the visible dock thumbnail');
        await wait(550);
        window.unmaximize();
        ext.settings.set_string('visibility', 'always');
        await wait(400);
        ext.settings.set_string('animation', 'scale');
    }

    coloredBounds(path, monitor) {
        const pixbuf = GdkPixbuf.Pixbuf.new_from_file(path);
        const pixels = pixbuf.get_pixels();
        const stride = pixbuf.get_rowstride();
        const channels = pixbuf.get_n_channels();
        const width = pixbuf.get_width();
        const height = pixbuf.get_height();
        let x1 = width;
        let y1 = height;
        let x2 = 0;
        let y2 = 0;
        let count = 0;
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const offset = y * stride + x * channels;
                // The anchor fixture's vivid green is distinct from the
                // wallpaper, native app icons, shadows and title bars.
                if (pixels[offset] < 75 && pixels[offset + 1] > 175 && pixels[offset + 2] < 115) {
                    x1 = Math.min(x1, x);
                    y1 = Math.min(y1, y);
                    x2 = Math.max(x2, x + 1);
                    y2 = Math.max(y2, y + 1);
                    count++;
                }
            }
        }
        // Shell.Screenshot returns physical framebuffer pixels on scaled
        // monitors. Compare their bounds in the same logical stage space as
        // the icon, rather than mistaking screenshot pixels for coordinates.
        const sx = width / monitor.width;
        const sy = height / monitor.height;
        return {x1: monitor.x + x1 / sx, y1: monitor.y + y1 / sy,
            x2: monitor.x + x2 / sx, y2: monitor.y + y2 / sy, count: count / (sx * sy)};
    }

    anchorRegion(dock, x, y, width, height) {
        if (!FRACTIONAL)
            return dock.monitor;
        // A 5120x1440 screenshot is expensive. Inspect the dock-end region
        // of the actual stage; displaced mesh pixels will fail the test.
        const m = dock.monitor;
        const left = Math.max(m.x, Math.floor(x - 320));
        const top = Math.max(m.y, Math.floor(y - 320));
        return {x: left, y: top,
            width: Math.min(m.x + m.width, Math.ceil(x + width + 320)) - left,
            height: Math.min(m.y + m.height, Math.ceil(y + height + 40)) - top};
    }

    async waitAnchorEffect(ext, operation, mode, window = null) {
        let animation;
        for (let i = 0; i < 160 && !animation; i++) {
            animation = [...ext.effects.active.values()].find(candidate =>
                candidate.operation === operation && candidate.mode === mode &&
                (window ? candidate.window === window : candidate.window.get_title() === 'Anchor test'));
            if (!animation)
                await wait(10);
        }
        check(!!animation, `${mode} ${operation} runs the custom effect`);
        return animation;
    }

    async sampleAnchor(ext, dock, animation, label, windowPhase, move = null) {
        const {actor, timeline, reverse, mode, operation, destination} = animation;
        const progress = timeline.get_progress();
        timeline.pause();
        if (move)
            await move(dock.monitor.x + 15, dock.monitor.y + 100);
        // Wait for a just-restored thumbnail placeholder or a newly added
        // unpinned app to receive its real Clutter allocation.
        let entry;
        for (let i = 0; i < 30; i++) {
            destination.keepVisible();
            entry = [...dock.entries.values()].find(candidate => candidate.destination === destination);
            if (entry?.button.has_allocation())
                break;
            await wait(16);
        }
        check(!!entry?.button.has_allocation(), `${label} has an allocated dock actor`);
        await wait(35);
        dock.timeline.pause();
        const [x, y] = entry.button.get_transformed_position();
        const [width, height] = entry.button.get_transformed_size();
        const region = this.anchorRegion(dock, x, y, width, height);
        const close = (a, b) => Math.abs(a - b) <= 1.1;
        const {x: dx, y: dy, width: dw, height: dh} = destination;
        check(width > 0 && height > 0 && close(x, dx) && close(y, dy) &&
            close(width, dw) && close(height, dh), `${label} matches the icon's actual stage rectangle`);
        check(dock.content.visible && close(animation.rect.x + animation.target.x * animation.stageScaleX, x) &&
            close(animation.rect.y + animation.target.y * animation.stageScaleY, y) &&
            close(animation.target.width * animation.stageScaleX, width) &&
            close(animation.target.height * animation.stageScaleY, height), `${label} stays synchronized as the icon moves`);
        check(![Main.wm._mapping, Main.wm._destroying, Main.wm._minimizing, Main.wm._unminimizing]
            .some(set => set.has(actor)), `${label} has no competing native animation`);
        if (FRACTIONAL) {
            const expectedScale = this.expectedResourceScale ?? 2;
            check(actor.get_resource_scale() === expectedScale,
                `${label} has expected ${expectedScale}x actor resource scale`);
            if (animation.effect)
                check(animation.effect.resourceScale === expectedScale,
                    `${label} mesh uses the live ${expectedScale}x offscreen resource texture`);
        }
        const dockOpacity = dock.root.opacity;
        try {
            // Sample an ordinary visible frame near the dock. Find its
            // timeline progress even for the non-linear spring phase.
            let low = 0;
            let high = 1;
            for (let i = 0; i < 24; i++) {
                const mid = (low + high) / 2;
                const phase = windowPhase(mode, animation.from, animation.to, mid);
                if ((phase < 0.8) !== reverse)
                    low = mid;
                else
                    high = mid;
            }
            ext.effects.draw(animation, (low + high) / 2);
            await wait(35);
            const near = this.coloredBounds(await this.capture(`${label}-near`, dock, region), region);
            check(actor.opacity > 200 && near.count > 10 &&
                near.x2 > x - 120 && near.x1 < x + width + 120 && near.y2 >= y - 180,
            `${label} visibly travels into or out of the dock`);

            // The real endpoint is normally transparent and behind the dock.
            // Isolate only its geometry for a second compositor capture:
            // expose the live actor at full alpha, leaving every transform
            // and deformed vertex untouched. The dock stays allocated.
            dock.root.opacity = 0;
            ext.effects.draw(animation, reverse ? 0 : 1);
            actor.opacity = 255;
            await wait(35);
            const painted = this.coloredBounds(await this.capture(`${label}-endpoint`, dock, region), region);
            const [ok, paintBox] = actor.get_paint_box();
            console.log(`DOCK TEST GEOMETRY ${label} ${JSON.stringify({target: {x, y, width, height}, painted})}`);
            check(ok && paintBox.x1 <= x + 1 && paintBox.y1 <= y + 1 &&
                paintBox.x2 >= x + width - 1 && paintBox.y2 >= y + height - 1,
            `${label} paint volume covers the dock endpoint`);
            check(close(painted.x1, x) && close(painted.y1, y) &&
                close(painted.x2, x + width) && close(painted.y2, y + height) &&
                painted.count >= width * height * 0.88,
            `${label} rendered pixels fill the exact dock icon bounds`);
        } finally {
            dock.root.opacity = dockOpacity;
            ext.effects.draw(animation, progress);
            dock.timeline.start();
            timeline.start();
        }
        for (let i = 0; i < 100 && (ext.effects.active.has(actor) || ext.effects.pending.has(actor)); i++)
            await wait(20);
        check(!ext.effects.active.has(actor) && !ext.effects.pending.has(actor) &&
            (operation === 'destroy' || (!actor.get_effects().includes(animation.effect) &&
                actor.scale_x === 1 && actor.scale_y === 1 && actor.translation_x === 0 && actor.translation_y === 0)),
        `${label} completes and releases the effect`);
    }

    async testDockAnchors(ext, dock, tap, move, onlyModes = null) {
        const extensionPath = Main.extensionManager.lookup(ID).path;
        const {WINDOW_ANIMATIONS, windowPhase} = await import(Gio.File.new_for_path(
            GLib.build_filenamev([extensionPath, 'lib', 'physics.js'])).get_uri());
        const modes = onlyModes ?? Object.keys(WINDOW_ANIMATIONS);
        const visibilityModes = ['always', 'dodge', 'auto'];
        const apps = [PINNED_ANCHOR_APP, UNPINNED_APP];
        const positions = [
            [32, 48], [390, 180], [760, 48], [32, 460], [500, 300],
        ];
        for (let index = 0; index < modes.length; index++) {
            for (let fixture = 0; fixture < apps.length; fixture++) {
                const mode = modes[index];
                const app = Shell.AppSystem.get_default().lookup_app(apps[fixture]);
                const key = `app:${apps[fixture]}`;
                const pinned = fixture === 0;
                const name = `${mode}-${pinned ? 'pinned' : 'unpinned'}`;
                ext.settings.set_string('animation', mode);
                ext.settings.set_string('visibility', visibilityModes[(index + fixture) % visibilityModes.length]);
                ext.settings.set_boolean('minimized-thumbnails', pinned);
                await move(dock.monitor.x + 12, dock.monitor.y + 100);
                if (pinned) {
                    await move(dock.monitor.x + dock.monitor.width / 2, dock.monitor.y + dock.monitor.height - 1);
                    await wait(350);
                    await tap(dock.entries.get(key));
                } else {
                    check(!dock.entries.has(key), `${name} starts without a dock slot`);
                    app.activate();
                }
                const opening = await this.waitAnchorEffect(ext, 'map', mode);
                const window = opening.window;
                let targetDock = ext.docks.find(candidate => candidate.monitor.index === window.get_monitor()) ?? dock;
                await this.sampleAnchor(ext, targetDock, opening, `${name}-open`, windowPhase, pinned ? move : null);
                await this.mappedWindow(window);

                if (!FRACTIONAL && mode === 'ripple' && !pinned) {
                    const secondary = ext.docks.find(candidate => candidate !== dock);
                    window.move_to_monitor(secondary.monitor.index);
                    await wait(300);
                    targetDock = secondary;
                }
                if (FRACTIONAL) {
                    const w = Math.min(940, Math.round(targetDock.monitor.width * 0.25));
                    const h = Math.min(690, Math.round(targetDock.monitor.height * 0.55));
                    const left = targetDock.monitor.x + Math.round(targetDock.monitor.width * (pinned ? 0.12 : 0.62));
                    const top = targetDock.monitor.y + Math.round(targetDock.monitor.height * 0.1);
                    window.move_resize_frame(true, left, top, w, h);
                } else if (mode === 'system' && !pinned) {
                    window.make_fullscreen();
                } else if (mode === 'fold' || (mode === 'system' && pinned)) {
                    window.maximize();
                } else {
                    const [px, py] = positions[(index + fixture) % positions.length];
                    window.move_resize_frame(true, targetDock.monitor.x + Math.min(px, targetDock.monitor.width - 480),
                        targetDock.monitor.y + Math.min(py, targetDock.monitor.height - 320), 480, 320);
                }
                await move(targetDock.monitor.x + 10, targetDock.monitor.y + 100);
                await wait(950);
                window.minimize();
                const minimizing = await this.waitAnchorEffect(ext, 'minimize', mode, window);
                check(!minimizing.destination.thumbnail, `${name} minimizes to app icon`);
                await this.sampleAnchor(ext, targetDock, minimizing, `${name}-minimize`, windowPhase);
                check(window.minimized, `${name} window is minimized`);
                await wait(160);
                window.unminimize();
                const restoring = await this.waitAnchorEffect(ext, 'unminimize', mode, window);
                check(restoring.destination.thumbnail === pinned, `${name} uses the selected thumbnail preference`);
                await this.sampleAnchor(ext, targetDock, restoring, `${name}-restore`, windowPhase);
                check(!window.minimized && window.get_compositor_private()?.mapped, `${name} restored window is visible`);
                window.delete(global.get_current_time());
                const closing = await this.waitAnchorEffect(ext, 'destroy', mode, window);
                await this.sampleAnchor(ext, targetDock, closing, `${name}-close`, windowPhase);
                await wait(160);
                check(!ext.model.appWindows(app).length && (pinned || !targetDock.entries.has(key)) &&
                    !ext.model.animationApps.size, `${name} close leaves no window or retained unpinned icon`);
            }
        }
        ext.settings.set_boolean('minimized-thumbnails', true);
        ext.settings.set_string('visibility', 'always');
        ext.settings.set_string('animation', 'fold');
        await wait(300);
    }

    async testTrash(dock, tap, move, click, escape) {
        // Own Nautilus' name on the private test bus. The only file that this
        // test service can empty is the fixture it creates in the test directory.
        const fixture = Gio.File.new_for_path(GLib.build_filenamev([
            GLib.getenv('DOCK_TEST_WORK'), 'trash-fixture',
        ]));
        GLib.file_set_contents(fixture.get_path(), 'Disposable test item');
        let request = null;
        const service = Gio.DBusExportedObject.wrapJSObject(`<node>
            <interface name="org.gnome.Nautilus.FileOperations2">
                <method name="EmptyTrash">
                    <arg type="b" direction="in"/>
                    <arg type="a{sv}" direction="in"/>
                </method>
            </interface>
        </node>`, {
            EmptyTrashAsync([askConfirmation, platformData], invocation) {
                request = {askConfirmation, platformData};
                if (askConfirmation)
                    fixture.delete(null);
                invocation.return_value(new GLib.Variant('()', []));
            },
        });
        service.export(Gio.DBus.session, '/org/gnome/Nautilus/FileOperations2');
        let ownerId;
        try {
            await new Promise((resolve, reject) => {
                ownerId = Gio.bus_own_name_on_connection(Gio.DBus.session, 'org.gnome.Nautilus',
                    Gio.BusNameOwnerFlags.DO_NOT_QUEUE, resolve,
                    () => reject(new Error('Private Nautilus test service could not acquire its name')));
            });
            const trash = dock.entries.get('trash');
            const model = dock.model;
            model.trashFull = false;
            dock.refresh();
            await tap(trash, 3);
            await wait(300);
            check(dock.menu.open, 'right-click opens Trash menu');
            const menuItem = text => dock.menu.menu.box.get_children().find(row => row.label?.text === text);
            check(!!menuItem('Open Trash'), 'Trash menu offers Open Trash');
            check(menuItem('Empty Trash…')?.sensitive === false, 'Empty Trash disabled when known empty');
            await escape();

            model.trashFull = true;
            dock.refresh();
            await tap(trash, 3);
            await wait(300);
            const empty = menuItem('Empty Trash…');
            check(!!empty?.sensitive, 'Empty Trash enabled for nonempty Trash');
            await this.capture('10-trash-menu', dock);
            const [x, y] = empty.get_transformed_position();
            const [width, height] = empty.get_transformed_size();
            await move(x + width / 2, y + height / 2);
            click(true);
            await wait(60);
            click(false);
            for (let i = 0; i < 20 && (!request || model.emptyingTrash); i++)
                await wait(50);
            check(request?.askConfirmation === true, 'Empty Trash requests native confirmation over D-Bus');
            check(!fixture.query_exists(null), 'Mock Nautilus emptied only the disposable fixture');
        } finally {
            dock.menu.close();
            if (ownerId)
                Gio.bus_unown_name(ownerId);
            service.unexport();
        }
    }

    async configureFractionalMonitor(scale = 1.25) {
        const service = 'org.gnome.Mutter.DisplayConfig';
        const call = (method, parameters = null) => new Promise((resolve, reject) => {
            Gio.DBus.session.call(service, '/org/gnome/Mutter/DisplayConfig', service,
                method, parameters, null, Gio.DBusCallFlags.NONE, -1, null, (connection, result) => {
                    try {
                        resolve(connection.call_finish(result));
                    } catch (error) {
                        reject(error);
                    }
                });
        });
        const [serial, monitors] = (await call('GetCurrentState')).deep_unpack();
        const [spec, modes] = monitors[0];
        const current = modes.find(mode => mode[6]['is-current']?.deep_unpack());
        check(monitors.length === 1 && current[1] === 5120 && current[2] === 1440,
            'fractional test uses the reported ultrawide resolution');
        await call('ApplyMonitorsConfig', new GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})',
            [serial, 1, [[0, 0, scale, 0, true, [[spec[0], current[0], {}]]]],
                {'layout-mode': new GLib.Variant('u', 1)}]));
        await wait(700);
        const expectedWidth = Math.round(5120 / scale);
        const expectedHeight = Math.round(1440 / scale);
        const m = Main.layoutManager.primaryMonitor;
        check(Math.abs(m.width - expectedWidth) <= 1 && Math.abs(m.height - expectedHeight) <= 1,
            `${Math.round(scale * 100)}% monitor scaling is active in the actual compositor (${m.width}x${m.height})`);
        this.expectedResourceScale = Math.ceil(scale);
    }

    async run() {
        await wait(1800);
        const ext = Main.extensionManager.lookup(ID).stateObj;
        check(ext.docks.length === 1, 'primary dock created');
        check(!Main.overview.dash.visible, 'system overview dash hidden');
        if (FRACTIONAL)
            await this.configureFractionalMonitor();
        ext.settings.set_boolean('all-monitors', !FRACTIONAL);
        ext.settings.set_string('visibility', 'always');
        Main.overview.hide();
        await wait(700);
        check(ext.docks.length === (FRACTIONAL ? 1 : 2), 'docks created for the configured monitors');
        check(ext.docks.every(dock => !!dock.strut), 'always-show reserves edge space');
        const dock = ext.docks[0];
        ext.settings.set_int('icon-size', 64);
        await wait(100);
        check(dock.size === 64, 'icon-size preference updates live dock');
        ext.settings.set_int('icon-size', 56);
        await wait(150);
        const entry = dock.entries.get(`app:${APP}`);
        check(!!entry?.rect, 'native application button has measured geometry');
        check(!entry.icon3d, 'flat icons remain the default');
        ext.settings.set_boolean('icon-3d', true);
        let generated = false;
        for (let i = 0; i < 40 && !generated; i++) {
            await wait(150);
            generated = !!dock.entries.get(`app:${APP}`)?.icon3d;
        }
        check(generated, 'enabling 3D icons generates a 3D sprite for a visible app');
        const cachedKey = dock.entries.get(`app:${APP}`).icon3dKey;
        ext.settings.set_boolean('icon-3d', false);
        await wait(200);
        check(!dock.entries.get(`app:${APP}`)?.icon3d, 'disabling 3D icons restores the flat icon');
        ext.settings.set_boolean('icon-3d', true);
        await wait(250);
        check(dock.entries.get(`app:${APP}`)?.icon3d &&
            dock.entries.get(`app:${APP}`)?.icon3dKey === cachedKey,
            're-enabling 3D icons reuses the generated asset');
        ext.settings.set_boolean('icon-3d', false);
        await wait(150);
        const seat = Clutter.get_default_backend().get_default_seat();
        let rect = entry.rect;
        const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        const click = (pressed, button = 1) => pointer.notify_button(GLib.get_monotonic_time(), button,
            pressed ? Clutter.ButtonState.PRESSED : Clutter.ButtonState.RELEASED);
        const center = candidate => [candidate.rect.x + candidate.rect.width / 2,
            candidate.rect.y + candidate.rect.height / 2];
        const tap = async (candidate, button = 1) => {
            await move(...center(candidate));
            await wait(180);
            const [px, py] = global.get_pointer();
            const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, px, py);
            if (picked !== candidate.button) {
                await move(...center(candidate));
                await wait(180);
            }
            const [x, y] = global.get_pointer();
            const target = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
            check(target === candidate.button, `pointer picks ${candidate.item.label}`);
            click(true, button);
            await wait(60);
            click(false, button);
        };
        const escape = async () => {
            keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
            keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
            await wait(250);
        };
        const move = async (x, y) => {
            seat.warp_pointer(Math.round(x), Math.round(y));
            await wait(100);
            const [px, py] = global.get_pointer();
            pointer.notify_relative_motion(GLib.get_monotonic_time(), x - px, y - py);
            await wait(100);
        };
        if (FRACTIONAL) {
            await this.testDockAnchors(ext, dock, tap, move);
            // Live scale changes without restarting Shell or the extension:
            // verify automatic dock rebuild and mesh + transform anchoring at 200% and 100%.
            for (const nextScale of [2.0, 1.0]) {
                await this.configureFractionalMonitor(nextScale);
                const rebuiltDock = ext.docks[0];
                check(rebuiltDock.monitor.width === Main.layoutManager.primaryMonitor.width &&
                    rebuiltDock.monitor.height === Main.layoutManager.primaryMonitor.height,
                `dock automatically adapted to ${Math.round(nextScale * 100)}% logical resolution`);
                await this.testDockAnchors(ext, rebuiltDock, tap, move, ['genie', 'scale']);
            }
            console.log('DOCK TEST COMPLETE');
            return;
        }
        await move(rect.x + rect.width / 2, rect.y + rect.height / 2);
        await wait(550);
        check(entry.button.scale_x > 1.2, 'pointer magnifies icon continuously');
        check(dock.tooltip.opacity > 150, 'tooltip follows hovered icon');
        await this.capture('01-hover-overview', dock);
        await move(dock.monitor.x + 10, dock.monitor.y + 100);
        await wait(550);
        check(entry.button.scale_x < 1.02, 'magnification smoothly returns to baseline');
        const app = Shell.AppSystem.get_default().lookup_app(APP);
        await tap(entry);
        await wait(50);
        check(ext.model.launches.has(APP), 'launch bounce is scheduled');
        for (let i = 0; i < 20 && ext.model.appWindows(app).length < 2; i++)
            await wait(300);
        check(ext.model.appWindows(app).length === 2, 'launch created two tracked Wayland windows');
        await wait(650);
        check(entry.dot.visible, 'running indicator visible');
        check(entry.item.windowCount === 2 && entry.dot.get_children().length === 2,
            'two windows produce two running dots');
        check(entry.dot.get_children().every(dot => dot.width >= 7 && dot.height >= 7),
            'running dots use the larger visible size');
        Main.activateWindow(ext.model.appWindows(app)[0]);
        Main.overview.hide();
        await wait(600);
        check(!Main.overview.visible, 'window activation closes overview');
        check(!ext.model.launches.has(APP), 'bounce settled after launch completion');
        const showApps = dock.entries.get('show-apps');
        check(dock.order.at(-1) === showApps, 'Show Applications is at the right end of the dock');
        await tap(showApps);
        await wait(600);
        check(Main.overview.visible && Main.overview.dash.showAppsButton.checked &&
            Main.overview._overview.controls.appDisplay.visible, 'click opens the native application grid from the desktop');
        check(showApps.button.checked, 'Show Applications reflects the open grid');
        const appDisplay = Main.overview._overview.controls.appDisplay;
        const [, gridY] = appDisplay.get_transformed_position();
        const [, gridHeight] = appDisplay.get_transformed_size();
        check(gridY + gridHeight <= dock.monitor.y + dock.monitor.height - dock.overviewHeight + 1,
            'application grid reserves space for the magnified dock');
        await this.capture('11-show-applications', dock);
        await tap(showApps);
        await wait(600);
        check(!Main.overview.visible, 'clicking Show Applications again returns to the desktop');
        Main.overview.show();
        await wait(600);
        check(!Main.overview.dash.showAppsButton.checked, 'Activities opens the workspace overview');
        await tap(showApps);
        await wait(600);
        check(Main.overview.dash.showAppsButton.checked, 'Show Applications switches the workspace overview to the grid');
        await tap(showApps);
        await wait(600);
        check(Main.overview.visible && !Main.overview.dash.showAppsButton.checked,
            'Show Applications returns to the workspace overview when opened there');
        Main.overview.hide();
        await wait(600);
        await move(dock.monitor.x + 20, dock.monitor.y + 100);
        await wait(400);
        await this.capture('02-desktop', dock);
        dock.interface.set_string('color-scheme', 'prefer-dark');
        await wait(300);
        check(dock.root.has_style_class_name('dark'), 'system dark appearance applies to dock');
        await this.capture('02b-dark-desktop', dock);
        dock.interface.set_string('color-scheme', 'default');
        await wait(300);
        await move(...center(entry));
        await wait(400);
        await this.capture('03-desktop-hover', dock);
        const calculator = dock.entries.get('app:org.gnome.Calculator.desktop');
        await move(...center(calculator));
        click(true);
        await wait(120);
        await move(...center(entry));
        await wait(220);
        click(false);
        await wait(300);
        check(ext.model.favorites.getFavorites()[0].get_id() === calculator.item.app.get_id(), 'drag reorders pinned apps');
        await move(...center(calculator));
        click(true);
        await wait(120);
        await move(dock.monitor.x + dock.monitor.width / 2, dock.monitor.y + 100);
        await wait(220);
        click(false);
        await wait(350);
        check(!ext.model.favorites.isFavorite(calculator.item.app.get_id()), 'drag away unpins app');
        await move(...center(entry));
        const originalFocus = global.display.focus_window;
        pointer.notify_discrete_scroll(GLib.get_monotonic_time(), Clutter.ScrollDirection.DOWN, Clutter.ScrollSource.WHEEL);
        await wait(400);
        check(global.display.focus_window !== originalFocus, 'scroll cycles application windows');
        await move(dock.monitor.x + 10, dock.monitor.y + 100);

        const windows = ext.model.appWindows(app);
        check(ext.settings.get_string('multi-window-click') === 'overview', 'window overview is the default multi-window click mode');
        windows[0].minimize();
        await wait(650);
        await tap(entry);
        await wait(350);
        const overview = dock.windowOverview;
        check(overview.open && overview.cards.length === 2, 'default click opens an overview of both app windows');
        check(windows[0].minimized, 'opening the overview preserves minimized state');
        const card = overview.cards.find(candidate => candidate.window === windows[0]);
        const other = overview.cards.find(candidate => candidate.window === windows[1]);
        const [cardX, cardY] = card.button.get_transformed_position();
        const [otherX] = other.button.get_transformed_position();
        check(cardX + card.button.width <= otherX || otherX + other.button.width <= cardX,
            'two windows are displayed side by side');
        await this.capture('04-app-overview', dock);
        await move(cardX + card.button.width / 2, cardY + card.button.height / 2);
        click(true);
        await wait(60);
        click(false);
        await wait(650);
        check(!overview.open && !windows[0].minimized && global.display.focus_window === windows[0],
            'selecting the minimized preview dismisses the overview and restores and focuses the window');
        await tap(entry);
        await wait(300);
        check(overview.open, 'overview can reopen after a selection');
        const previousFocus = global.display.focus_window;
        await escape();
        check(!overview.open && global.display.focus_window === previousFocus,
            'Escape dismisses the overview without changing the focused window');

        ext.settings.set_string('multi-window-click', 'show-all');
        const unrelatedApp = Shell.AppSystem.get_default().lookup_app(UNPINNED_APP);
        unrelatedApp.activate();
        let unrelated;
        for (let i = 0; i < 30 && !unrelated; i++) {
            await wait(100);
            unrelated = ext.model.appWindows(unrelatedApp)[0];
        }
        check(!!unrelated, 'unrelated window opened for multi-window stacking test');
        await wait(500);
        Main.activateWindow(windows[0]);
        await wait(100);
        Main.activateWindow(windows[1]);
        await wait(100);
        Main.activateWindow(unrelated);
        await wait(100);
        windows[0].minimize();
        windows[1].minimize();
        await wait(650);
        check(windows.every(window => window.minimized), 'both app windows are minimized before show-all');
        await tap(entry);
        await wait(100);
        check(windows.every(window => ext.effects.active.get(window.get_compositor_private())?.operation === 'unminimize'),
            'show-all starts both dock restore animations');
        await wait(650);
        check(windows.every(window => !window.minimized && window.get_compositor_private().mapped),
            'show-all restores both windows');
        const stacking = global.display.sort_windows_by_stacking([unrelated, ...windows]);
        check(stacking[0] === unrelated && stacking.at(-1) === windows[1] && global.display.focus_window === windows[1],
            'show-all raises both windows above an unrelated window with MRU focused on top');
        check(!dock.menu.open, 'show-all does not open a preview popup');
        unrelated.delete(global.get_current_time());
        await wait(600);

        ext.settings.set_string('multi-window-click', 'cycle');
        await tap(entry);
        await wait(300);
        check(global.display.focus_window === windows[0] && !dock.menu.open,
            'changing to cycle mode immediately advances the focused app window');

        ext.settings.set_string('multi-window-click', 'previews');
        await tap(entry);
        await wait(300);
        check(dock.menu.open, 'multi-window preview menu opens from left click');
        await this.capture('04-window-previews', dock);
        await escape();
        check(!dock.menu.open, 'Escape dismisses preview menu');
        ext.settings.reset('multi-window-click');
        await tap(entry, 3);
        await wait(300);
        check(dock.menu.open, 'application context menu opens from right click');
        await this.capture('05-context-menu', dock);
        await escape();
        check(!dock.menu.open, 'Escape dismisses context menu');
        Main.activateWindow(windows[0]);
        await move(dock.monitor.x + 10, dock.monitor.y + 100);
        await wait(500);
        ext.settings.set_string('animation', 'genie');
        windows[0].minimize();
        for (let i = 0; i < 10 && !ext.effects.active.size; i++)
            await wait(25);
        check(ext.effects.active.size === 1, 'Genie minimize effect is active');
        await wait(160);
        await this.capture('05b-genie-in-motion', dock);
        await wait(500);
        check(windows[0].minimized && ext.effects.active.size === 0, 'Genie minimize completes');
        const thumbnailDock = ext.docks.find(d => d.entries.has(`window:${windows[0].get_stable_sequence()}`));
        check(!!thumbnailDock, 'minimized thumbnail created');
        await this.capture('06-minimized-thumbnail', dock);
        const thumbnail = thumbnailDock.entries.get(`window:${windows[0].get_stable_sequence()}`);
        await tap(thumbnail);
        for (let i = 0; i < 10 && !ext.effects.active.size; i++)
            await wait(25);
        check(ext.effects.active.size === 1, 'Genie reverse effect is active');
        await wait(500);
        check(!windows[0].minimized && ext.effects.active.size === 0, 'Genie restore completes');
        await move(dock.monitor.x + 10, dock.monitor.y + 100);
        await this.testAnimationModes(ext, dock, windows[0]);
        await move(dock.monitor.x + 10, dock.monitor.y + 100);
        ext.settings.set_string('visibility', 'dodge');
        Main.activateWindow(windows[0]);
        await wait(300);
        windows[0].move_resize_frame(true, dock.monitor.x + Math.round(dock.monitor.width / 2) - 200,
            dock.monitor.y + dock.monitor.height - 300, 400, 300);
        await wait(1300);
        check(dock.slide.value > dock.height, 'dodge mode hides for an overlapping active window');
        windows[0].move_frame(true, dock.monitor.x + 80, dock.monitor.y + 100);
        await wait(700);
        check(dock.slide.value < 2, 'dodge mode shows for a non-overlapping window');
        ext.settings.set_string('visibility', 'auto');
        await wait(850);
        check(dock.slide.value > dock.height, 'auto-hide slides dock offscreen');
        check(!dock.strut, 'auto-hide releases reserved space');
        await move(dock.monitor.x + dock.monitor.width / 2, dock.monitor.y + dock.monitor.height - 1);
        await wait(400);
        check(dock.slide.value < 15, 'bottom edge reveals dock');
        windows[0].make_fullscreen();
        await wait(500);
        check(ext.docks.some(d => !d.content.visible), 'fullscreen suppresses dock');
        windows[0].unmake_fullscreen();
        await wait(500);
        check(ext.docks.every(d => d.content.visible), 'dock returns after fullscreen');
        await this.capture('07-edge-reveal', dock);
        // Single-window click behavior uses the same physical mouse path.
        ext.settings.set_string('visibility', 'always');
        Main.activateWindow(windows[1]);
        await wait(300);
        keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Alt_L, Clutter.KeyState.PRESSED);
        keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_F4, Clutter.KeyState.PRESSED);
        keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_F4, Clutter.KeyState.RELEASED);
        keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Alt_L, Clutter.KeyState.RELEASED);
        await wait(600);
        check(ext.model.appWindows(app).length === 1, 'Alt+F4 closes the selected test window');
        const lastWindow = ext.model.appWindows(app)[0];
        Main.activateWindow(lastWindow);
        await wait(300);
        await tap(entry);
        await wait(500);
        check(lastWindow.minimized, 'clicking focused single-window app minimizes it');
        await tap(entry);
        await wait(500);
        check(!lastWindow.minimized && global.display.focus_window === lastWindow,
            'clicking single-window app restores and focuses it');
        await this.capture('08-single-window', dock);
        ext.settings.set_string('animation', 'fold');
        lastWindow.minimize();
        await this.animationFor(ext, lastWindow, 'fold', false);
        lastWindow.delete(global.get_current_time());
        await wait(850);
        check(ext.model.appWindows(app).length === 0 && !ext.effects.active.size,
            'window destruction during animation releases the active effect');
        await this.testDockAnchors(ext, dock, tap, move);
        check(Main.extensionManager.openExtensionPrefs(ID, '', {}), 'preferences launch requested');
        let prefsWindow = null;
        for (let i = 0; i < 20 && !prefsWindow; i++) {
            await wait(250);
            prefsWindow = global.get_window_actors().map(actor => actor.meta_window)
                .find(window => window.get_title()?.includes('Floating Dock'));
        }
        check(!!prefsWindow, 'GTK4/Adwaita preferences window opened');
        await wait(500);
        const prefsDock = ext.docks.find(d => d.monitor.index === prefsWindow.get_monitor()) ?? dock;
        await this.capture('09-preferences', prefsDock);
        // The SpinRow buttons are 85 and 125 pixels from the right edge of
        // the fixed-width GNOME preferences window in the captured layout.
        const prefsRect = prefsWindow.get_frame_rect();
        const priorSize = ext.settings.get_int('icon-size');
        await move(prefsRect.x + prefsRect.width - 85, prefsRect.y + 137);
        click(true);
        await wait(60);
        click(false);
        await wait(350);
        check(ext.settings.get_int('icon-size') === priorSize + 2 && prefsDock.size === priorSize + 2,
            'clicking Preferences plus button changes the dock size live');
        await move(prefsRect.x + prefsRect.width - 125, prefsRect.y + 137);
        click(true);
        await wait(60);
        click(false);
        await wait(350);
        check(ext.settings.get_int('icon-size') === priorSize, 'clicking Preferences minus restores the size');
        // Select the animation through the actual Adwaita ComboRow.
        await move(prefsRect.x + prefsRect.width - 76, prefsRect.y + 475);
        click(true);
        await wait(60);
        click(false);
        await wait(300);
        await this.capture('animation-preferences-choices', prefsDock);
        // The upward-opening popover places Spring Zoom 81 pixels above
        // the combo button in the fixed-size preferences layout.
        await move(prefsRect.x + prefsRect.width - 96, prefsRect.y + 394);
        click(true);
        await wait(60);
        click(false);
        await wait(300);
        check(ext.settings.get_string('animation') === 'spring-zoom', 'Preferences selects the new Spring Zoom mode');
        prefsWindow.delete(global.get_current_time());
        await wait(500);
        await this.testTrash(dock, tap, move, click, escape);
        // The driver is loaded before Floating Dock, so it remains active
        // while the compositor disables and re-enables Floating Dock.
        app.activate();
        let lifecycleWindow;
        for (let i = 0; i < 30 && !lifecycleWindow; i++) {
            await wait(150);
            const windows = ext.model.appWindows(app);
            if (windows.length === 2 && !ext.effects.active.size && !ext.effects.pending.size)
                lifecycleWindow = windows.find(window => window === global.display.focus_window) ?? windows[0];
        }
        check(!!lifecycleWindow, 'test window opened for disable during animation');
        await this.mappedWindow(lifecycleWindow);
        ext.settings.set_string('animation', 'genie');
        lifecycleWindow.minimize();
        const activeEffect = await this.animationFor(ext, lifecycleWindow, 'genie', false);
        const effects = ext.effects;
        Main.extensionManager.disableExtension(ID);
        await wait(500);
        check(!effects.active.size && !effects.blocked.length &&
            !activeEffect.actor.get_effects().includes(activeEffect.effect), 'disable completes the active animation and restores native handlers');
        lifecycleWindow.unminimize();
        await wait(450);
        check(!lifecycleWindow.minimized && activeEffect.actor.opacity === 255 &&
            activeEffect.actor.scale_x === 1 && activeEffect.actor.scale_y === 1,
            'window restores through native Shell after extension disable');
        Main.extensionManager.enableExtension(ID);
        await wait(600);
        check(!!ext.effects && ext.effects.blocked.length === 4, 'extension re-enables after interrupted animation');
        console.log('DOCK TEST COMPLETE');
    }

    disable() {}
}
