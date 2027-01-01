import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {DockMenu} from './menu.js';
import {WindowOverview} from './windowOverview.js';
import {Intellihide} from './intellihide.js';
import {Connections} from './lifetime.js';
import {RoundedDockCorners} from './roundedBlur.js';
import {bounce, clamp, dockGeometry, spring} from './physics.js';
import {icon3DPhase, icon3DPose} from './icon3d.js';
import {icon3DCacheKey} from './icon3dCache.js';

const EDGE = 10;
const PADDING = 12;
const DOT_SPACE = 13;
const state = value => ({value, velocity: 0});
const clock = () => GLib.get_monotonic_time() / 1e6;
const redrawTarget = callback => callback();

function setPosition(actor, x, y) {
    if (actor.translation_x !== x)
        actor.translation_x = x;
    if (actor.translation_y !== y)
        actor.translation_y = y;
}

export class Dock {
    constructor(monitor, settings, model, layoutChanged, icon3d) {
        try {
            this.initialize(monitor, settings, model, layoutChanged, icon3d);
        } catch (error) {
            this.destroy();
            throw error;
        }
    }

    initialize(monitor, settings, model, layoutChanged, icon3d) {
        this.monitor = monitor;
        this.settings = settings;
        this.model = model;
        this.layoutChanged = layoutChanged;
        this.icon3d = icon3d;
        this.icon3dAlive = true;
        this.entries = new Map();
        this.recentThumbnails = new WeakMap();
        this.order = [];
        this.connections = new Connections();
        this.strength = state(0);
        this.slide = state(0);
        this.pointerX = state(monitor.width / 2);
        this.tooltipOpacity = state(0);
        this.drag = null;
        this.root = new St.Widget({name: 'floating-dock', reactive: false, clip_to_allocation: true});
        this.content = new St.Widget({reactive: false});
        this.root.add_child(this.content);
        this.glass = new St.Widget({style_class: 'floating-dock-glass', reactive: false});
        this.content.add_child(this.glass);
        this.tint = new St.Widget({style_class: 'floating-dock-tint', reactive: false});
        this.content.add_child(this.tint);
        // The first effect wraps the effects added after it.
        this.glass.add_effect(new RoundedDockCorners(this.tint));
        this.glass.add_effect(new Shell.BlurEffect({mode: Shell.BlurMode.BACKGROUND, radius: 32, brightness: 1.0}));
        this.tooltip = new St.Label({style_class: 'floating-dock-tooltip', opacity: 0, reactive: false});
        this.content.add_child(this.tooltip);
        Main.layoutManager.addTopChrome(this.root);
        this.hide = new Intellihide(monitor, settings);
        this.menu = new DockMenu(this);
        this.windowOverview = new WindowOverview(this);
        this.strut = null;
        this.interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this.connections.connect(this.interface, 'changed::color-scheme', () => this.updateTheme());
        this.connections.connect(this.interface, 'changed::icon-theme', () => this.refresh());
        this.connections.connect(this.settings, 'changed', () => this.refresh());
        this.updateTheme();
        this.refresh();
        this.lastFrame = clock();
        this.timeline = new Clutter.Timeline({actor: this.root, duration: 1000, repeat_count: -1});
        this.frameId = this.timeline.connect('new-frame', () => this.frame());
        this.root.connect('destroy', () => {
            this.rootDestroyed = true;
            this.stopTimeline();
        });
        this.timeline.start();
    }

    updateTheme() {
        const dark = this.interface.get_string('color-scheme') === 'prefer-dark';
        this.root[dark ? 'add_style_class_name' : 'remove_style_class_name']('dark');
    }

    refresh() {
        if (this.rootDestroyed)
            return;
        const items = this.model.items(this.settings.get_boolean('minimized-thumbnails'), this.monitor.index);
        const keys = new Set(items.map(item => item.key));
        if (this.drag && !keys.has(this.drag.entry.item.key))
            this.cancelDrag();
        for (const [key, entry] of this.entries) {
            if (!keys.has(key)) {
                const {window, restoring} = entry.item;
                if (window && !window.minimized && !restoring && entry.destination)
                    this.recentThumbnails.set(window, {destination: entry.destination, time: clock()});
                if (this.menu.menu?.sourceActor === entry.button)
                    this.menu.close();
                entry.button.destroy();
                entry.dot?.destroy();
                this.entries.delete(key);
            }
        }
        this.order = items.map(item => {
            let entry = this.entries.get(item.key);
            if (!entry) {
                entry = this.createEntry(item);
                this.entries.set(item.key, entry);
            }
            const previous = entry.item;
            entry.item = item;
            if (item.trash && previous.full !== item.full && !entry.icon3d)
                entry.icon.icon_name = item.full ? 'user-trash-full' : 'user-trash';
            if (!item.separator) {
                entry.button.accessible_name = item.label;
                entry.button.opacity = item.restoring ? 0 : 255;
                entry.button.reactive = !item.restoring;
                entry.button.can_focus = !item.restoring;
                this.styleEntry(entry);
                this.syncIcon3D(entry);
            }
            return entry;
        });
        const separators = items.filter(item => item.separator).length;
        const icons = items.length - separators;
        // Fit any number of apps to the monitor. Reserve a proportional gap
        // when there are more apps than comfortably fit at the configured size.
        this.size = Math.min(this.settings.get_int('icon-size'),
            (this.monitor.width - 2 * EDGE - 2 * PADDING) / (icons + (items.length - 1 + separators) * 0.15));
        this.gap = this.size * 0.15;
        this.peak = this.settings.get_double('magnification');
        this.radius = this.settings.get_int('spread');
        this.height = Math.ceil(this.size * (this.peak + 0.55) + DOT_SPACE + EDGE + 60);
        this.bottom = this.height - EDGE - DOT_SPACE;
        this.root.set_size(this.monitor.width, this.height);
        this.root.set_position(this.monitor.x, this.monitor.y + this.monitor.height - this.height);
        this.content.set_size(this.monitor.width, this.height);
        for (const entry of this.order)
            this.resizeEntry(entry);
        this.content.set_child_above_sibling(this.tooltip, null);
        this.updateStrut();
        this.layoutChanged();
        this.windowOverview.refresh();
    }

    get overviewHeight() {
        return Math.ceil(this.size * this.peak + DOT_SPACE + EDGE + 5);
    }

    createEntry(item) {
        const entry = {item, key: item.key, center: state(0), initialized: false};
        if (item.restoring) {
            // The minimized property can change before Mutter emits
            // unminimize. Recover the last measured slot in that case.
            entry.destination = this.recentThumbnails.get(item.window)?.destination;
            this.recentThumbnails.delete(item.window);
        }
        if (item.separator) {
            entry.button = new St.Widget({style_class: 'floating-dock-separator', reactive: false});
            this.content.add_child(entry.button);
            return entry;
        }
        entry.button = new St.Button({style_class: 'floating-dock-icon', reactive: true,
            can_focus: true, track_hover: true, button_mask: St.ButtonMask.ONE});
        entry.button.set_pivot_point(0.5, 1);
        if (item.showApps) {
            entry.icon = new St.Icon({
                gicon: new Gio.ThemedIcon({names: ['view-app-grid-ubuntu-symbolic', 'view-app-grid-symbolic']}),
                style_class: 'floating-dock-show-apps',
            });
        } else if (item.trash) {
            entry.icon = new St.Icon({icon_name: item.full ? 'user-trash-full' : 'user-trash'});
        } else {
            entry.icon = item.app.create_icon_texture(Math.ceil(this.settings.get_int('icon-size') *
                this.settings.get_double('magnification')));
        }
        entry.frame = new St.Widget({style_class: item.window ? 'floating-dock-thumbnail' : null});
        if (item.window) {
            const actor = item.window.get_compositor_private();
            if (actor) {
                entry.clone = new Clutter.Clone({source: actor});
                entry.frame.add_child(entry.clone);
            }
        }
        entry.frame.add_child(entry.icon);
        entry.button.set_child(entry.frame);
        entry.dot = new St.Widget({style_class: 'floating-dock-indicators', reactive: false});
        this.content.add_child(entry.button);
        this.content.add_child(entry.dot);
        entry.button.connect('button-press-event', (_actor, event) => this.press(entry, event));
        entry.button.connect('button-release-event', (_actor, event) => this.release(entry, event));
        entry.button.connect('clicked', () => this.activate(entry));
        entry.button.connect('scroll-event', (_actor, event) => {
            if (!entry.item.app)
                return Clutter.EVENT_PROPAGATE;
            // Mutter's native wheel backend emits a smooth event and a
            // compatibility discrete event for the same detent.
            if (event.get_scroll_direction() !== Clutter.ScrollDirection.SMOOTH)
                return Clutter.EVENT_STOP;
            const [dx, dy] = event.get_scroll_delta();
            entry.scroll = (entry.scroll ?? 0) + (Math.abs(dy) >= Math.abs(dx) ? dy : dx);
            const steps = Math.trunc(entry.scroll);
            if (steps) {
                entry.scroll -= steps;
                this.model.cycle(entry.item.app, steps);
            }
            return Clutter.EVENT_STOP;
        });
        return entry;
    }

    wantsIcon3D(item) {
        return !!(this.settings.get_boolean('icon-3d') && item && !item.separator && !item.window &&
            (item.app || item.trash || item.showApps));
    }

    icon3DSource(item) {
        if (item.trash)
            return {
                id: item.full ? 'user-trash-full' : 'user-trash',
                gicon: new Gio.ThemedIcon({name: item.full ? 'user-trash-full' : 'user-trash'}),
            };
        if (item.showApps)
            return {
                id: 'show-apps',
                gicon: new Gio.ThemedIcon({names: ['view-app-grid-ubuntu-symbolic', 'view-app-grid-symbolic']}),
            };
        return {id: item.app.get_id(), gicon: item.app.get_icon()};
    }

    replaceIcon(entry, icon) {
        if (entry.icon) {
            entry.frame.remove_child(entry.icon);
            entry.icon.destroy();
        }
        entry.icon = icon;
        entry.frame.add_child(icon);
        if (this.size)
            this.resizeEntry(entry);
    }

    restoreFlatIcon(entry) {
        const {item} = entry;
        let icon;
        if (item.showApps) {
            icon = new St.Icon({
                gicon: new Gio.ThemedIcon({names: ['view-app-grid-ubuntu-symbolic', 'view-app-grid-symbolic']}),
                style_class: 'floating-dock-show-apps',
            });
        } else if (item.trash) {
            icon = new St.Icon({icon_name: item.full ? 'user-trash-full' : 'user-trash'});
        } else if (item.app) {
            icon = item.app.create_icon_texture(Math.ceil(this.settings.get_int('icon-size') *
                this.settings.get_double('magnification')));
        } else {
            return;
        }
        entry.icon3d = false;
        entry.icon3dFrames = null;
        entry.icon3dKey = null;
        entry.icon3dFrame = -1;
        this.replaceIcon(entry, icon);
        this.resetIconPose(entry);
    }

    resetIconPose(entry) {
        if (!entry.icon)
            return;
        entry.icon.rotation_angle_x = 0;
        entry.icon.rotation_angle_y = 0;
        entry.icon.translation_y = 0;
        if (entry.iconBaseScale)
            entry.icon.set_scale(entry.iconBaseScale, entry.iconBaseScale);
    }

    applyIcon3D(entry, asset) {
        if (!asset?.frames?.length || !this.wantsIcon3D(entry.item))
            return;
        const icon = new St.Icon({gicon: asset.frames[0]});
        entry.icon3d = true;
        entry.icon3dFrames = asset.frames;
        entry.icon3dSheet = asset.sheet;
        entry.icon3dFrame = 0;
        this.replaceIcon(entry, icon);
        entry.icon.set_pivot_point(0.5, 0.5);
        entry.button.add_style_class_name('floating-dock-icon-3d');
    }

    syncIcon3D(entry) {
        if (!entry?.item || entry.item.separator || entry.item.window)
            return;
        if (!this.wantsIcon3D(entry.item) || !this.icon3d) {
            if (entry.icon3d)
                this.restoreFlatIcon(entry);
            entry.button?.remove_style_class_name('floating-dock-icon-3d');
            return;
        }
        const source = this.icon3DSource(entry.item);
        const theme = this.interface.get_string('icon-theme');
        const size = Math.max(64, Math.ceil((this.settings.get_int('icon-size') *
            this.settings.get_double('magnification'))));
        const key = icon3DCacheKey({id: source.id, gicon: source.gicon, theme, size});
        if (entry.icon3d && entry.icon3dKey === key)
            return;
        entry.icon3dKey = key;
        const token = (entry.icon3dToken ?? 0) + 1;
        entry.icon3dToken = token;
        this.icon3d.request(key, source.gicon, size, theme, asset => {
            if (!this.icon3dAlive || this.entries.get(entry.key) !== entry ||
                entry.icon3dToken !== token || entry.icon3dKey !== key)
                return;
            if (!asset) {
                if (entry.icon3d)
                    this.restoreFlatIcon(entry);
                return;
            }
            this.applyIcon3D(entry, asset);
        });
    }

    animateIcon3D(entry, now, hovered, pointer) {
        if (!entry.icon3d || !entry.icon || !entry.icon3dFrames?.length)
            return;
        const reducedMotion = !St.Settings.get().enable_animations;
        const rect = entry.rect;
        const pointerX = rect ? ((pointer[0] - (rect.x + rect.width / 2)) / Math.max(1, rect.width / 2)) : 0;
        const pointerY = rect ? ((pointer[1] - (rect.y + rect.height / 2)) / Math.max(1, rect.height / 2)) : 0;
        const pose = icon3DPose({
            time: now,
            phase: icon3DPhase(entry.item.key),
            hover: hovered ? 1 : 0,
            pointerX,
            pointerY,
            reducedMotion,
        });
        const frames = entry.icon3dFrames;
        const index = Math.min(frames.length - 1, pose.frame);
        const frame = frames[index] ?? frames[0];
        if (entry.icon3dFrame !== index) {
            entry.icon.gicon = frame;
            entry.icon3dFrame = index;
        }
        entry.icon.set_pivot_point(0.5, 0.5);
        entry.icon.rotation_angle_y = reducedMotion ? 0 : pose.yaw * 0.18;
        entry.icon.rotation_angle_x = reducedMotion ? 0 : (pose.pitch - 10) * 0.22;
        entry.icon.translation_y = reducedMotion ? 0 : -pose.lift;
        const scale = (entry.iconBaseScale ?? 1) * pose.scale;
        entry.icon.set_scale(scale, scale);
    }

    resizeEntry(entry) {
        if (entry.item.separator) {
            entry.button.set_size(1, this.size * 0.65);
            return;
        }
        const size = this.size;
        entry.button.set_size(size, size);
        entry.frame.set_size(size, size);
        // Request the peak-sized themed texture, then scale it into the base
        // slot. Magnification can use its original pixels instead of upscaling.
        const badgeSize = entry.clone ? size * 0.36 : size;
        const textureSize = Math.max(1, Math.ceil(badgeSize * this.peak));
        if (entry.icon instanceof St.Icon)
            entry.icon.icon_size = textureSize;
        entry.icon.set_size(textureSize, textureSize);
        entry.iconBaseScale = badgeSize / textureSize;
        entry.icon.set_scale(entry.iconBaseScale, entry.iconBaseScale);
        entry.icon.set_position(entry.clone ? size - badgeSize - 2 : 0,
            entry.clone ? size - badgeSize - 2 : 0);
        if (entry.clone) {
            const source = entry.clone.source;
            const viewport = size * 0.92;
            const ratio = Math.min(viewport / Math.max(1, source.width), viewport / Math.max(1, source.height));
            const w = source.width * ratio;
            const h = source.height * ratio;
            entry.clone.set_size(w, h);
            entry.clone.set_position((size - w) / 2, (size - h) / 2);
        }
        this.layoutIndicators(entry);
    }

    styleEntry(entry) {
        const count = entry.item.windowCount ?? 0;
        const dots = entry.dot.get_children();
        while (dots.length > count)
            dots.pop().destroy();
        while (dots.length < count) {
            const dot = new St.Widget({style_class: 'floating-dock-dot', reactive: false});
            entry.dot.add_child(dot);
            dots.push(dot);
        }
        entry.dot.visible = count > 0;
        entry.dot[entry.item.focused ? 'add_style_class_name' : 'remove_style_class_name']('focused');
        this.layoutIndicators(entry);
    }

    layoutIndicators(entry) {
        const dots = entry.dot.get_children();
        const width = Math.max(0, dots.length * 10 - 3);
        const scale = width ? Math.min(1, (this.size ?? width) / width) : 1;
        entry.dot.set_size(width * scale, 7 * scale);
        dots.forEach((dot, i) => {
            dot.set_size(7 * scale, 7 * scale);
            dot.set_position(i * 10 * scale, 0);
        });
    }

    updateStrut() {
        const fixed = this.settings.get_string('visibility') === 'always';
        if (!fixed && this.strut) {
            this.strut.destroy();
            this.strut = null;
        }
        if (!fixed)
            return;
        if (!this.strut) {
            this.strut = new St.Widget({reactive: false, opacity: 0});
            this.strut.connect('destroy', () => { this.strut = null; });
            Main.layoutManager.addChrome(this.strut, {affectsStruts: true});
        }
        const height = Math.ceil(this.size + EDGE + DOT_SPACE + 5);
        this.strut.set_position(this.monitor.x, this.monitor.y + this.monitor.height - height);
        this.strut.set_size(this.monitor.width, height);
    }

    activate(entry) {
        this.menu.close();
        this.windowOverview.close();
        const mode = this.settings.get_string('multi-window-click');
        this.model.activate(entry.item, windows => {
            if (mode !== 'overview' || !this.windowOverview.show(entry.item.app, windows))
                this.menu.show(entry, true);
        }, mode);
    }

    press(entry, event) {
        if (event.get_button() === 3) {
            this.menu.show(entry);
            return Clutter.EVENT_STOP;
        }
        if (event.get_button() === 2 && entry.item.app) {
            this.model.launch(entry.item.app, true);
            return Clutter.EVENT_STOP;
        }
        if (event.get_button() !== 1 || !entry.item.favorite)
            return Clutter.EVENT_PROPAGATE;
        this.menu.close();
        const [x, y] = event.get_coords();
        const pinned = this.order.filter(candidate => candidate.item.favorite);
        this.drag = {entry, x, y, active: false, index: pinned.indexOf(entry),
            original: pinned.indexOf(entry), grab: global.stage.grab(entry.button)};
        return Clutter.EVENT_STOP;
    }

    release(entry, event) {
        if (!this.drag || this.drag.entry !== entry || event.get_button() !== 1)
            return Clutter.EVENT_PROPAGATE;
        const drag = this.drag;
        this.cancelDrag();
        if (!drag.active) {
            this.activate(entry);
        } else {
            const [x, y] = event.get_coords();
            const localY = y - this.root.y;
            if (localY < this.bottom - this.size * this.peak - 35 ||
                x < this.monitor.x || x >= this.monitor.x + this.monitor.width) {
                this.poof(entry, x, y);
                this.model.favorites.removeFavorite(entry.item.app.get_id());
            } else if (drag.index !== drag.original) {
                this.model.favorites.moveFavoriteToPos(entry.item.app.get_id(), drag.index);
            }
        }
        return Clutter.EVENT_STOP;
    }

    cancelDrag() {
        if (!this.drag)
            return;
        this.drag.grab.dismiss();
        this.drag = null;
    }

    poof(entry, x, y) {
        const icon = entry.item.app.create_icon_texture(Math.ceil(this.size));
        icon.set_size(this.size, this.size);
        icon.set_position(x - this.size / 2, y - this.size / 2);
        icon.set_pivot_point(0.5, 0.5);
        Main.layoutManager.addTopChrome(icon);
        if (!this.poofs)
            this.poofs = new Set();
        this.poofs.add(icon);
        icon.connect('destroy', () => this.poofs.delete(icon));
        icon.ease({scale_x: 1.65, scale_y: 1.65, opacity: 0, duration: 220,
            mode: Clutter.AnimationMode.EASE_OUT_CUBIC, onStopped: () => {
                if (this.poofs.delete(icon))
                    icon.destroy();
            }});
    }

    dragOrder(pointer, base) {
        if (!this.drag)
            return this.order;
        const drag = this.drag;
        if (!drag.active && Math.hypot(pointer[0] - drag.x, pointer[1] - drag.y) > 7)
            drag.active = true;
        if (!drag.active)
            return this.order;
        const pinned = this.order.filter(entry => entry.item.favorite);
        const count = pinned.length;
        const local = pointer[0] - this.monitor.x;
        let nearest = 0;
        for (let i = 1; i < count; i++) {
            if (Math.abs(local - base.baseCenters[i]) < Math.abs(local - base.baseCenters[nearest]))
                nearest = i;
        }
        drag.index = nearest;
        pinned.splice(pinned.indexOf(drag.entry), 1);
        pinned.splice(nearest, 0, drag.entry);
        return [...pinned, ...this.order.filter(entry => !entry.item.favorite)];
    }

    frame() {
        if (this.rootDestroyed)
            return;
        const now = clock();
        const dt = now - this.lastFrame;
        this.lastFrame = now;
        const pointer = global.get_pointer();
        const localX = pointer[0] - this.monitor.x;
        const localY = pointer[1] - this.root.y;
        const available = this.monitor.width - 2 * EDGE;
        const geometry = (order, strength, x) => dockGeometry(order.map(entry => entry.item),
            this.size, this.gap, PADDING, available, x - EDGE, this.peak, this.radius, strength);
        const base = geometry(this.order, 0, localX);
        const box = {x: this.monitor.x + EDGE + base.left, y: this.root.y + this.bottom - this.size,
            width: base.width, height: this.size + DOT_SPACE + EDGE};
        const hovering = localY >= this.bottom - this.size * this.peak - 4 + this.slide.value &&
            localY < this.height && localX >= (this.lastPill?.left ?? box.x - this.monitor.x) - 6 &&
            localX <= (this.lastPill?.right ?? box.x - this.monitor.x + box.width) + 6 &&
            this.slide.value < this.size / 2;
        const held = hovering || this.drag !== null || this.menu.open || this.windowOverview.open;
        const visible = this.hide.visible(box, pointer, held, now);
        const fullscreen = this.hide.fullscreen(now);
        if (fullscreen && this.drag)
            this.cancelDrag();
        if (fullscreen && this.menu.open)
            this.menu.close();
        if (fullscreen && this.windowOverview.open)
            this.windowOverview.close();
        this.content.visible = !fullscreen;
        const animated = St.Settings.get().enable_animations;
        const step = (s, target, frequency) => {
            if (animated)
                return spring(s, target, dt, frequency);
            s.value = target;
            s.velocity = 0;
            return target;
        };
        const hiddenOffset = this.height + 5;
        const slide = step(this.slide, visible ? 0 : hiddenOffset, 20);
        setPosition(this.content, 0, slide);
        this.hide.setBarrier(!visible && !fullscreen && slide > hiddenOffset - 2, box, clock);
        const strength = clamp(step(this.strength, visible && hovering && !this.drag?.active &&
            !this.menu.open && !this.windowOverview.open ? 1 : 0, 25), 0, 1);
        const px = step(this.pointerX, localX, 40);
        const order = this.dragOrder(pointer, {...base, baseCenters: base.baseCenters.map(x => x + EDGE)});
        const layout = geometry(order, strength, px);
        const left = layout.left + EDGE;
        this.lastPill = {left, right: left + layout.width};
        const pillTop = this.bottom - this.size - 5;
        // The blurred surface and the tint share the same outer rounded bounds.
        const pillHeight = this.size + DOT_SPACE + 5;
        for (const surface of [this.glass, this.tint]) {
            setPosition(surface, left, pillTop);
            if (surface.width !== layout.width || surface.height !== pillHeight)
                surface.set_size(layout.width, pillHeight);
        }
        let hovered = null;
        order.forEach((entry, i) => {
            const target = layout.centers[i] + EDGE;
            if (!entry.initialized) {
                entry.center.value = target;
                entry.initialized = true;
            }
            const x = step(entry.center, target, 34);
            const {button, item} = entry;
            if (item.separator) {
                setPosition(button, x - 0.5, this.bottom - this.size * 0.79);
                return;
            }
            if (item.showApps) {
                const checked = Main.overview.visible && Main.overview.dash?.showAppsButton.checked;
                if (button.checked !== !!checked)
                    button.checked = !!checked;
            }
            const scale = layout.scales[i];
            const launch = item.app && !item.window ? this.model.launchState(item.app, now) : null;
            const lift = launch && animated ? bounce(launch.elapsed, this.size * 0.48, launch.settle) : 0;
            let drawX = x;
            let top = this.bottom - this.size - lift;
            const dragging = this.drag?.active && this.drag.entry === entry;
            if (dragging) {
                drawX = localX;
                top = localY - this.size / 2 - slide;
                this.content.set_child_above_sibling(button, null);
                this.content.set_child_above_sibling(this.tooltip, null);
            }
            button.set_scale(scale, scale);
            setPosition(button, drawX - this.size / 2, top);
            setPosition(entry.dot, x - entry.dot.width / 2, this.bottom + 3);
            entry.dot.opacity = dragging ? 0 : 255;
            // The window effect reads this destination directly as the dock
            // moves. Reuse both rectangles rather than allocating per frame.
            entry.rect ??= {x: 0, y: 0, width: 0, height: 0};
            if (!entry.destination) {
                const destination = {x: 0, y: 0, width: 0, height: 0, thumbnail: !!item.window,
                    measureUntil: 0, listeners: new Set()};
                destination.keepVisible = () => this.revealForAnimation(destination);
                entry.destination = destination;
            }
            const destination = entry.destination;
            const previousX = destination.x;
            const previousY = destination.y;
            const previousWidth = destination.width;
            const previousHeight = destination.height;
            entry.rect.x = destination.x = this.monitor.x + drawX - this.size * scale / 2;
            entry.rect.y = destination.y = this.root.y + top - this.size * (scale - 1) + slide;
            entry.rect.width = destination.width = this.size * scale;
            entry.rect.height = destination.height = this.size * scale;
            if (destination.measureUntil > now && button.has_allocation())
                this.measureDestination(entry);
            // The dock and the window can receive frame-clock callbacks in
            // either order. Repaint at the same phase after the final icon
            // transform so the last frame never uses last frame's location.
            if (destination.x !== previousX || destination.y !== previousY ||
                destination.width !== previousWidth || destination.height !== previousHeight)
                destination.listeners.forEach(redrawTarget);
            if (hovering && !dragging && !item.restoring && visible && localX >= drawX - this.size * scale / 2 &&
                localX <= drawX + this.size * scale / 2 &&
                pointer[1] >= entry.rect.y && pointer[1] <= entry.rect.y + entry.rect.height)
                hovered = entry;
        });
        const pointerNow = pointer;
        order.forEach(entry => this.animateIcon3D(entry, now, hovered === entry, pointerNow));
        this.drawTooltip(hovered, step);
    }

    drawTooltip(entry, step) {
        if (entry && !this.drag && !this.menu.open && !this.windowOverview.open) {
            if (this.tooltip.text !== entry.item.label)
                this.tooltip.text = entry.item.label;
            const [, width] = this.tooltip.get_preferred_width(-1);
            const [, height] = this.tooltip.get_preferred_height(width);
            const x = clamp(entry.rect.x - this.monitor.x + entry.rect.width / 2 - width / 2,
                0, Math.max(0, this.monitor.width - width));
            const y = entry.rect.y - this.root.y - this.slide.value - height - 12;
            setPosition(this.tooltip, x, y + (1 - this.tooltipOpacity.value) * 5);
        }
        const opacity = step(this.tooltipOpacity, entry && !this.drag &&
            !this.menu.open && !this.windowOverview.open ? 1 : 0, 24);
        this.tooltip.opacity = Math.round(clamp(opacity, 0, 1) * 255);
    }

    iconRect(app, window, reverse) {
        // A newly minimized window may already have an unallocated thumbnail.
        // Minimize always targets the app. Restore can use a measured thumbnail.
        const key = `app:${app.get_id()}`;
        // New applications can map before the next queued dock refresh.
        // Measure the real app slot synchronously in that case.
        if (!this.entries.get(key)?.destination) {
            this.refresh();
            this.frame();
        }
        const thumbnail = reverse ? this.entries.get(`window:${window.get_stable_sequence()}`) : null;
        const recent = reverse ? this.recentThumbnails.get(window) : null;
        if (!reverse)
            this.recentThumbnails.delete(window);
        const entry = thumbnail ?? this.entries.get(key);
        const cached = recent && clock() - recent.time < 1 && this.settings.get_boolean('minimized-thumbnails') ?
            recent.destination : null;
        const destination = thumbnail?.destination ?? cached ?? entry?.destination;
        if (!destination)
            return null;
        // The animation must begin or end at a visible icon, including when
        // invoked by keyboard while the dock is hidden.
        this.revealForAnimation(destination);
        if (this.slide.value > 0 || !this.content.visible) {
            this.slide.value = 0;
            this.slide.velocity = 0;
            setPosition(this.content, 0, 0);
            this.hide.clearBarrier();
            this.frame();
        }
        // A newly created slot's predicted geometry is not its final stage
        // allocation. Retry from the window manager until the icon is real.
        if (destination === entry?.destination) {
            if (!entry.button.has_allocation())
                return cached;
            this.measureDestination(entry);
        }
        return destination;
    }

    revealForAnimation(destination) {
        const now = clock();
        this.hide.revealUntil = now + 0.9;
        this.hide.animationRevealUntil = now + 0.2;
        destination.measureUntil = now + 0.2;
    }

    measureDestination(entry) {
        const [x, y] = entry.button.get_transformed_position();
        const [width, height] = entry.button.get_transformed_size();
        const {destination} = entry;
        destination.x = x;
        destination.y = y;
        destination.width = width;
        destination.height = height;
    }

    stopTimeline() {
        if (this.frameId) {
            this.timeline.disconnect(this.frameId);
            this.frameId = 0;
        }
        this.timeline?.stop();
    }

    destroy(shutdown = false) {
        this.icon3dAlive = false;
        this.stopTimeline();
        this.cancelDrag();
        this.hide?.destroy();
        this.windowOverview?.destroy();
        if (!shutdown || !this.rootDestroyed)
            this.menu?.destroy();
        this.connections?.destroy();
        this.strut?.destroy();
        for (const icon of this.poofs ?? []) {
            this.poofs.delete(icon);
            icon.destroy();
        }
        if (!this.rootDestroyed)
            this.root?.destroy();
        this.entries?.clear();
    }
}
