import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const ID = 'floating-dock@francesco2013.github.io';
const APP = 'org.example.FloatingDockTest.desktop';
const UNPINNED_APP = 'org.example.FloatingDockUnpinnedTest.desktop';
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

    async capture(name, dock) {
        const path = GLib.build_filenamev([GLib.getenv('DOCK_TEST_WORK'), `${name}.png`]);
        const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.NONE, null);
        try {
            const shooter = new Shell.Screenshot();
            const {x, y, width, height} = dock.monitor;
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
    }

    async animationFor(ext, window, mode, reverse) {
        const actor = window.get_compositor_private();
        let animation;
        for (let i = 0; i < 16; i++) {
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
        const modes = ['scale', 'suck', 'ripple', 'fold', 'spring-zoom'];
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

        ext.settings.set_string('animation', 'system');
        await this.mappedWindow(window);
        window.minimize();
        await wait(350);
        check(window.minimized && !ext.effects.active.size, 'System default delegates minimize to GNOME');
        window.unminimize();
        await wait(350);
        check(!window.minimized && !ext.effects.active.size, 'System default delegates restore to GNOME');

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

    async testOpenClose(ext, dock, app) {
        // Launch an unpinned app and close its last window. This also covers
        // creating and retaining the dock icon across Shell app-state changes.
        const key = `app:${app.get_id()}`;
        check(!dock.entries.has(key), 'stopped unpinned app has no dock slot');
        for (const mode of ['genie', 'scale', 'suck', 'ripple', 'fold', 'spring-zoom']) {
            ext.settings.set_string('animation', mode);
            app.activate();
            let opening;
            for (let i = 0; i < 160 && !opening; i++) {
                opening = [...ext.effects.active.values()].find(effect => effect.operation === 'map' &&
                    effect.mode === mode && effect.window.get_title()?.startsWith('Dock test'));
                if (!opening)
                    await wait(15);
            }
            check(opening?.from === 1 && opening.to === 0 && opening.destination === dock.entries.get(key)?.destination,
                `${mode} opens a new window from its dock icon`);
            if (mode === 'genie') {
                await wait(120);
                await this.capture('animation-genie-open', dock);
            }
            await wait(650);
            const windows = ext.model.appWindows(app);
            check(windows.length === 2 && !ext.effects.active.size &&
                windows.every(window => window.get_compositor_private()?.mapped), `${mode} opens both windows completely`);
            if (mode === 'ripple') {
                const secondary = ext.docks.find(candidate => candidate !== dock);
                windows[1].move_to_monitor(secondary.monitor.index);
                await wait(400);
                check(windows[1].get_monitor() === secondary.monitor.index, 'unpinned app window moved to the secondary monitor');
            }
            for (const window of windows) {
                const actor = window.get_compositor_private();
                const targetDock = ext.docks.find(candidate => candidate.monitor.index === window.get_monitor());
                window.delete(global.get_current_time());
                let closing;
                for (let i = 0; i < 80 && !closing; i++) {
                    closing = ext.effects.active.get(actor);
                    if (!closing)
                        await wait(15);
                }
                check(closing?.operation === 'destroy' && closing.from === 0 && closing.to === 1 &&
                    closing.destination === targetDock?.entries.get(key)?.destination, `${mode} closes the window into its own monitor’s dock icon`);
                if (mode === 'genie') {
                    await wait(120);
                    await this.capture('animation-genie-close', dock);
                }
                await wait(550);
                check(!ext.effects.active.has(actor), `${mode} completes and releases the close effect`);
            }
            await wait(200);
            check(!ext.model.appWindows(app).length && !dock.entries.has(key) && !ext.model.animationApps.size,
                `${mode} removes the stopped app icon after closing the last window`);
        }
        ext.settings.set_string('animation', 'fold');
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

    async run() {
        await wait(1800);
        const ext = Main.extensionManager.lookup(ID).stateObj;
        check(ext.docks.length === 1, 'primary dock created');
        check(!Main.overview.dash.visible, 'system overview dash hidden');
        ext.settings.set_boolean('all-monitors', true);
        ext.settings.set_string('visibility', 'always');
        Main.overview.hide();
        await wait(700);
        check(ext.docks.length === 2, 'two monitor docks created');
        check(ext.docks.every(dock => !!dock.strut), 'always-show reserves edge space');
        const dock = ext.docks[0];
        ext.settings.set_int('icon-size', 64);
        await wait(100);
        check(dock.size === 64, 'icon-size preference updates live dock');
        ext.settings.set_int('icon-size', 56);
        await wait(150);
        const entry = dock.entries.get(`app:${APP}`);
        check(!!entry?.rect, 'native application button has measured geometry');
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

        await tap(entry);
        await wait(300);
        check(dock.menu.open, 'multi-window preview menu opens from left click');
        await this.capture('04-window-previews', dock);
        await escape();
        check(!dock.menu.open, 'Escape dismisses preview menu');
        await tap(entry, 3);
        await wait(300);
        check(dock.menu.open, 'application context menu opens from right click');
        await this.capture('05-context-menu', dock);
        await escape();
        check(!dock.menu.open, 'Escape dismisses context menu');
        const windows = ext.model.appWindows(app);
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
        await this.testOpenClose(ext, dock, Shell.AppSystem.get_default().lookup_app(UNPINNED_APP));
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
        for (let i = 0; i < 20 && !lifecycleWindow; i++) {
            await wait(150);
            lifecycleWindow = ext.model.appWindows(app)[0];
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
