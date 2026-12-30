import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import St from 'gi://St';

const DECLARATIONS = `
uniform sampler2D dock_background;
uniform float dock_width;
uniform float dock_height;
uniform float dock_radius;
uniform float capture_x;
uniform float capture_y;
uniform float capture_width;
uniform float capture_height;

float dock_distance(vec2 p) {
    vec2 half_size = vec2(dock_width, dock_height) * 0.5;
    vec2 q = abs(p - half_size) - half_size + vec2(dock_radius);
    return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - dock_radius;
}
`;

const SOURCE = `
vec2 p = vec2(capture_x, capture_y) + cogl_tex_coord_in[0].xy * vec2(capture_width, capture_height);
float d = dock_distance(p);
float aa = max(fwidth(d), 0.001);
float outside = smoothstep(-0.5 * aa, 0.5 * aa, d);
cogl_color_out = texture2D(dock_background, cogl_tex_coord_in[0].xy) * outside;
`;

function box(x1, y1, x2, y2) {
    return new Clutter.ActorBox({x1, y1, x2, y2});
}

// Native background blur reads the framebuffer directly, so it must not be
// redirected through an offscreen shader. Save the background first, let the
// native blur fill the pill, then restore the background outside the corners.
export const RoundedDockCorners = GObject.registerClass({
    GTypeName: 'FloatingDockRoundedCorners',
}, class RoundedDockCorners extends Clutter.Effect {
    _init(tint) {
        super._init();
        this._tint = tint;
        this._target = null;
    }

    _ensureTarget(framebuffer, width, height) {
        const context = framebuffer.get_context();
        const current = this._target;
        if (current && current.width >= width && current.height >= height &&
            current.width <= Math.max(64, width * 2) &&
            current.height <= Math.max(64, height * 2))
            return current;

        const capacityWidth = Math.ceil(width / 64) * 64;
        const capacityHeight = Math.ceil(height / 64) * 64;
        const texture = Cogl.Texture2D.new_with_size(context, capacityWidth, capacityHeight);
        texture.set_components(Cogl.TextureComponents.RGBA);
        texture.allocate();
        const offscreen = Cogl.Offscreen.new_with_texture(texture);
        offscreen.allocate();

        const pipeline = Cogl.Pipeline.new(context);
        pipeline.set_layer_texture(0, texture);
        pipeline.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
        pipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
        const snippet = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, null);
        snippet.set_replace(SOURCE);
        pipeline.add_snippet(snippet);
        const white = new Cogl.Color();
        white.init_from_4f(1, 1, 1, 1);
        pipeline.set_color(white);
        pipeline.set_blend('RGBA = ADD (SRC_COLOR, DST_COLOR * (1-SRC_COLOR[A]))');

        const uniforms = {};
        for (const name of ['dock_width', 'dock_height', 'dock_radius',
            'capture_x', 'capture_y', 'capture_width', 'capture_height'])
            uniforms[name] = pipeline.get_uniform_location(name);

        this._target = {
            texture, offscreen, pipeline, uniforms,
            width: capacityWidth, height: capacityHeight,
        };
        return this._target;
    }

    vfunc_paint(node, paintContext, flags) {
        const actor = this.get_actor();
        const continuePainting = () => node.add_child(new Clutter.ActorNode(actor, -1));
        if ((flags & Clutter.EffectPaintFlags.BYPASS_EFFECT) ||
            actor.width <= 0 || actor.height <= 0 || !this._tint) {
            continuePainting();
            return;
        }

        const framebuffer = paintContext.get_framebuffer();
        if (!framebuffer) {
            continuePainting();
            return;
        }

        const width = actor.width;
        const height = actor.height;
        const matrix = framebuffer.get_modelview_matrix()
            .multiply(framebuffer.get_projection_matrix()).to_float();
        const vx = framebuffer.get_viewport_x();
        const vy = framebuffer.get_viewport_y();
        const vw = framebuffer.get_viewport_width();
        const vh = framebuffer.get_viewport_height();
        const project = (x, y) => {
            const w = x * matrix[3] + y * matrix[7] + matrix[15];
            return [
                vx + ((x * matrix[0] + y * matrix[4] + matrix[12]) / w + 1) * vw / 2,
                vy + (1 - (x * matrix[1] + y * matrix[5] + matrix[13]) / w) * vh / 2,
            ];
        };
        const [x1, y1] = project(0, 0);
        const [x2, y2] = project(width, height);
        const scaleX = (x2 - x1) / width;
        const scaleY = (y2 - y1) / height;
        if (!(scaleX > 0 && scaleY > 0)) {
            continuePainting();
            return;
        }

        const left = Math.max(0, Math.floor(x1));
        const top = Math.max(0, Math.floor(y1));
        const right = Math.min(framebuffer.get_width(), Math.ceil(x2));
        const bottom = Math.min(framebuffer.get_height(), Math.ceil(y2));
        const captureWidth = right - left;
        const captureHeight = bottom - top;
        if (captureWidth <= 0 || captureHeight <= 0) {
            continuePainting();
            return;
        }

        const target = this._ensureTarget(framebuffer, captureWidth, captureHeight);
        const theme = this._tint.get_theme_node();
        const radius = Math.min(
            theme.get_border_radius(St.Corner.TOPLEFT),
            width / 2, height / 2);
        const localX = (left - x1) / scaleX;
        const localY = (top - y1) / scaleY;
        const values = {
            dock_width: width,
            dock_height: height,
            dock_radius: radius,
            capture_x: localX,
            capture_y: localY,
            capture_width: target.width / scaleX,
            capture_height: target.height / scaleY,
        };
        for (const [name, value] of Object.entries(values))
            target.pipeline.set_uniform_1f(target.uniforms[name], value);

        const layer = Clutter.LayerNode.new_to_framebuffer(target.offscreen, target.pipeline);
        const blit = new Clutter.BlitNode(framebuffer);
        blit.add_blit_rectangle(left, top, 0, 0, captureWidth, captureHeight);
        layer.add_child(blit);
        node.add_child(layer);

        continuePainting();

        const restore = new Clutter.PipelineNode(target.pipeline);
        // Only the four corner areas need restoring. Include the antialiased
        // edge and any blur pixels rounded outward to the physical pixel grid.
        const extentX = Math.ceil(radius + 2);
        const extentY = extentX;
        const regions = [
            [0, 0, extentX, extentY],
            [width - extentX, 0, width, extentY],
            [0, height - extentY, extentX, height],
            [width - extentX, height - extentY, width, height],
        ];
        const limitX = localX + captureWidth / scaleX;
        const limitY = localY + captureHeight / scaleY;
        for (const region of regions) {
            const ax1 = Math.max(region[0] === 0 ? region[0] - 2 : region[0], localX);
            const ay1 = Math.max(region[1] === 0 ? region[1] - 2 : region[1], localY);
            const ax2 = Math.min(region[2] === width ? region[2] + 2 : region[2], limitX);
            const ay2 = Math.min(region[3] === height ? region[3] + 2 : region[3], limitY);
            if (ax2 <= ax1 || ay2 <= ay1)
                continue;
            restore.add_texture_rectangle(box(ax1, ay1, ax2, ay2),
                (ax1 - localX) / values.capture_width,
                (ay1 - localY) / values.capture_height,
                (ax2 - localX) / values.capture_width,
                (ay2 - localY) / values.capture_height);
        }
        node.add_child(restore);
    }

    vfunc_set_actor(actor) {
        if (!actor) {
            this._target = null;
            this._tint = null;
        }
        super.vfunc_set_actor(actor);
    }
});
