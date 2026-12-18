export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const mix = (start, end, amount) => start + (end - start) * amount;
export const smoothstep = value => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
};

// Compact cosine bell. Its derivative is zero at the centre and both edges.
export function magnify(distance, radius, peak) {
    const t = Math.min(1, Math.abs(distance) / radius);
    return 1 + (peak - 1) * (1 + Math.cos(Math.PI * t)) / 2;
}

// Analytical critically damped spring, independent of frame rate.
export function spring(state, target, dt, frequency = 24) {
    const error = state.value - target;
    const slope = state.velocity + frequency * error;
    const decay = Math.exp(-frequency * dt);
    state.value = target + (error + slope * dt) * decay;
    state.velocity = (state.velocity - frequency * slope * dt) * decay;
    return state.value;
}

export function bounce(seconds, amplitude, settling = 1) {
    const phase = seconds / 0.72;
    const envelope = 0.65 + 0.35 * Math.exp(-seconds * 1.5);
    return amplitude * envelope * settling * Math.sin(Math.PI * (phase % 1)) ** 2;
}

// A dock is laid out in stable, unmagnified coordinates. Keep the point under
// the cursor anchored as the bell expands, except at physical monitor edges.
export function dockGeometry(items, size, gap, padding, available, pointer, peak, radius, strength) {
    const measure = scales => items.reduce((width, item, i) =>
        width + (item.separator ? gap : size * scales[i]) + (i ? gap : 0), 2 * padding);
    const natural = measure(items.map(() => 1));
    const origin = (available - natural) / 2;
    let x = origin + padding;
    const centers = items.map(item => {
        const width = item.separator ? gap : size;
        const center = x + width / 2;
        x += width + gap;
        return center;
    });
    let scales = centers.map((center, i) => items[i].separator ? 1 :
        mix(1, magnify(center - pointer, radius, peak), strength));
    const expanded = measure(scales);
    if (expanded > available && expanded > natural) {
        const fraction = clamp((available - natural) / (expanded - natural), 0, 1);
        scales = scales.map(scale => mix(1, scale, fraction));
    }
    const width = measure(scales);
    let offset = padding;
    const positions = items.map((item, i) => {
        const w = item.separator ? gap : size * scales[i];
        const center = offset + w / 2;
        offset += w + gap;
        return center;
    });
    const anchors = [origin, ...centers, origin + natural];
    const mapped = [0, ...positions, width];
    const p = clamp(pointer, origin, origin + natural);
    let index = anchors.findIndex((anchor, i) => i > 0 && p <= anchor);
    if (index < 1)
        index = 1;
    const t = (p - anchors[index - 1]) / (anchors[index] - anchors[index - 1]);
    const anchor = mix(mapped[index - 1], mapped[index], t);
    const left = clamp(mix((available - width) / 2, p - anchor, strength), 0, Math.max(0, available - width));
    return {left, width, scales, centers: positions.map(center => center + left), baseCenters: centers};
}

// The lower edge funnels first. Horizontal compression travels up the mesh;
// the final rectangle matches the icon in both axes, including its aspect ratio.
export function genieVertex(x, y, width, height, target, progress) {
    const t = smoothstep(progress);
    const u = x / width;
    const v = y / height;
    const funnel = smoothstep(clamp(t + 0.65 * v * Math.sin(Math.PI * t), 0, 1));
    const targetX = target.x + u * target.width;
    const targetY = target.y + v * target.height;
    return {x: mix(x, targetX, funnel), y: mix(y, targetY, t)};
}

export function intersects(a, b) {
    return a.x < b.x + b.width && a.x + a.width > b.x &&
        a.y < b.y + b.height && a.y + a.height > b.y;
}
