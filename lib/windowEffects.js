import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {
    WINDOW_ANIMATIONS, MESH_ROWS, MESH_COLUMNS, MESH_STRIDE,
    prepareMeshFrame, deformMeshVertex, windowPhase, windowOpacity, windowTransform, mix, smootherstep,
} from './physics.js';
import {Connections} from './lifetime.js';

const WINDOW_TYPES = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];

const MeshEffect = GObject.registerClass(
class FloatingDockMeshEffect extends Clutter.DeformEffect {
    _init(mode, target, width, height) {
        super._init({x_tiles: MESH_COLUMNS, y_tiles: MESH_ROWS});
        this.mode = mode;
        this.target = target;
        this.width = width;
        this.height = height;
        this.phase = 0;
        this.mesh = new Float64Array((MESH_ROWS + 1) * MESH_STRIDE);
    }

    update(phase) {
        this.phase = phase;
        prepareMeshFrame(this.mode, phase, this.width, this.height, this.target, this.mesh);
        this.invalidate();
    }

    vfunc_deform_vertex(width, height, vertex) {
        if (this.phase === 0 || !width || !height)
            return;
        // Clutter can change its offscreen allocation. Reuse the same row
        // buffer and rebuild it only once if that happens during painting.
        if (width !== this.width || height !== this.height) {
            this.width = width;
            this.height = height;
            prepareMeshFrame(this.mode, this.phase, width, height, this.target, this.mesh);
        }
        deformMeshVertex(this.mesh, MESH_ROWS, width, height, vertex);
    }
});

// Shell 50 connects its minimize callbacks by bound function at startup.
// Block the pair while installed, then restore their exact handler IDs.
export class WindowEffects {
    constructor(settings, targetForWindow, animationChanged) {
        this.settings = settings;
        this.targetForWindow = targetForWindow;
        this.animationChanged = animationChanged;
        this.manager = global.window_manager;
        this.connections = new Connections();
        this.blocked = [];
        this.active = new Map();
        this.interrupted = new Map();
        this.expireId = 0;

        const handlers = ['minimize', 'unminimize'].map(signal => ({signal,
            id: GObject.signal_handler_find(this.manager, {signalId: signal})}));
        if (handlers.some(handler => !handler.id))
            return;
        try {
            for (const {signal, id} of handlers) {
                GObject.signal_handler_block(this.manager, id);
                this.blocked.push(id);
                const reverse = signal === 'unminimize';
                this.connections.connect(this.manager, signal, (wm, actor) => this.start(wm, actor, reverse));
            }
            this.connections.connect(this.manager, 'kill-window-effects', (_wm, actor) => this.finish(actor, true));
            this.connections.connect(Main.layoutManager, 'monitors-changed', () => this.finishAll());
            this.connections.connect(Main.overview, 'showing', () => this.finishAll());
            this.connections.connect(St.Settings.get(), 'notify::enable-animations', settings => {
                if (!settings.enable_animations)
                    this.finishAll();
            });
        } catch (error) {
            this.destroy();
            throw error;
        }
    }

    start(wm, actor, reverse) {
        this.finish(actor, true);
        const interrupted = this.interrupted.get(actor);
        this.interrupted.delete(actor);
        const mode = this.settings.get_string('animation');
        const config = WINDOW_ANIMATIONS[mode];
        const window = actor.meta_window;
        let target;
        try {
            target = this.targetForWindow(window, reverse);
        } catch (_error) {
            this.native(wm, actor, reverse);
            return;
        }
        if (!config?.duration || !target || !St.Settings.get().enable_animations ||
            !actor.width || !actor.height || window.is_monitor_sized()) {
            this.native(wm, actor, reverse);
            return;
        }
        if (!Main.wm._shouldAnimateActor(actor, WINDOW_TYPES)) {
            // Shell's own handler takes this path when overview, an unsupported
            // window type, or a skipped actor makes an animation inappropriate.
            this.complete(wm, actor, reverse);
            return;
        }

        const rect = window.get_buffer_rect();
        const width = actor.width;
        const height = actor.height;
        const resume = interrupted?.mode === mode && interrupted.reverse !== reverse &&
            interrupted.rect.x === rect.x && interrupted.rect.y === rect.y &&
            interrupted.width === width && interrupted.height === height;
        const local = {x: target.x - rect.x, y: target.y - rect.y,
            width: target.width, height: target.height};
        const from = resume ? interrupted.phase : reverse ? 1 : 0;
        const to = reverse ? 0 : 1;
        const duration = Math.max(1, Math.round(config.duration * Math.abs(to - from)));
        const animation = {wm, actor, window, mode, reverse, rect, width, height, target: local,
            destination: target, resumeTarget: resume ? interrupted.target : null, from, to,
            phase: from, effect: null, timeline: null, frameId: 0, completeId: 0, destroyId: 0,
            transform: {x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 255}};
        this.active.set(actor, animation);
        try {
            this.animationChanged(window, reverse && target.thumbnail ? 'restore-thumbnail' : 'active');
            actor.set_position(rect.x, rect.y);
            actor.set_pivot_point(0, 0);
            actor.set_scale(1, 1);
            if (config.mesh) {
                animation.effect = new MeshEffect(mode, local, width, height);
                actor.add_effect(animation.effect);
            }
            const timeline = new Clutter.Timeline({actor, duration});
            animation.timeline = timeline;
            animation.destroyId = actor.connect('destroy', () => this.actorDestroyed(actor));
            animation.frameId = timeline.connect('new-frame', () => this.draw(animation, timeline.get_progress()));
            animation.completeId = timeline.connect('completed', () => this.finish(actor));
            this.draw(animation, 0);
            actor.show();
            timeline.start();
        } catch (error) {
            // A blocked Shell handler must always be completed, even if a
            // compositor allocation or custom effect fails partway through.
            this.finish(actor);
            console.error(`Floating Dock window animation: ${error.message}`);
        }
    }

    native(wm, actor, reverse) {
        if (reverse)
            Main.wm._unminimizeWindow(wm, actor);
        else
            Main.wm._minimizeWindow(wm, actor);
    }

    complete(wm, actor, reverse) {
        if (reverse)
            wm.completed_unminimize(actor);
        else
            wm.completed_minimize(actor);
    }

    draw(animation, progress) {
        const phase = windowPhase(animation.mode, animation.from, animation.to, progress);
        animation.phase = phase;
        const actor = animation.actor;
        const {target, destination, rect, resumeTarget} = animation;
        const blend = resumeTarget ? smootherstep(progress) : 1;
        // Magnification, icon placement, and monitor offsets can change while
        // the window is moving. Follow the live destination in place.
        target.x = mix(resumeTarget?.x ?? destination.x - rect.x, destination.x - rect.x, blend);
        target.y = mix(resumeTarget?.y ?? destination.y - rect.y, destination.y - rect.y, blend);
        target.width = mix(resumeTarget?.width ?? destination.width, destination.width, blend);
        target.height = mix(resumeTarget?.height ?? destination.height, destination.height, blend);
        if (animation.effect) {
            animation.effect.update(phase);
            actor.opacity = windowOpacity(phase);
        } else {
            const transform = animation.transform;
            windowTransform(animation.mode, phase, animation.width, animation.height, animation.target, transform);
            actor.set_scale(transform.scaleX, transform.scaleY);
            actor.set_position(animation.rect.x + transform.x, animation.rect.y + transform.y);
            actor.opacity = transform.opacity;
        }
    }

    rememberInterruption(animation) {
        // Mutter can kill an effect and request its opposite within the same
        // event loop. Resume the precise last phase and same destination if
        // that happens. Expire the record before the stage next paints.
        this.interrupted.set(animation.actor, animation);
        if (!this.expireId) {
            this.expireId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this.expireId = 0;
                this.interrupted.clear();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    clearInterrupted() {
        if (this.expireId) {
            GLib.source_remove(this.expireId);
            this.expireId = 0;
        }
        this.interrupted.clear();
    }

    stopAnimation(animation) {
        if (animation.frameId)
            animation.timeline.disconnect(animation.frameId);
        if (animation.completeId)
            animation.timeline.disconnect(animation.completeId);
        animation.timeline?.stop();
        if (animation.destroyId)
            animation.actor.disconnect(animation.destroyId);
        animation.destroyId = 0;
    }

    actorDestroyed(actor) {
        // Mutter normally sends kill-window-effects before destruction. If the
        // actor is disposed independently, stop the frame clock immediately.
        const animation = this.active.get(actor);
        if (animation) {
            this.active.delete(actor);
            this.stopAnimation(animation);
            this.animationChanged(animation.window, null);
        }
        this.interrupted.delete(actor);
    }

    finish(actor, interrupted = false) {
        const animation = this.active.get(actor);
        if (!animation)
            return;
        this.active.delete(actor);
        if (interrupted)
            this.rememberInterruption(animation);
        this.stopAnimation(animation);
        if (actor.is_destroyed()) {
            this.animationChanged(animation.window, null);
            return;
        }

        // Keep a minimizing window invisible while removing its deformation
        // and restoring its natural geometry. Mutter hides it on completion.
        // This avoids ever presenting a full-sized opaque final minimize frame.
        actor.opacity = animation.reverse ? 255 : 0;
        if (animation.effect)
            actor.remove_effect(animation.effect);
        actor.set_position(animation.rect.x, animation.rect.y);
        actor.set_scale(1, 1);
        actor.set_pivot_point(0, 0);
        this.complete(animation.wm, actor, animation.reverse);
        if (!this.active.has(actor))
            this.animationChanged(animation.window, null);
        if (!animation.reverse && !this.active.has(actor) && !actor.is_destroyed())
            actor.opacity = 255;
    }

    finishAll() {
        this.clearInterrupted();
        for (const actor of this.active.keys())
            this.finish(actor);
    }

    destroy(shutdown = false) {
        this.connections.destroy();
        this.clearInterrupted();
        for (const [actor, animation] of this.active) {
            if (shutdown) {
                this.active.delete(actor);
                this.stopAnimation(animation);
            } else {
                this.finish(actor);
            }
        }
        for (const id of this.blocked)
            GObject.signal_handler_unblock(this.manager, id);
        this.blocked.length = 0;
    }
}
