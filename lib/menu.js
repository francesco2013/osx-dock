import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

export class DockMenu {
    constructor(dock) {
        this.dock = dock;
        this.manager = new PopupMenu.PopupMenuManager(dock.root);
        this.menu = null;
    }

    get open() {
        return this.menu?.isOpen ?? false;
    }

    show(entry, preview = false) {
        this.close();
        const {item, button} = entry;
        const app = item.app;
        if (!app && !item.trash)
            return;
        const menu = new PopupMenu.PopupMenu(button, 0.5, St.Side.BOTTOM);
        this.menu = menu;
        Main.uiGroup.add_child(menu.actor);
        menu.actor.add_style_class_name('floating-dock-menu');
        this.manager.addMenu(menu);
        if (item.trash) {
            const model = this.dock.model;
            menu.addAction('Open Trash', () => model.activate(item));
            const empty = menu.addAction('Empty Trash…', () => model.emptyTrash());
            empty.setSensitive(model.trashFull !== false && !model.emptyingTrash);
            menu.open();
            menu.actor.grab_key_focus();
            return;
        }
        const windows = item.window ? [item.window] : this.dock.model.appWindows(app);
        if (!preview) {
            if (app.can_open_new_window())
                menu.addAction('New Window', () => this.dock.model.launch(app, true));
            if (!app.is_window_backed()) {
                const favorites = this.dock.model.favorites;
                const id = app.get_id();
                const pinned = favorites.isFavorite(id);
                menu.addAction(pinned ? 'Remove from Dock' : 'Keep in Dock', () => {
                    if (pinned)
                        favorites.removeFavorite(id);
                    else
                        favorites.addFavorite(id);
                });
            }
            if (windows.length)
                menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        }
        for (const window of windows) {
            const row = new PopupMenu.PopupBaseMenuItem();
            const actor = window.get_compositor_private();
            if (preview && actor && !window.minimized) {
                const width = 112;
                const height = width * actor.height / Math.max(1, actor.width);
                row.add_child(new Clutter.Clone({source: actor, width, height}));
            }
            const label = new St.Label({text: window.get_title() || app.get_name(),
                y_align: Clutter.ActorAlign.CENTER});
            row.add_child(label);
            row.connect('activate', () => Main.activateWindow(window));
            menu.addMenuItem(row);
        }
        if (!preview && windows.length) {
            menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            menu.addAction(item.window ? 'Close Window' : 'Quit', () => {
                if (item.window)
                    item.window.delete(global.get_current_time());
                else
                    app.request_quit();
            });
        }
        menu.open();
        menu.actor.grab_key_focus();
    }

    close() {
        if (!this.menu)
            return;
        this.menu.close(BoxPointer.PopupAnimation.NONE);
        this.manager.removeMenu(this.menu);
        this.menu.destroy();
        this.menu = null;
    }

    destroy() {
        this.close();
    }
}
