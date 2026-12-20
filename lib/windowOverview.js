import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import {overviewLayout, previewBufferGeometry} from './overviewLayout.js';
import {Connections} from './lifetime.js';

const HOVER_SCALE = 1.04;
const HOVER_DURATION_MS = 180;
const CLOSE_BUTTON_SIZE = 34;

export class WindowOverview {
    constructor(dock) {
        this.dock = dock;
        this.root = null;
        this.grab = null;
        this.cards = [];
        this.windowConnections = new Connections();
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
            if (picked && this.cards.some(card => card.container.contains(picked)))
                return Clutter.EVENT_PROPAGATE;
            this.close();
            return Clutter.EVENT_STOP;
        });
        root.connect('key-press-event', (_actor, event) => this.keyPress(event));
        root.connect('destroy', () => {
            if (this.root !== root)
                return;
            this.windowConnections.destroy();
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
        const focused = this.cards.find(card => card.button.has_key_focus())?.window ?? null;
        this.windowConnections.destroy();
        this.canvas.destroy_all_children();
        this.cards = [];
        const {monitor} = this.dock;
        const margin = Math.min(40, monitor.width * 0.04);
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
            const container = new St.Widget({layout_manager: new Clutter.FixedLayout(), clip_to_allocation: false});
            container.set_position(x, y);
            container.set_size(width, height + captionHeight);
            container.set_pivot_point(0.5, 0.5);

            const button = new St.Button({reactive: true, can_focus: true, track_hover: true,
                style_class: 'floating-dock-overview-card', accessible_name: title});
            const content = new St.Widget({layout_manager: new Clutter.FixedLayout()});
            content.set_size(width, height + captionHeight);
            button.set_child(content);
            button.set_position(0, 0);
            button.set_size(width, height + captionHeight);

            const frame = new St.Widget({layout_manager: new Clutter.FixedLayout(), clip_to_allocation: true,
                style_class: 'floating-dock-overview-frame'});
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
            const label = new St.Label({text: title, style_class: 'floating-dock-overview-title',
                y_align: Clutter.ActorAlign.CENTER, clip_to_allocation: true});
            label.clutter_text.set_ellipsize(Pango.EllipsizeMode.END);
            label.set_size(width, captionHeight);
            label.set_position(0, height);
            content.add_child(label);
            container.add_child(button);

            const canClose = typeof window.can_close === 'function' ? window.can_close() : true;
            let closeButton = null;
            if (canClose) {
                closeButton = new St.Button({reactive: true, can_focus: false, track_hover: true,
                    style_class: 'floating-dock-overview-close', accessible_name: `Close ${title}`});
                closeButton.set_child(new St.Icon({icon_name: 'window-close-symbolic',
                    style_class: 'floating-dock-overview-close-icon'}));
                closeButton.set_size(CLOSE_BUTTON_SIZE, CLOSE_BUTTON_SIZE);
                closeButton.set_position(Math.round(width - CLOSE_BUTTON_SIZE / 2),
                    Math.round(-CLOSE_BUTTON_SIZE / 2));
                closeButton.opacity = 0;
                closeButton.connect('clicked', () => this.closeWindow(window));
                container.add_child(closeButton);
            }

            const card = {window, container, button, closeButton, label, active: false};
            button.connect('clicked', () => this.select(window));
            button.connect('notify::hover', () => this.updateCard(card));
            button.connect('key-focus-in', () => this.updateCard(card));
            button.connect('key-focus-out', () => this.updateCard(card));
            closeButton?.connect('notify::hover', () => this.updateCard(card));
            this.windowConnections.connect(window, 'unmanaged', () => this.refresh(window));

            this.canvas.add_child(container);
            this.cards.push(card);
        });
        const focusedCard = focused ? this.cards.find(card => card.window === focused) : null;
        if (focusedCard)
            focusedCard.button.grab_key_focus();
        else
            this.root?.grab_key_focus();
    }

    updateCard(card) {
        if (!this.open || !this.canvas)
            return;
        const active = card.button.hover || Boolean(card.closeButton?.hover) || card.button.has_key_focus();
        if (card.active === active)
            return;
        card.active = active;
        if (active)
            this.canvas.set_child_above_sibling(card.container, null);
        const scale = active ? HOVER_SCALE : 1;
        const closeOpacity = active ? 255 : 0;
        const animate = St.Settings.get().enable_animations;
        card.container.remove_transition('scale-x');
        card.container.remove_transition('scale-y');
        card.closeButton?.remove_transition('opacity');
        if (animate) {
            card.container.ease({
                scale_x: scale,
                scale_y: scale,
                duration: HOVER_DURATION_MS,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
            card.closeButton?.ease({
                opacity: closeOpacity,
                duration: HOVER_DURATION_MS,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
        } else {
            card.container.set_scale(scale, scale);
            if (card.closeButton)
                card.closeButton.opacity = closeOpacity;
        }
    }

    closeWindow(window) {
        if (!this.open)
            return;
        if (!this.dock.model.appWindows(this.app).includes(window))
            return;
        window.delete(global.get_current_time());
    }

    refresh(excluding = null) {
        if (!this.open)
            return;
        const windows = this.dock.model.appWindows(this.app).filter(window => window !== excluding);
        if (windows.length === 0 || this.dock.settings.get_string('multi-window-click') !== 'overview') {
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
                if (card.closeButton)
                    card.closeButton.accessible_name = `Close ${title}`;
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
        if (!this.cards.length)
            return Clutter.EVENT_PROPAGATE;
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
        let next;
        if (focused < 0)
            next = delta < 0 ? this.cards.length - 1 : 0;
        else
            next = (focused + delta + this.cards.length) % this.cards.length;
        this.cards[next].button.grab_key_focus();
        return Clutter.EVENT_STOP;
    }

    close() {
        if (!this.open)
            return;
        const root = this.root;
        this.root = null;
        this.windowConnections.destroy();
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
