import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {
    WINDOW_ANIMATIONS, MESH_ROWS, MESH_COLUMNS, MESH_STRIDE,
    prepareMeshFrame, deformMeshVertex, meshTextureTarget, meshBounds,
    windowPhase, windowOpacity, windowTransform, mix, smootherstep,
} from './physics.js';
import {Connections} from './lifetime.js';

const WINDOW_TYPES = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];
const NATIVE_HANDLERS = {
    minimize: '_minimizeWindow', unminimize: '_unminimizeWindow',
    map: '_mapWindow', destroy: '_destroyWindow',
};

const MeshEffect = GObject.registerClass(
class FloatingDockMeshEffect extends Clutter.DeformEffect {
    _init(mode, target, width, height, paint, resourceScale) {
        super._init({x_tiles: MESH_COLUMNS, y_tiles: MESH_ROWS});
        this.mode = mode;
        this.target = target;
        this.sourceWidth = width;
        this.sourceHeight = height;
        this.resourceScale = resourceScale > 0 ? resourceScale : 1;
        this.width = paint.width * this.resourceScale;
        this.height = paint.height * this.resourceScale;
        this.paint = paint;
        this.phase = 0;
        this.mesh = new Float64Array((MESH_ROWS + 1) * MESH_STRIDE);
        this.volumeDirty = false;
        this.textureTarget = {x: 0, y: 0, width: 0, height: 0, originX: 0, originY: 0};
        this.bounds = {x1: 0, x2: 0, y1: 0, y2: 0};
        this.paintBounds = new Clutter.ActorBox({x1: paint.x, y1: paint.y,
            x2: paint.x + paint.width, y2: paint.y + paint.height});
    }

    prepare() {
        meshTextureTarget(this.width, this.height, this.sourceWidth, this.sourceHeight,
            this.paint, this.target, this.resourceScale, this.textureTarget);
        prepareMeshFrame(this.mode, this.phase, this.width, this.height, this.textureTarget, this.mesh);
        meshBounds(this.mesh, MESH_ROWS, this.bounds);
        const {originX, originY} = this.textureTarget;
        // Include all positions already painted and the dock endpoint. The
        // volume grows as necessary so Clutter damages and culls the moving
        // mesh correctly even if its entire surface leaves the source actor.
        const box = this.paintBounds;
        const x1 = Math.min(box.x1, this.bounds.x1 / this.resourceScale + originX - 2, this.target.x - 2);
        const y1 = Math.min(box.y1, this.bounds.y1 / this.resourceScale + originY - 2, this.target.y - 2);
        const x2 = Math.max(box.x2, this.bounds.x2 / this.resourceScale + originX + 2, this.target.x + this.target.width + 2);
        const y2 = Math.max(box.y2, this.bounds.y2 / this.resourceScale + originY + 2, this.target.y + this.target.height + 2);
        if (x1 === box.x1 && y1 === box.y1 && x2 === box.x2 && y2 === box.y2)
            return false;
        box.x1 = x1;
        box.y1 = y1;
        box.x2 = x2;
        box.y2 = y2;
        return true;
    }

    update(phase) {
        this.phase = phase;
        const actorScale = this.get_actor()?.get_resource_scale();
        if (actorScale > 0 && actorScale !== this.resourceScale) {
            this.resourceScale = actorScale;
            this.width = this.paint.width * actorScale;
            this.height = this.paint.height * actorScale;
        }
        const changed = this.prepare();
        if (changed || this.volumeDirty)
            this.get_actor()?.invalidate_paint_volume();
        this.volumeDirty = false;
        this.invalidate();
    }

    vfunc_modify_paint_volume(volume) {
        if (this.paintBounds)
            volume.union_box(this.paintBounds);
        return true;
    }

    vfunc_deform_vertex(width, height, vertex) {
        if (this.phase === 0 || !width || !height)
            return;
        // Clutter can change its offscreen allocation or resource scale.
        // Reuse the same row buffer and rebuild it only once if that happens.
        const actorScale = this.get_actor()?.get_resource_scale();
        const scale = actorScale > 0 ? actorScale : this.resourceScale;
        if (width !== this.width || height !== this.height || scale !== this.resourceScale) {
            this.width = width;
            this.height = height;
            this.resourceScale = scale;
            this.volumeDirty = this.prepare() || this.volumeDirty;
        }
        deformMeshVertex(this.mesh, MESH_ROWS, width, height, vertex);
    }
});

// Shell 50 connects its window callbacks by bound function at startup.
// Block them while installed, then restore their exact handler IDs.
export class WindowEffects {
    constructor(settings, targetForWindow, animationChanged) {
        this.settings = settings;
        this.targetForWindow = targetForWindow;
        this.animationChanged = animationChanged;
        this.manager = global.window_manager;
        this.connections = new Connections();
        this.blocked = [];
        this.active = new Map();
        this.pending = new Map();
        this.interrupted = new Map();
        this.expireId = 0;

        const handlers = Object.keys(NATIVE_HANDLERS).map(signal => ({signal,
            id: GObject.signal_handler_find(this.manager, {signalId: signal})}));
        try {
            for (const {signal, id} of handlers) {
                if (id) {
                    GObject.signal_handler_block(this.manager, id);
                    this.blocked.push(id);
                }
                this.connections.connect(this.manager, signal, (wm, actor) => this.start(wm, actor, signal));
            }
            this.connections.connect(this.manager, 'kill-window-effects', (_wm, actor) => this.finish(actor, true));
            this.connections.connect(Main.layoutManager, 'monitors-changed', () => this.finishAll());
            this.connections.connect(St.ThemeContext.get_for_stage(global.stage), 'notify::scale-factor', () => this.finishAll());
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

    start(wm, actor, operation) {
        if (this.disabling) {
            this.native(wm, actor, operation);
            return;
        }
        this.finish(actor, true);
        const interrupted = this.interrupted.get(actor);
        this.interrupted.delete(actor);
        const mode = this.settings.get_string('animation');
        const config = WINDOW_ANIMATIONS[mode];
        const window = actor.meta_window;
        const opening = operation === 'map';
        const closing = operation === 'destroy';
        const reverse = opening || operation === 'unminimize';

        // A window that is already minimized is already in the dock. There
        // is no desktop surface to animate when the user closes it there.
        if (closing && window.minimized && !interrupted) {
            this.complete(wm, actor, operation);
            return;
        }

        // Reduced motion still completes the operation immediately. Shell
        // retains its own behavior for surfaces without an app dock slot.
        const appWindow = Main.wm._getAnimationWindowType(actor) === Meta.WindowType.NORMAL && !window.skip_taskbar;
        if (!St.Settings.get().enable_animations) {
            this.complete(wm, actor, operation);
            return;
        }
        if (!config?.duration || ((opening || closing) && !appWindow)) {
            this.native(wm, actor, operation);
            return;
        }

        // Mutter can emit map before the actor has an allocation, or before
        // Shell.WindowTracker has associated the window with its app. Keep
        // the native operation outstanding until both endpoints are ready.
        const request = {wm, actor, window, operation, mode, config, reverse, interrupted,
            expires: GLib.get_monotonic_time() + 1500000, sourceId: 0, destroyId: 0};
        this.pending.set(actor, request);
        request.destroyId = actor.connect('destroy', () => this.actorDestroyed(actor));
        if (reverse) {
            const buffer = window.get_buffer_rect();
            actor.set_position(buffer.x, buffer.y);
            actor.opacity = 0;
            actor.show();
        }
        if (opening && Main.overview.visible)
            Main.overview.hide();
        this.attempt(request);
    }

    attempt(request) {
        if (this.pending.get(request.actor) !== request)
            return;
        try {
            this.prepareRequest(request);
        } catch (error) {
            if (this.pending.get(request.actor) === request)
                this.finishPending(request);
            else
                this.finish(request.actor);
            console.error(`Floating Dock window animation: ${error.message}`);
        }
    }

    prepareRequest(request) {
        const {wm, actor, window, operation, mode, config, reverse, interrupted} = request;
        const opening = operation === 'map';
        const closing = operation === 'destroy';
        let destination;
        try {
            this.animationChanged(window, opening ? 'opening' : closing ? 'closing' : 'targeting');
            destination = this.targetForWindow(window, operation);
        } catch (error) {
            // A disappearing or not-yet-associated app may be retried on
            // the next allocation. Never start a center-zoom fallback.
            request.targetError = error.message;
        }
        if (this.pending.get(actor) !== request)
            return;
        if (!destination?.width || !destination.height || !actor.has_allocation() || !actor.width || !actor.height ||
            !actor.get_texture() || (opening && Main.overview.visible)) {
            if (GLib.get_monotonic_time() < request.expires) {
                request.sourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
                    request.sourceId = 0;
                    this.attempt(request);
                    return GLib.SOURCE_REMOVE;
                });
            } else {
                console.warn(`Floating Dock: no allocated dock endpoint for ${operation}${request.targetError ? ` (${request.targetError})` : ''}`);
                this.finishPending(request);
            }
            return;
        }

        if (!Main.wm._shouldAnimateActor(actor, WINDOW_TYPES)) {
            this.finishPending(request);
            return;
        }

        // Scale and translation are in the actor's local space. The surface
        // may be transformed by its parent or monitor scale; measure its
        // actual stage geometry instead of assuming Meta's buffer origin.
        actor.set_pivot_point(0, 0);
        actor.set_scale(1, 1);
        actor.set_translation(0, 0, 0);
        const width = actor.width;
        const height = actor.height;
        const [stageX, stageY] = actor.get_transformed_position();
        const [stageWidth, stageHeight] = actor.get_transformed_size();
        if (!stageWidth || !stageHeight) {
            this.finishPending(request);
            return;
        }
        const rect = {x: stageX, y: stageY};
        const stageScaleX = stageWidth / width;
        const stageScaleY = stageHeight / height;
        const volume = actor.get_paint_volume();
        const origin = volume?.get_origin();
        const paint = {x: origin?.x ?? 0, y: origin?.y ?? 0,
            width: volume?.get_width() || width, height: volume?.get_height() || height};
        const resume = interrupted?.mode === mode && (interrupted.reverse !== reverse || closing) &&
            interrupted.rect.x === rect.x && interrupted.rect.y === rect.y &&
            interrupted.width === width && interrupted.height === height;
        const local = {x: 0, y: 0, width: 0, height: 0};
        const from = resume ? interrupted.phase : reverse ? 1 : 0;
        const to = reverse ? 0 : 1;
        const duration = Math.max(1, Math.round(config.duration * Math.abs(to - from)));
        const animation = {wm, actor, window, mode, operation, reverse, rect, width, height,
            stageScaleX, stageScaleY, target: local, destination, resumeTarget: resume ? interrupted.target : null, from, to,
            phase: from, progress: 0, effect: null, timeline: null, frameId: 0, completeId: 0, destroyId: 0,
            transform: {x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 255}};
        this.removePending(request);
        this.active.set(actor, animation);
        if (!opening && !closing)
            this.animationChanged(window, reverse && destination.thumbnail ? 'restore-thumbnail' : 'active');
        if (config.mesh) {
            animation.effect = new MeshEffect(mode, local, width, height, paint, actor.get_resource_scale() || 1);
            actor.add_effect(animation.effect);
        }
        const timeline = new Clutter.Timeline({actor, duration});
        animation.timeline = timeline;
        animation.destroyId = actor.connect('destroy', () => this.actorDestroyed(actor));
        animation.frameId = timeline.connect('new-frame', () => this.draw(animation, timeline.get_progress()));
        animation.completeId = timeline.connect('completed', () => this.finish(actor));
        animation.redraw = () => this.draw(animation, animation.progress);
        destination.listeners.add(animation.redraw);
        this.draw(animation, 0);
        actor.show();
        timeline.start();
    }

    removePending(request) {
        this.pending.delete(request.actor);
        if (request.sourceId)
            GLib.source_remove(request.sourceId);
        if (request.destroyId)
            request.actor.disconnect(request.destroyId);
        request.sourceId = request.destroyId = 0;
    }

    finishPending(request) {
        this.removePending(request);
        const {actor, wm, operation, window, reverse} = request;
        if (!actor.is_destroyed()) {
            actor.opacity = reverse ? 255 : 0;
            this.complete(wm, actor, operation);
            if (operation === 'minimize' && !actor.is_destroyed())
                actor.opacity = 255;
        }
        this.animationChanged(window, null);
    }

    native(wm, actor, operation) {
        Main.wm[NATIVE_HANDLERS[operation]](wm, actor);
    }

    complete(wm, actor, operation) {
        if (operation === 'map' || operation === 'destroy') {
            // Native map/destroy do additional window bookkeeping. Have
            // Shell do it with its animation skipped after ours completes.
            Main.wm._skippedActors.add(actor);
            this.native(wm, actor, operation);
        } else {
            wm[`completed_${operation}`](actor);
        }
    }

    draw(animation, progress) {
        animation.progress = progress;
        const phase = windowPhase(animation.mode, animation.from, animation.to, progress);
        animation.phase = phase;
        const actor = animation.actor;
        const {target, destination, rect, resumeTarget, stageScaleX, stageScaleY} = animation;
        const blend = resumeTarget ? smootherstep(progress) : 1;
        // Magnification, icon placement, and monitor offsets can change while
        // the window is moving. Follow the live destination in place.
        destination.keepVisible?.();
        const x = (destination.x - rect.x) / stageScaleX;
        const y = (destination.y - rect.y) / stageScaleY;
        const width = destination.width / stageScaleX;
        const height = destination.height / stageScaleY;
        target.x = mix(resumeTarget?.x ?? x, x, blend);
        target.y = mix(resumeTarget?.y ?? y, y, blend);
        target.width = mix(resumeTarget?.width ?? width, width, blend);
        target.height = mix(resumeTarget?.height ?? height, height, blend);
        if (animation.effect) {
            animation.effect.update(phase);
            actor.opacity = windowOpacity(phase);
        } else {
            const transform = animation.transform;
            windowTransform(animation.mode, phase, animation.width, animation.height, animation.target, transform);
            actor.set_scale(transform.scaleX, transform.scaleY);
            actor.set_translation(transform.x, transform.y, 0);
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
        animation.destination.listeners.delete(animation.redraw);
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
        const pending = this.pending.get(actor);
        if (pending) {
            this.removePending(pending);
            this.animationChanged(pending.window, null);
        }
        const animation = this.active.get(actor);
        if (animation) {
            this.active.delete(actor);
            this.stopAnimation(animation);
            this.animationChanged(animation.window, null);
        }
        this.interrupted.delete(actor);
    }

    finish(actor, interrupted = false) {
        const pending = this.pending.get(actor);
        if (pending)
            this.finishPending(pending);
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
        actor.set_translation(0, 0, 0);
        actor.set_scale(1, 1);
        actor.set_pivot_point(0, 0);
        this.complete(animation.wm, actor, animation.operation);
        if (!this.active.has(actor))
            this.animationChanged(animation.window, null);
        if (animation.operation === 'minimize' && !this.active.has(actor) && !actor.is_destroyed())
            actor.opacity = 255;
    }

    finishAll() {
        this.clearInterrupted();
        for (const request of this.pending.values())
            this.finishPending(request);
        for (const actor of this.active.keys())
            this.finish(actor);
    }

    destroy(shutdown = false) {
        this.disabling = true;
        this.clearInterrupted();
        for (const request of this.pending.values()) {
            if (shutdown)
                this.removePending(request);
            else
                this.finishPending(request);
        }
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
        this.connections.destroy();
    }
}
