// Pure 3D icon generation and animation math. No GI imports so unit tests can
// load this module in Node. The Shell cache feeds it RGBA pixels from the
// current flat icon and writes the generated frames to disk.

export const ICON3D_VERSION = 1;
export const ICON3D_FRAMES = 12;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mix = (start, end, amount) => start + (end - start) * amount;

export function hashString(text) {
    let hash = 0x811c9dc5;
    const value = String(text ?? '');
    for (let i = 0; i < value.length; i++) {
        hash ^= value.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
}

export function cacheFileName({id, theme, size, version = ICON3D_VERSION}) {
    const safe = String(id ?? 'icon').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80);
    const themeSafe = String(theme ?? 'default').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 40);
    return `v${version}-${themeSafe}-s${Math.round(size)}-${safe}-${hashString(`${id}|${theme}|${size}|${version}`)}.png`;
}

export function icon3DPhase(id) {
    return (parseInt(hashString(id).slice(0, 6), 16) % 6283) / 1000;
}

export function icon3DPose({time, phase = 0, hover = 0, pointerX = 0, pointerY = 0, reducedMotion = false}) {
    if (reducedMotion) {
        return {yaw: -16, pitch: 10, lift: 0, scale: 1, frame: 0, hover: 0};
    }
    const idle = Math.sin(time * 1.15 + phase);
    const idleYaw = idle * 7;
    const hoverYaw = clamp(pointerX, -1, 1) * 16;
    const hoverPitch = clamp(-pointerY, -1, 1) * 10;
    const yaw = mix(-16 + idleYaw, hoverYaw - 6, hover);
    const pitch = mix(10 + Math.cos(time * 0.9 + phase) * 2.4, 12 + hoverPitch, hover);
    const lift = mix(1.6 + idle * 1.8, 5.5, hover);
    const scale = mix(1, 1.045, hover);
    const frame = ((Math.round(((yaw + 28) / 40) * (ICON3D_FRAMES - 1)) % ICON3D_FRAMES) + ICON3D_FRAMES) % ICON3D_FRAMES;
    return {yaw, pitch, lift, scale, frame, hover};
}

function sample(src, width, height, x, y) {
    const x0 = clamp(Math.floor(x), 0, width - 1);
    const y0 = clamp(Math.floor(y), 0, height - 1);
    const x1 = Math.min(width - 1, x0 + 1);
    const y1 = Math.min(height - 1, y0 + 1);
    const tx = clamp(x - x0, 0, 1);
    const ty = clamp(y - y0, 0, 1);
    const i00 = (y0 * width + x0) * 4;
    const i10 = (y0 * width + x1) * 4;
    const i01 = (y1 * width + x0) * 4;
    const i11 = (y1 * width + x1) * 4;
    const out = [0, 0, 0, 0];
    for (let c = 0; c < 4; c++) {
        const a = mix(src[i00 + c], src[i10 + c], tx);
        const b = mix(src[i01 + c], src[i11 + c], tx);
        out[c] = mix(a, b, ty);
    }
    return out;
}

function blitScaled(src, srcW, srcH, dstSize, pad) {
    const inner = dstSize - pad * 2;
    const dst = new Uint8ClampedArray(dstSize * dstSize * 4);
    for (let y = 0; y < inner; y++) {
        const sy = ((y + 0.5) / inner) * srcH - 0.5;
        for (let x = 0; x < inner; x++) {
            const sx = ((x + 0.5) / inner) * srcW - 0.5;
            const pixel = sample(src, srcW, srcH, sx, sy);
            const i = ((y + pad) * dstSize + (x + pad)) * 4;
            dst[i] = pixel[0];
            dst[i + 1] = pixel[1];
            dst[i + 2] = pixel[2];
            dst[i + 3] = pixel[3];
        }
    }
    return dst;
}

function occupied(alpha, size, x, y, threshold = 28) {
    if (x < 0 || y < 0 || x >= size || y >= size)
        return false;
    return alpha[y * size + x] >= threshold;
}

function rotatePoint(x, y, z, yaw, pitch) {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const y1 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    return [x1, y1, z2];
}

function project(x, y, z, camera) {
    const [rx, ry, rz] = rotatePoint(x, y, z, camera.yaw, camera.pitch);
    const perspective = 1 / (1 - rz * camera.fov);
    return [camera.cx + rx * perspective, camera.cy + ry * perspective, rz];
}

function edge(ax, ay, bx, by, px, py) {
    return (px - ax) * (by - ay) - (py - ay) * (bx - ax);
}

function drawTriangle(target, depth, size, a, b, c, shade) {
    const minX = clamp(Math.floor(Math.min(a[0], b[0], c[0])), 0, size - 1);
    const maxX = clamp(Math.ceil(Math.max(a[0], b[0], c[0])), 0, size - 1);
    const minY = clamp(Math.floor(Math.min(a[1], b[1], c[1])), 0, size - 1);
    const maxY = clamp(Math.ceil(Math.max(a[1], b[1], c[1])), 0, size - 1);
    const area = edge(a[0], a[1], b[0], b[1], c[0], c[1]);
    if (Math.abs(area) < 0.05)
        return;
    for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
            const px = x + 0.5;
            const py = y + 0.5;
            const w0 = edge(b[0], b[1], c[0], c[1], px, py);
            const w1 = edge(c[0], c[1], a[0], a[1], px, py);
            const w2 = edge(a[0], a[1], b[0], b[1], px, py);
            if (area < 0 ? (w0 > 0 || w1 > 0 || w2 > 0) : (w0 < 0 || w1 < 0 || w2 < 0))
                continue;
            const u = w0 / area;
            const v = w1 / area;
            const w = w2 / area;
            const z = a[2] * u + b[2] * v + c[2] * w;
            const index = y * size + x;
            if (z < depth[index] - 0.0001)
                continue;
            const color = shade(u, v, w, x, y);
            if (!color || color[3] < 1)
                continue;
            depth[index] = z;
            const i = index * 4;
            const srcA = color[3] / 255;
            const dstA = target[i + 3] / 255;
            const outA = srcA + dstA * (1 - srcA);
            if (outA <= 0)
                continue;
            target[i] = (color[0] * srcA + target[i] * dstA * (1 - srcA)) / outA;
            target[i + 1] = (color[1] * srcA + target[i + 1] * dstA * (1 - srcA)) / outA;
            target[i + 2] = (color[2] * srcA + target[i + 2] * dstA * (1 - srcA)) / outA;
            target[i + 3] = outA * 255;
        }
    }
}

function lightColor(r, g, b, a, lambert, specular, rim) {
    const lit = clamp(lambert, 0.28, 1.35);
    return [
        clamp(r * lit + specular * 255 + rim * 40, 0, 255),
        clamp(g * lit + specular * 255 + rim * 46, 0, 255),
        clamp(b * lit + specular * 255 + rim * 58, 0, 255),
        a,
    ];
}

function downsample(src, srcSize, dstSize) {
    const data = new Uint8ClampedArray(dstSize * dstSize * 4);
    const scale = srcSize / dstSize;
    for (let y = 0; y < dstSize; y++) {
        for (let x = 0; x < dstSize; x++) {
            let r = 0, g = 0, b = 0, a = 0, w = 0;
            const x0 = Math.floor(x * scale);
            const y0 = Math.floor(y * scale);
            const x1 = Math.min(srcSize, Math.ceil((x + 1) * scale));
            const y1 = Math.min(srcSize, Math.ceil((y + 1) * scale));
            for (let sy = y0; sy < y1; sy++) {
                for (let sx = x0; sx < x1; sx++) {
                    const i = (sy * srcSize + sx) * 4;
                    const alpha = src[i + 3] / 255;
                    r += src[i] * alpha;
                    g += src[i + 1] * alpha;
                    b += src[i + 2] * alpha;
                    a += src[i + 3];
                    w += 1;
                }
            }
            const i = (y * dstSize + x) * 4;
            const alpha = a / Math.max(1, w);
            data[i + 3] = alpha;
            if (alpha > 0) {
                const cover = a / 255;
                data[i] = r / cover;
                data[i + 1] = g / cover;
                data[i + 2] = b / cover;
            }
        }
    }
    return data;
}

function edgeDistance(alpha, size, x, y) {
    if (!occupied(alpha, size, x, y))
        return 0;
    let best = 4;
    for (let oy = -3; oy <= 3; oy++) {
        for (let ox = -3; ox <= 3; ox++) {
            if (!occupied(alpha, size, x + ox, y + oy))
                best = Math.min(best, Math.hypot(ox, oy));
        }
    }
    return best;
}

function boxBlurAlpha(src, size, radius) {
    const tmp = new Float32Array(size * size);
    const out = new Float32Array(size * size);
    const span = radius * 2 + 1;
    for (let y = 0; y < size; y++) {
        let sum = 0;
        for (let x = -radius; x <= radius; x++)
            sum += src[y * size + clamp(x, 0, size - 1)];
        for (let x = 0; x < size; x++) {
            tmp[y * size + x] = sum / span;
            const leave = clamp(x - radius, 0, size - 1);
            const enter = clamp(x + radius + 1, 0, size - 1);
            sum += src[y * size + enter] - src[y * size + leave];
        }
    }
    for (let x = 0; x < size; x++) {
        let sum = 0;
        for (let y = -radius; y <= radius; y++)
            sum += tmp[clamp(y, 0, size - 1) * size + x];
        for (let y = 0; y < size; y++) {
            out[y * size + x] = sum / span;
            const leave = clamp(y - radius, 0, size - 1);
            const enter = clamp(y + radius + 1, 0, size - 1);
            sum += tmp[enter * size + x] - tmp[leave * size + x];
        }
    }
    return out;
}

export function renderIcon3DFrame(src, srcW, srcH, options = {}) {
    const size = Math.max(32, Math.round(options.size ?? 128));
    const supersample = Math.max(1, Math.round(options.supersample ?? 2));
    if (supersample > 1) {
        const hi = renderIcon3DFrame(src, srcW, srcH, {...options, size: size * supersample, supersample: 1});
        return {width: size, height: size, data: downsample(hi.data, hi.width, size)};
    }
    const yaw = ((options.yaw ?? -16) * Math.PI) / 180;
    const pitch = ((options.pitch ?? 10) * Math.PI) / 180;
    const pad = Math.max(6, Math.round(size * 0.12));
    const work = blitScaled(src, srcW, srcH, size, pad);
    const alpha = new Uint8ClampedArray(size * size);
    for (let i = 0; i < size * size; i++)
        alpha[i] = work[i * 4 + 3];
    const distance = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++)
            distance[y * size + x] = edgeDistance(alpha, size, x, y);
    }

    const depthPx = Math.max(5, size * 0.11);
    const camera = {
        yaw,
        pitch,
        fov: 0.0018,
        cx: size * 0.50,
        cy: size * 0.48,
    };
    const color = new Uint8ClampedArray(size * size * 4);
    const zbuf = new Float32Array(size * size).fill(-Infinity);
    const origin = (size - 1) / 2;
    const toWorld = (x, y, z) => [x - origin, origin - y, z];

    const vertex = (x, y, z) => project(...toWorld(x, y, z), camera);

    const light = rotatePoint(-0.45, 0.72, 0.55, 0, 0);
    const lightLen = Math.hypot(light[0], light[1], light[2]);
    const L = light.map(v => v / lightLen);

    const shadeFront = (x, y) => {
        const pixel = sample(work, size, size, x, y);
        if (pixel[3] < 8)
            return null;
        const nx = 0;
        const ny = 0;
        const nz = 1;
        const [rx, ry, rz] = rotatePoint(nx, ny, nz, yaw, pitch);
        const ndotl = clamp(rx * L[0] + ry * L[1] + rz * L[2], 0, 1);
        const view = [0, 0, 1];
        const hx = L[0] + view[0];
        const hy = L[1] + view[1];
        const hz = L[2] + view[2];
        const hlen = Math.hypot(hx, hy, hz);
        const ndoth = clamp((rx * hx + ry * hy + rz * hz) / hlen, 0, 1);
        const specular = ndoth ** 28 * 0.42;
        const glossY = (y / size);
        const gloss = glossY < 0.42 ? (0.42 - glossY) * 0.22 * (pixel[3] / 255) : 0;
        const rim = (1 - ndotl) * 0.08;
        const dist = distance[clamp(Math.round(y), 0, size - 1) * size + clamp(Math.round(x), 0, size - 1)];
        const bevel = dist < 2.4 ? (2.4 - dist) / 2.4 : 0;
        const bevelLight = bevel * (0.18 + ndotl * 0.22);
        const bevelShade = bevel * (1 - ndotl) * 0.16;
        return lightColor(pixel[0], pixel[1], pixel[2], pixel[3],
            0.58 + ndotl * 0.62 + gloss + bevelLight - bevelShade, specular + bevel * 0.12, rim);
    };

    const shadeSide = (x, y, nx, ny) => {
        const pixel = sample(work, size, size, x, y);
        const [rx, ry, rz] = rotatePoint(nx, ny, 0, yaw, pitch);
        const ndotl = clamp(rx * L[0] + ry * L[1] + rz * L[2], 0, 1);
        const r = pixel[3] >= 8 ? pixel[0] : 40;
        const g = pixel[3] >= 8 ? pixel[1] : 48;
        const b = pixel[3] >= 8 ? pixel[2] : 62;
        return lightColor(r * 0.55, g * 0.55, b * 0.58, 255, 0.34 + ndotl * 0.7, ndotl ** 12 * 0.12, 0);
    };

    // Back face, slightly darker, so the slab reads as a solid object.
    for (let y = 0; y < size - 1; y++) {
        for (let x = 0; x < size - 1; x++) {
            if (!occupied(alpha, size, x, y) && !occupied(alpha, size, x + 1, y) &&
                !occupied(alpha, size, x, y + 1) && !occupied(alpha, size, x + 1, y + 1))
                continue;
            const p00 = vertex(x, y, -depthPx);
            const p10 = vertex(x + 1, y, -depthPx);
            const p01 = vertex(x, y + 1, -depthPx);
            const p11 = vertex(x + 1, y + 1, -depthPx);
            const shade = () => {
                const pixel = sample(work, size, size, x + 0.5, y + 0.5);
                return lightColor(pixel[0] * 0.28, pixel[1] * 0.28, pixel[2] * 0.32, Math.max(pixel[3], 180), 0.7, 0, 0);
            };
            drawTriangle(color, zbuf, size, p00, p10, p11, shade);
            drawTriangle(color, zbuf, size, p00, p11, p01, shade);
        }
    }

    const side = (x0, y0, x1, y1, nx, ny) => {
        const a = vertex(x0, y0, 0);
        const b = vertex(x1, y1, 0);
        const c = vertex(x1, y1, -depthPx);
        const d = vertex(x0, y0, -depthPx);
        const shade = () => shadeSide((x0 + x1) / 2, (y0 + y1) / 2, nx, ny);
        drawTriangle(color, zbuf, size, a, b, c, shade);
        drawTriangle(color, zbuf, size, a, c, d, shade);
    };

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            if (!occupied(alpha, size, x, y))
                continue;
            if (!occupied(alpha, size, x - 1, y))
                side(x, y, x, y + 1, -1, 0);
            if (!occupied(alpha, size, x + 1, y))
                side(x + 1, y, x + 1, y + 1, 1, 0);
            if (!occupied(alpha, size, x, y - 1))
                side(x, y, x + 1, y, 0, 1);
            if (!occupied(alpha, size, x, y + 1))
                side(x, y + 1, x + 1, y + 1, 0, -1);
        }
    }

    for (let y = 0; y < size - 1; y++) {
        for (let x = 0; x < size - 1; x++) {
            const a00 = occupied(alpha, size, x, y);
            const a10 = occupied(alpha, size, x + 1, y);
            const a01 = occupied(alpha, size, x, y + 1);
            const a11 = occupied(alpha, size, x + 1, y + 1);
            if (!a00 && !a10 && !a01 && !a11)
                continue;
            const p00 = vertex(x, y, 0);
            const p10 = vertex(x + 1, y, 0);
            const p01 = vertex(x, y + 1, 0);
            const p11 = vertex(x + 1, y + 1, 0);
            drawTriangle(color, zbuf, size, p00, p10, p11, (u, v, w) =>
                shadeFront(x + v + w, y + w));
            drawTriangle(color, zbuf, size, p00, p11, p01, (u, v, w) =>
                shadeFront(x + v, y + v + w));
        }
    }

    // Contact shadow under the extruded silhouette.
    const shadow = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++)
        shadow[i] = color[i * 4 + 3] / 255;
    const blurred = boxBlurAlpha(shadow, size, Math.max(2, Math.round(size * 0.035)));
    const out = new Uint8ClampedArray(size * size * 4);
    const shadowDx = Math.round(size * 0.018);
    const shadowDy = Math.round(size * 0.045);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const sx = x - shadowDx;
            const sy = y - shadowDy;
            const cover = (sx >= 0 && sy >= 0 && sx < size && sy < size) ? blurred[sy * size + sx] : 0;
            const i = (y * size + x) * 4;
            const srcA = color[i + 3] / 255;
            const shadowA = cover * 0.42 * (1 - srcA);
            const outA = srcA + shadowA;
            if (outA <= 0)
                continue;
            out[i] = (color[i] * srcA) / outA;
            out[i + 1] = (color[i + 1] * srcA) / outA;
            out[i + 2] = (color[i + 2] * srcA) / outA;
            out[i + 3] = outA * 255;
        }
    }
    return {width: size, height: size, data: out};
}

export function renderIcon3DAnimation(src, srcW, srcH, options = {}) {
    const frames = [];
    const count = options.frames ?? ICON3D_FRAMES;
    for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0.5 : i / (count - 1);
        const yaw = mix(-28, 12, t);
        const pitch = 10 + Math.sin(t * Math.PI) * 3;
        frames.push(renderIcon3DFrame(src, srcW, srcH, {...options, yaw, pitch}));
    }
    return frames;
}

export function packSpriteSheet(frames) {
    const size = frames[0].width;
    const width = size * frames.length;
    const data = new Uint8ClampedArray(width * size * 4);
    frames.forEach((frame, index) => {
        for (let y = 0; y < size; y++) {
            const src = frame.data.subarray(y * size * 4, (y + 1) * size * 4);
            data.set(src, (y * width + index * size) * 4);
        }
    });
    return {width, height: size, data, frames: frames.length, size};
}
