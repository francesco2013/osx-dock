import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import {overviewLayout, previewBufferGeometry} from './overviewLayout.js';
import {Connections} from './lifetime.js';

export class WindowOverview {
    constructor(dock) {
        this.dock = dock;
        this.root = null;
        this.grab = null;
        this.cards = [];
        this.connections = new Connections();
        this.connections.connect(Main.overview, 'showing', () => this.close());
        this.connections.connect(Main.layoutManager, 'system-modal-opened', () => this.close());
        this.connections.connect(global.workspace_manager, 'active-workspace-changed', () => this.close());
        this.connections.connect(Main.sessionMode, 'updated', () => {
            if (Main.sessionMode.isLocked)
                this.close();
        });
    }

    get open() {
        return this.root !== null;
    }

    show(app, windows) {
        this.close();
        if (windows.length < 2)
            return false;
        try {
            this.build(app, windows);
            return true;
        } catch (error) {
            this.close();
            console.error(`Floating Dock window overview: ${error.message}`);
            return false;
        }
    }

    build(app, windows) {
        const {monitor} = this.dock;
        this.app = app;
        const root = new St.Widget({reactive: true, can_focus: true, clip_to_allocation: true,
            layout_manager: new Clutter.FixedLayout(), accessible_name: `${app.get_name()} windows`});
        this.root = root;
        root.set_position(monitor.x, monitor.y);
        root.set_size(monitor.width, monitor.height);
        const background = new St.Widget({layout_manager: new Clutter.BinLayout()});
        background.set_size(monitor.width, monitor.height);
        root.add_child(background);
        this.background = new Background.BackgroundManager({container: background, monitorIndex: monitor.index,
            controlPosition: false, useContentSize: false});
        const shade = new St.Widget({style_class: 'floating-dock-overview-shade'});
        shade.set_size(monitor.width, monitor.height);
        root.add_child(shade);
        const heading = new St.Label({text: app.get_name(), style_class: 'floating-dock-overview-heading'});
        heading.set_size(monitor.width, 36);
        heading.set_position(0, 20);
        root.add_child(heading);
        this.canvas = new St.Widget({layout_manager: new Clutter.FixedLayout()});
        this.canvas.set_size(monitor.width, monitor.height);
        root.add_child(this.canvas);

        root.connect('button-press-event', (_actor, event) => {
            const [x, y] = event.get_coords();
            const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
            if (picked && this.cards.some(card => card.button.contains(picked)))
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        });
        root.connect('key-press-event', (_actor, event) => this.keyPress(event));
        root.connect('destroy', () => {
            if (this.root !== root)
                return;
            this.root = null;
            this.grab = null;
            this.cards = [];
            this.canvas = null;
            this.app = null;
            this.background?.destroy();
            this.background = null;
        });
        Main.uiGroup.add_child(root);
        Main.uiGroup.set_child_below_sibling(root, this.dock.root);
        this.grab = Main.pushModal(root);
        this.render(windows);
        if (St.Settings.get().enable_animations) {
            root.opacity = 0;
            root.ease({opacity: 255, duration: 160, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
    }

    render(windows) {
        const focused = this.cards.find(card => card.button.has_key_focus())?.window;
        this.canvas.destroy_all_children();
        this.cards = [];
        const {monitor} = this.dock;
        const margin = Math.min(36, monitor.width * 0.04);
        const top = 72;
        const bottom = this.dock.overviewHeight + 20;
        const sources = windows.map(window => window.get_compositor_private());
        const sizes = windows.map(window => window.get_frame_rect());
        const {columns, items} = overviewLayout(sizes, {x: margin, y: top,
            width: monitor.width - 2 * margin, height: Math.max(1, monitor.height - top - bottom)});
        this.columns = columns;
        windows.forEach((window, index) => {
            const {x, y, width, height, captionHeight} = items[index];
            const title = window.get_title() || this.app.get_name();
            const button = new St.Button({reactive: true, can_focus: true, track_hover: true,
                style_class: 'floating-dock-overview-card', accessible_name: title});
            const content = new St.Widget({layout_manager: new Clutter.FixedLayout()});
            content.set_size(width, height + captionHeight);
            button.set_child(content);
            button.set_position(x, y);
            button.set_size(width, height + captionHeight);
            const frame = new St.Widget({layout_manager: new Clutter.FixedLayout(), clip_to_allocation: true});
            frame.set_size(width, height);
            content.add_child(frame);
            const source = sources[index];
            if (source?.get_texture()) {
                const geometry = previewBufferGeometry(sizes[index], window.get_buffer_rect(), width, height);
                const clone = new Clutter.Clone({source, ...geometry});
                frame.add_child(clone);
            } else {
                frame.add_style_class_name('floating-dock-overview-fallback');
                const iconSize = Math.max(1, Math.floor(Math.min(96, width, height)));
                const icon = this.app.create_icon_texture(iconSize);
                icon.set_size(iconSize, iconSize);
                icon.set_position((width - iconSize) / 2, (height - iconSize) / 2);
                frame.add_child(icon);
            }
            const outline = new St.Widget({style_class: 'floating-dock-overview-outline', reactive: false});
            outline.set_size(width, height);
            content.add_child(outline);
            const label = new St.Label({text: title, style_class: 'floating-dock-overview-title',
                y_align: Clutter.ActorAlign.CENTER, clip_to_allocation: true});
            label.clutter_text.set_ellipsize(Pango.EllipsizeMode.END);
            label.set_size(width, captionHeight);
            label.set_position(0, height);
            content.add_child(label);
            button.connect('clicked', () => this.select(window));
            this.canvas.add_child(button);
            this.cards.push({window, button, label});
        });
        (this.cards.find(card => card.window === focused) ?? this.cards[0])?.button.grab_key_focus();
    }

    refresh() {
        if (!this.open)
            return;
        const windows = this.dock.model.appWindows(this.app);
        if (windows.length < 2 || this.dock.settings.get_string('multi-window-click') !== 'overview') {
            this.close();
            return;
        }
        if (windows.length !== this.cards.length || windows.some(window => !this.cards.some(card => card.window === window))) {
            this.render(windows);
            return;
        }
        for (const card of this.cards) {
            const title = card.window.get_title() || this.app.get_name();
            if (card.label.text !== title) {
                card.label.text = title;
                card.button.accessible_name = title;
            }
        }
    }

    select(window) {
        const available = this.dock.model.appWindows(this.app).includes(window);
        this.close();
        if (available)
            Main.activateWindow(window);
    }

    keyPress(event) {
        const symbol = event.get_key_symbol();
        if (symbol === Clutter.KEY_Escape) {
            this.close();
            return Clutter.EVENT_STOP;
        }
        const focused = this.cards.findIndex(card => card.button.has_key_focus());
        let delta;
        switch (symbol) {
        case Clutter.KEY_Tab:
            delta = event.get_state() & Clutter.ModifierType.SHIFT_MASK ? -1 : 1;
            break;
        case Clutter.KEY_ISO_Left_Tab:
        case Clutter.KEY_Left:
            delta = -1;
            break;
        case Clutter.KEY_Right:
            delta = 1;
            break;
        case Clutter.KEY_Up:
            delta = -this.columns;
            break;
        case Clutter.KEY_Down:
            delta = this.columns;
            break;
        default:
            return Clutter.EVENT_PROPAGATE;
        }
        const next = (Math.max(0, focused) + delta + this.cards.length) % this.cards.length;
        this.cards[next].button.grab_key_focus();
        return Clutter.EVENT_STOP;
    }

    close() {
        if (!this.open)
            return;
        const root = this.root;
        this.root = null;
        if (this.grab)
            Main.popModal(this.grab);
        this.grab = null;
        this.background?.destroy();
        this.background = null;
        root.destroy();
        this.canvas = null;
        this.cards = [];
        this.app = null;
    }

    destroy() {
        this.close();
        this.connections.destroy();
    }
}
