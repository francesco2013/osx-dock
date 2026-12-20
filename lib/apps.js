import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as AppFavorites from 'resource:///org/gnome/shell/ui/appFavorites.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Connections} from './lifetime.js';

export class AppModel {
    constructor(changed) {
        this.changed = changed;
        this.system = Shell.AppSystem.get_default();
        this.favorites = AppFavorites.getAppFavorites();
        this.tracker = Shell.WindowTracker.get_default();
        this.connections = new Connections();
        this.windows = new Map();
        this.windowApps = new WeakMap();
        this.windowActor = new WeakMap();
        this.windowActors = new Map();
        this.windowAnimations = new Map();
        this.animationApps = new Map();
        this.mappedWindows = new WeakSet();
        this.launches = new Map();
        this.showAppsFromDesktop = false;
        this.pending = 0;
        for (const [object, signal] of [
            [this.system, 'app-state-changed'], [this.system, 'installed-changed'],
            [this.favorites, 'changed'], [this.tracker, 'notify::focus-app'],
            [global.display, 'notify::focus-window'], [global.workspace_manager, 'active-workspace-changed'],
        ])
            this.connections.connect(object, signal, () => this.queue());
        this.connections.connect(global.display, 'window-created', (_display, window) => {
            this.watch(window);
            this.queue();
        });
        this.connections.connect(global.window_manager, 'map', (_manager, actor) => {
            this.mappedWindows.add(actor.meta_window);
            this.appForWindow(actor.meta_window);
            this.watchActor(actor);
            this.queue();
        });
        this.connections.connect(Main.overview, 'hidden', () => {
            this.showAppsFromDesktop = false;
        });
        for (const actor of global.get_window_actors()) {
            this.watch(actor.meta_window);
            this.watchActor(actor);
        }
        this.trash = Gio.File.new_for_uri('trash:///');
        this.trashFull = null;
        this.trashQuery = 0;
        this.emptyingTrash = false;
        this.trashCancel = new Gio.Cancellable();
        try {
            this.trashMonitor = this.trash.monitor_directory(Gio.FileMonitorFlags.NONE, this.trashCancel);
            this.connections.connect(this.trashMonitor, 'changed', () => this.checkTrash());
        } catch (_error) {
            // Some sessions have no GVfs trash backend.
        }
        this.checkTrash();
    }

    checkTrash() {
        const query = ++this.trashQuery;
        this.trash.query_info_async('trash::item-count', Gio.FileQueryInfoFlags.NONE,
            GLib.PRIORITY_DEFAULT, this.trashCancel, (file, result) => {
                if (this.trashCancel.is_cancelled() || query !== this.trashQuery)
                    return;
                let full = null;
                try {
                    const info = file.query_info_finish(result);
                    full = info.has_attribute('trash::item-count') ?
                        info.get_attribute_uint32('trash::item-count') > 0 : null;
                } catch (_error) {
                    // The trash icon remains available even without a count.
                }
                if (full !== this.trashFull) {
                    this.trashFull = full;
                    this.queue();
                }
            });
    }

    emptyTrash() {
        if (this.emptyingTrash || this.trashFull === false)
            return;
        this.emptyingTrash = true;
        const platformData = {
            'parent-handle': new GLib.Variant('s', ''),
            timestamp: new GLib.Variant('u', global.get_current_time()),
            'window-position': new GLib.Variant('s', 'center'),
        };
        // Let Nautilus handle confirmation and the filesystem trash operation.
        Gio.DBus.session.call('org.gnome.Nautilus', '/org/gnome/Nautilus/FileOperations2',
            'org.gnome.Nautilus.FileOperations2', 'EmptyTrash',
            new GLib.Variant('(ba{sv})', [true, platformData]), null,
            Gio.DBusCallFlags.NONE, -1, this.trashCancel, (connection, result) => {
                try {
                    connection.call_finish(result);
                } catch (error) {
                    if (!this.trashCancel.is_cancelled())
                        Main.notifyError('Unable to empty Trash', error.message);
                } finally {
                    this.emptyingTrash = false;
                    if (!this.trashCancel.is_cancelled())
                        this.checkTrash();
                }
            });
    }

    watch(window) {
        if (this.windows.has(window))
            return;
        this.appForWindow(window);
        const connections = new Connections();
        this.windows.set(window, connections);
        for (const signal of ['notify::minimized', 'notify::skip-taskbar', 'notify::title', 'workspace-changed'])
            connections.connect(window, signal, () => this.queue());
        connections.connect(window, 'unmanaged', () => {
            connections.destroy();
            this.windows.delete(window);
            // A closing app must keep its icon until Mutter completes the
            // destroy effect, even if the window becomes unmanaged first.
            const actor = this.windowActor.get(window);
            const app = this.windowApps.get(window);
            if (app && !window.skip_taskbar && this.windowActors.has(actor))
                this.animationApps.set(window, app);
            if (!this.animationApps.has(window))
                this.windowAnimations.delete(window);
            this.queue();
        });
    }

    watchActor(actor) {
        if (this.windowActors.has(actor))
            return;
        const connections = new Connections();
        const window = actor.meta_window;
        this.windowActor.set(window, actor);
        this.windowActors.set(actor, connections);
        connections.connect(actor, 'notify::mapped', () => this.queue());
        connections.connect(actor, 'destroy', () => {
            connections.destroy();
            this.windowActors.delete(actor);
            this.windowActor.delete(window);
            this.windowAnimations.delete(window);
            this.animationApps.delete(window);
            this.queue();
        });
    }

    appForWindow(window) {
        const app = this.tracker.get_window_app(window);
        if (app)
            this.windowApps.set(window, app);
        return app ?? this.windowApps.get(window);
    }

    setWindowAnimation(window, state) {
        if (state) {
            // Acquiring an endpoint retains the app without hiding an
            // existing thumbnail before the restore chooses its origin.
            if (state !== 'targeting')
                this.windowAnimations.set(window, state);
            const app = this.appForWindow(window);
            if (app)
                this.animationApps.set(window, app);
        } else {
            this.windowAnimations.delete(window);
            this.animationApps.delete(window);
        }
        this.queue();
    }

    queue() {
        if (!this.pending) {
            this.pending = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this.pending = 0;
                this.changed();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    appWindows(app) {
        const windows = app.get_windows().filter(window => !window.skip_taskbar);
        for (const window of windows)
            this.windowApps.set(window, app);
        return windows;
    }

    items(thumbnails, monitor) {
        const pinned = this.favorites.getFavorites();
        const ids = new Set(pinned.map(app => app.get_id()));
        const running = [];
        for (const app of [...this.system.get_running(), ...this.animationApps.values()]) {
            if (!ids.has(app.get_id())) {
                running.push(app);
                ids.add(app.get_id());
            }
        }
        const apps = [...pinned, ...running];
        const entry = (app, favorite) => {
            const windowCount = this.appWindows(app).length;
            return {key: `app:${app.get_id()}`, app, favorite,
                label: app.get_name(), windowCount, running: windowCount > 0,
                focused: this.tracker.focus_app === app};
        };
        const result = pinned.map(app => entry(app, true));
        if (pinned.length)
            result.push({key: 'separator', separator: true});
        result.push(...running.map(app => entry(app, false)));
        if (thumbnails) {
            for (const app of apps) {
                for (const window of this.appWindows(app)) {
                    const animation = this.windowAnimations.get(window);
                    const restoring = animation === 'restore-thumbnail';
                    // A minimized window stays mapped until its transition
                    // finishes. Keep the dock layout stable during the effect.
                    const minimized = !animation && window.minimized && !window.get_compositor_private()?.mapped;
                    if ((restoring || minimized) && window.get_monitor() === monitor)
                        result.push({key: `window:${window.get_stable_sequence()}`, app, window,
                            restoring, label: window.get_title() || app.get_name()});
                }
            }
        }
        result.push({key: 'trash', label: 'Trash', trash: true, full: this.trashFull});
        result.push({key: 'show-apps', label: 'Show Applications', showApps: true});
        return result;
    }

    activate(item, showWindows, multiWindowClick = 'overview') {
        if (item.showApps) {
            const overview = Main.overview;
            const button = overview.dash.showAppsButton;
            if (!overview.visible || overview.closing) {
                this.showAppsFromDesktop = true;
                overview.showApps();
            } else if (button.checked) {
                if (this.showAppsFromDesktop)
                    overview.hide();
                else
                    button.checked = false;
                this.showAppsFromDesktop = false;
            } else {
                this.showAppsFromDesktop = false;
                button.checked = true;
            }
            return;
        }
        if (item.trash) {
            try {
                Gio.AppInfo.launch_default_for_uri('trash:///', global.create_app_launch_context(0, -1));
            } catch (error) {
                Main.notifyError('Unable to open Trash', error.message);
            }
            return;
        }
        if (item.window) {
            Main.activateWindow(item.window);
            return;
        }
        const {app} = item;
        const windows = this.appWindows(app);
        if (!windows.length) {
            this.launch(app);
        } else if (windows.length > 1) {
            switch (multiWindowClick) {
            case 'show-all':
                this.showAllWindows(windows);
                break;
            case 'cycle':
                this.cycle(app, 1);
                break;
            default:
                showWindows(windows);
            }
        } else if (global.display.focus_window === windows[0] && !windows[0].minimized) {
            windows[0].minimize();
        } else {
            Main.activateWindow(windows[0]);
        }
    }

    showAllWindows(windows) {
        const workspace = global.workspace_manager.get_active_workspace();
        const local = windows.filter(window => window.located_on_workspace(workspace));
        const ordered = local.length ? local : [...windows];
        const focused = global.display.focus_window;

        // Shell.App.get_windows() also prioritizes visible windows. Sort by
        // user time before restoring anything, so the MRU window is raised last.
        ordered.sort((a, b) => {
            const timeA = a.get_user_time();
            const timeB = b.get_user_time();
            if (timeA === timeB)
                return Number(a === focused) - Number(b === focused) ||
                    a.get_stable_sequence() - b.get_stable_sequence();
            return global.display.xserver_time_is_before(timeA, timeB) ? -1 : 1;
        });
        for (const window of ordered) {
            if (window.minimized)
                window.unminimize();
            window.raise();
        }
        Main.activateWindow(ordered.at(-1));
    }

    launch(app, newWindow = false) {
        const existing = new Set(this.appWindows(app));
        this.launches.set(app.get_id(), {start: GLib.get_monotonic_time() / 1e6, existing, settled: null});
        try {
            if (Main.overview.visible)
                Main.overview.hide();
            if (newWindow)
                app.open_new_window(-1);
            else
                app.activate();
        } catch (error) {
            this.launches.delete(app.get_id());
            Main.notifyError('Unable to launch application', error.message);
        }
    }

    launchState(app, now) {
        const launch = this.launches.get(app.get_id());
        if (!launch)
            return null;
        const elapsed = now - launch.start;
        const newWindows = this.appWindows(app).filter(window => !launch.existing.has(window));
        const mapped = newWindows.some(window => this.mappedWindows.has(window) ||
            window.mapped || window.get_compositor_private()?.mapped);
        const completed = !launch.existing.size && newWindows.length && app.get_state() === Shell.AppState.RUNNING;
        if ((mapped || completed || elapsed > 12) && launch.settled === null)
            launch.settled = now;
        const settle = launch.settled === null ? 1 : Math.max(0, 1 - (now - launch.settled) / 0.35);
        if (settle === 0) {
            this.launches.delete(app.get_id());
            return null;
        }
        return {elapsed, settle};
    }

    cycle(app, direction) {
        const windows = this.appWindows(app).sort((a, b) => a.get_stable_sequence() - b.get_stable_sequence());
        if (!windows.length)
            return;
        const focused = windows.indexOf(global.display.focus_window);
        const index = focused < 0 ? 0 : ((focused + direction) % windows.length + windows.length) % windows.length;
        Main.activateWindow(windows[index]);
    }

    destroy() {
        if (this.pending)
            GLib.source_remove(this.pending);
        this.trashCancel.cancel();
        this.trashMonitor?.cancel();
        this.connections.destroy();
        for (const connections of this.windows.values())
            connections.destroy();
        this.windows.clear();
        for (const connections of this.windowActors.values())
            connections.destroy();
        this.windowActors.clear();
        this.windowAnimations.clear();
        this.animationApps.clear();
        this.launches.clear();
    }
}
