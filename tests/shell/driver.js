import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const ID = 'floating-dock@francesco2013.github.io';
const APP = 'org.example.FloatingDockTest.desktop';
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
        await wait(100);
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
        Main.activateWindow(windows[0]);
        await wait(600);
        ext.settings.set_string('animation', 'scale');
        for (let i = 0; i < 20 && (!windows[0].get_compositor_private()?.mapped ||
            global.display.focus_window !== windows[0]); i++)
            await wait(50);
        check(windows[0].get_compositor_private()?.mapped && global.display.focus_window === windows[0],
            'restored window is mapped and focused before the next animation');
        windows[0].minimize();
        for (let i = 0; i < 10 && !ext.effects.active.size; i++)
            await wait(20);
        check(ext.effects.active.size === 1, 'Scale minimize effect is active');
        await wait(350);
        windows[0].unminimize();
        await wait(450);
        check(!windows[0].minimized && ext.effects.active.size === 0, 'Scale restore completes');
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
        lastWindow.delete(global.get_current_time());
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
        prefsWindow.delete(global.get_current_time());
        await wait(500);
        await this.testTrash(dock, tap, move, click, escape);
        console.log('DOCK TEST COMPLETE');
    }

    disable() {}
}
