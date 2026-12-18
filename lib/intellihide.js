import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import GLib from 'gi://GLib';
import * as Layout from 'resource:///org/gnome/shell/ui/layout.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {intersects} from './physics.js';

export class Intellihide {
    constructor(monitor, settings) {
        this.monitor = monitor;
        this.settings = settings;
        this.revealUntil = 0;
        this.animationRevealUntil = 0;
        this.barrier = null;
        this.pressure = null;
    }

    fullscreen(now = GLib.get_monotonic_time() / 1e6) {
        return Main.sessionMode.isLocked || (now >= this.animationRevealUntil &&
            global.display.get_monitor_in_fullscreen(this.monitor.index));
    }

    visible(box, pointer, held, now) {
        const mode = this.settings.get_string('visibility');
        if (this.fullscreen(now))
            return false;
        if (Main.overview.visible || mode === 'always' || held || now < this.revealUntil)
            return true;
        // Fallback for devices without pressure-barrier support, also covers
        // internal monitor edges where a barrier is undesirable while shown.
        if (pointer[0] >= box.x && pointer[0] <= box.x + box.width &&
            pointer[1] >= this.monitor.y + this.monitor.height - 2 &&
            pointer[1] < this.monitor.y + this.monitor.height) {
            this.revealUntil = now + 0.45;
            return true;
        }
        if (mode === 'auto')
            return false;
        const window = global.display.focus_window;
        return !window || window.minimized || !window.showing_on_its_workspace() ||
            !intersects(window.get_frame_rect(), box);
    }

    setBarrier(hidden, box, clock) {
        const supports = !!(global.backend.capabilities & Meta.BackendCapabilities.BARRIERS);
        const bottom = this.monitor.y + this.monitor.height;
        const sharedEdge = Main.layoutManager.monitors.some(monitor =>
            monitor.index !== this.monitor.index && monitor.y === bottom &&
            monitor.x < box.x + box.width && monitor.x + monitor.width > box.x);
        const needed = hidden && supports && !sharedEdge && !this.fullscreen() &&
            this.settings.get_string('visibility') !== 'always';
        const bounds = `${Math.round(box.x)}:${Math.round(box.width)}`;
        if (this.barrier && (!needed || this.bounds !== bounds))
            this.clearBarrier();
        if (!needed || this.barrier)
            return;
        const y = this.monitor.y + this.monitor.height;
        this.pressure = new Layout.PressureBarrier(65, 500, Shell.ActionMode.NORMAL);
        this.barrier = new Meta.Barrier({backend: global.backend,
            x1: Math.round(box.x), x2: Math.round(box.x + box.width), y1: y, y2: y,
            directions: Meta.BarrierDirection.NEGATIVE_Y});
        this.pressure.addBarrier(this.barrier);
        this.pressure.connect('trigger', () => { this.revealUntil = clock() + 0.8; });
        this.bounds = bounds;
    }

    clearBarrier() {
        if (!this.barrier)
            return;
        this.pressure.removeBarrier(this.barrier);
        this.barrier.destroy();
        this.pressure.destroy();
        this.barrier = null;
        this.pressure = null;
    }

    destroy() {
        this.clearBarrier();
    }
}
