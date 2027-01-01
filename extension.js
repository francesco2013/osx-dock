import Mtk from 'gi://Mtk';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import {AppModel} from './lib/apps.js';
import {Dock} from './lib/dock.js';
import {Connections} from './lib/lifetime.js';
import {WindowEffects} from './lib/windowEffects.js';
import {Icon3DCache} from './lib/icon3dCache.js';

export default class FloatingDockExtension extends Extension {
    enable() {
        const stock = Main.extensionManager.lookup('ubuntu-dock@ubuntu.com');
        if (stock?.state === ExtensionState.ACTIVE)
            throw new Error('Disable Ubuntu Dock before enabling Floating Dock (install.sh --enable does this automatically).');
        this.settings = this.getSettings();
        this.connections = new Connections();
        this.docks = [];
        this.iconGeometries = new Map();
        try {
            this.model = new AppModel(() => {
                for (const dock of this.docks)
                    dock.refresh();
            });
            this.icon3d = new Icon3DCache();
            this.rebuild();
            this.connections.connect(Main.layoutManager, 'monitors-changed', () => this.rebuild());
            this.connections.connect(St.ThemeContext.get_for_stage(global.stage), 'notify::scale-factor', () => this.rebuild());
            this.connections.connect(this.settings, 'changed::all-monitors', () => this.rebuild());
            this.hideDash();
            this.connections.connect(global, 'shutdown', () => this.disable(true));
            this.effects = new WindowEffects(this.settings, (window, operation) => this.target(window, operation),
                (window, state) => this.model.setWindowAnimation(window, state));
        } catch (error) {
            this.disable();
            throw error;
        }
    }

    hideDash() {
        const dash = Main.overview.dash;
        if (!dash)
            return;
        this.dash = dash;
        this.dashWasVisible = dash.visible;
        this.dashNaturalHeightSet = dash.natural_height_set;
        this.dashNaturalHeight = dash.natural_height;
        this.dashMinHeightSet = dash.min_height_set;
        this.dashMinHeight = dash.min_height;
        this.dashMaxHeight = dash._maxHeight;
        dash.hide();
        this.updateDashHeight();
        this.dashConnections = new Connections();
        this.dashConnections.connect(dash, 'notify::visible', () => {
            if (dash.visible)
                dash.hide();
        });
        this.dashConnections.connect(dash, 'destroy', () => {
            this.dashConnections.destroy();
            this.dash = null;
        });
    }

    rebuild() {
        for (const dock of this.docks)
            dock.destroy();
        this.docks.length = 0;
        const monitors = this.settings.get_boolean('all-monitors') ? Main.layoutManager.monitors :
            [Main.layoutManager.primaryMonitor].filter(Boolean);
        for (const monitor of monitors)
            this.docks.push(new Dock(monitor, this.settings, this.model, () => this.updateDashHeight(), this.icon3d));
        this.updateDashHeight();
    }

    updateDashHeight() {
        if (!this.dash)
            return;
        const primary = this.docks.find(dock => dock.monitor.index === Main.layoutManager.primaryIndex);
        const height = primary?.overviewHeight ?? 1;
        if (height !== this.dashReservedHeight) {
            // The overview's native layout still measures its hidden dash.
            // Reserve enough room for the visible dock's magnified icons.
            this.dash.set_height(height);
            this.dashReservedHeight = height;
        }
    }

    target(window, operation) {
        const app = this.model.appForWindow(window);
        if (!app)
            return null;
        let monitor = window.get_monitor();
        if (monitor < 0) {
            const rect = window.get_buffer_rect();
            monitor = Main.layoutManager.findMonitorForPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.index;
        }
        const dock = this.docks.find(candidate => candidate.monitor.index === monitor) ?? this.docks[0];
        const target = dock?.iconRect(app, window, operation === 'unminimize');
        if (!target)
            return null;
        // A closing window may already be unmanaged. Only minimize/restore
        // needs to publish Mutter's icon geometry for native fallbacks.
        if (operation === 'map' || operation === 'destroy')
            return target;
        if (!this.iconGeometries.has(window)) {
            const [hadGeometry, geometry] = window.get_icon_geometry();
            const id = window.connect('unmanaged', () => {
                window.disconnect(id);
                this.iconGeometries.delete(window);
            });
            this.iconGeometries.set(window, {geometry: hadGeometry ? geometry : null, id});
        }
        window.set_icon_geometry(new Mtk.Rectangle({x: Math.round(target.x), y: Math.round(target.y),
            width: Math.max(1, Math.round(target.width)), height: Math.max(1, Math.round(target.height))}));
        return target;
    }

    disable(shutdown = false) {
        this.effects?.destroy(shutdown);
        this.effects = null;
        this.connections?.destroy();
        this.connections = null;
        this.dashConnections?.destroy();
        this.dashConnections = null;
        for (const dock of this.docks ?? [])
            dock.destroy(shutdown);
        this.docks = [];
        this.model?.destroy();
        this.model = null;
        this.icon3d?.destroy();
        this.icon3d = null;
        for (const [window, {geometry, id}] of this.iconGeometries ?? []) {
            window.disconnect(id);
            if (!shutdown)
                window.set_icon_geometry(geometry);
        }
        this.iconGeometries?.clear();
        this.iconGeometries = null;
        if (this.dash && !shutdown) {
            this.dash.set_height(-1);
            this.dash.natural_height = this.dashNaturalHeight;
            this.dash.natural_height_set = this.dashNaturalHeightSet;
            this.dash.min_height = this.dashMinHeight;
            this.dash.min_height_set = this.dashMinHeightSet;
            this.dash._maxHeight = this.dashMaxHeight;
            this.dash.visible = this.dashWasVisible;
        }
        this.dash = null;
        this.dashReservedHeight = null;
        this.settings = null;
    }
}
