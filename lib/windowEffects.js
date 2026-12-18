import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {genieVertex, smoothstep} from './physics.js';
import {Connections} from './lifetime.js';

const GenieEffect = GObject.registerClass(
class FloatingDockGenieEffect extends Clutter.DeformEffect {
    _init(target) {
        super._init({x_tiles: 24, y_tiles: 32});
        this.target = target;
        this.progress = 0;
    }

    update(progress) {
        this.progress = progress;
        this.invalidate();
    }

    vfunc_deform_vertex(width, height, vertex) {
        const point = genieVertex(vertex.x, vertex.y, width, height, this.target, this.progress);
        vertex.x = point.x;
        vertex.y = point.y;
    }
});

// Shell 50 connects its minimize callbacks by bound function at startup.
// Block those two handlers while installed, then restore their exact IDs.
export class WindowEffects {
    constructor(settings, targetForWindow) {
        this.settings = settings;
        this.targetForWindow = targetForWindow;
        this.manager = global.window_manager;
        this.connections = new Connections();
        this.blocked = [];
        this.active = new Map();
        for (const [signal, reverse] of [['minimize', false], ['unminimize', true]]) {
            const id = GObject.signal_handler_find(this.manager, {signalId: signal});
            if (!id)
                continue;
            GObject.signal_handler_block(this.manager, id);
            this.blocked.push(id);
            this.connections.connect(this.manager, signal, (wm, actor) => this.start(wm, actor, reverse));
        }
        this.connections.connect(this.manager, 'kill-window-effects', (_wm, actor) => this.finish(actor));
    }

    start(wm, actor, reverse) {
        this.finish(actor);
        const choice = this.settings.get_string('animation');
        const window = actor.meta_window;
        const target = this.targetForWindow(window, reverse);
        if (choice === 'system' || !target || !St.Settings.get().enable_animations ||
            !actor.width || !actor.height || window.is_monitor_sized()) {
            if (reverse)
                Main.wm._unminimizeWindow(wm, actor);
            else
                Main.wm._minimizeWindow(wm, actor);
            return;
        }
        const types = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];
        if (!Main.wm._shouldAnimateActor(actor, types)) {
            if (reverse)
                wm.completed_unminimize(actor);
            else
                wm.completed_minimize(actor);
            return;
        }
        const rect = window.get_buffer_rect();
        actor.set_position(rect.x, rect.y);
        actor.set_pivot_point(0, 0);
        actor.set_scale(1, 1);
        actor.show();
        const local = {x: target.x - rect.x, y: target.y - rect.y, width: target.width, height: target.height};
        const effect = choice === 'genie' ? new GenieEffect(local) : null;
        if (effect)
            actor.add_effect(effect);
        const timeline = new Clutter.Timeline({actor, duration: choice === 'genie' ? 420 : 260});
        const animation = {wm, reverse, timeline, effect, rect};
        this.active.set(actor, animation);
        const draw = progress => {
            const p = reverse ? 1 - progress : progress;
            if (effect) {
                effect.update(p);
            } else {
                const t = smoothstep(p);
                actor.set_scale(1 + (local.width / actor.width - 1) * t,
                    1 + (local.height / actor.height - 1) * t);
                actor.set_position(rect.x + local.x * t, rect.y + local.y * t);
            }
            actor.opacity = Math.round(255 * (1 - smoothstep((p - 0.8) / 0.2)));
        };
        draw(0);
        animation.frameId = timeline.connect('new-frame', () => draw(timeline.get_progress()));
        animation.completeId = timeline.connect('completed', () => this.finish(actor));
        timeline.start();
    }

    finish(actor) {
        const animation = this.active.get(actor);
        if (!animation)
            return;
        this.active.delete(actor);
        animation.timeline.disconnect(animation.frameId);
        animation.timeline.disconnect(animation.completeId);
        animation.timeline.stop();
        if (animation.effect)
            actor.remove_effect(animation.effect);
        actor.set_position(animation.rect.x, animation.rect.y);
        actor.set_scale(1, 1);
        actor.set_pivot_point(0, 0);
        actor.opacity = 255;
        if (animation.reverse)
            animation.wm.completed_unminimize(actor);
        else
            animation.wm.completed_minimize(actor);
    }

    destroy(shutdown = false) {
        this.connections.destroy();
        for (const [actor, animation] of this.active) {
            if (shutdown) {
                animation.timeline.disconnect(animation.frameId);
                animation.timeline.disconnect(animation.completeId);
                animation.timeline.stop();
                this.active.delete(actor);
            } else {
                this.finish(actor);
            }
        }
        for (const id of this.blocked)
            GObject.signal_handler_unblock(this.manager, id);
        this.blocked.length = 0;
    }
}
