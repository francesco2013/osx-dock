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

// Settings, preferences and compositor animations share the same mode data.
export const WINDOW_ANIMATIONS = Object.freeze({
    genie: {label: 'Genie', description: 'Pinches into a curved funnel, then glides into the dock.', duration: 420, mesh: true},
    scale: {label: 'Scale', description: 'Smooth, centered compression and expansion.', duration: 260},
    suck: {label: 'Suck', description: 'A quick, asymmetric pull toward the dock icon.', duration: 350, mesh: true},
    ripple: {label: 'Liquid Ripple', description: 'Gentle flowing waves while the window contracts.', duration: 420, mesh: true},
    fold: {label: 'Accordion Fold', description: 'A sequence of clean geometric pleats.', duration: 360, mesh: true},
    'spring-zoom': {label: 'Spring Zoom', description: 'A damped zoom with a small settling bounce on restore.', duration: 300},
    system: {label: 'System style', description: 'A short GNOME-style scale transition anchored to the dock.', duration: 250},
});

// Quintic easing is C2 continuous at both ends: velocity and acceleration
// approach zero, including when a path is played backwards.
export function smootherstep(value) {
    const t = clamp(value, 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
}

// A normalized critical-damping step with an eased terminal segment. This
// preserves the spring's snappy response while landing at exactly 1 at t=1.
const SPRING_RATE = 8;
const SPRING_NORMALIZATION = 1 - (1 + SPRING_RATE) * Math.exp(-SPRING_RATE);

export function criticalStep(value) {
    const t = clamp(value, 0, 1);
    const time = SPRING_RATE * t;
    const response = (1 - (1 + time) * Math.exp(-time)) / SPRING_NORMALIZATION;
    return mix(response, 1, smootherstep((t - 0.78) / 0.22));
}

// Phase is 0 for a full window and 1 for the dock rectangle. A negative
// spring phase is a small overshoot around the window's original center.
// Both directions can resume from any intermediate phase after interruption.
export function windowPhase(mode, start, end, progress) {
    const t = clamp(progress, 0, 1);
    if (t === 0)
        return start;
    if (t === 1)
        return end;
    if (mode !== 'spring-zoom')
        return mix(start, end, t);
    const phase = mix(start, end, criticalStep(t));
    if (end !== 0 || start <= 0)
        return phase;
    const pulse = Math.sin(Math.PI * clamp((t - 0.68) / 0.32, 0, 1));
    return phase - 0.018 * start * pulse * pulse;
}

export function windowOpacity(phase) {
    // Keep the entire funnel solid, then disappear as it enters the icon.
    return Math.round(255 * (1 - smootherstep((phase - 0.96) / 0.04)));
}

// Fill a reusable record in window-local coordinates. Position is derived
// from the moving center and the exact independently interpolated bounds.
export function windowTransform(mode, phase, width, height, target, out) {
    const p = clamp(phase, 0, 1);
    const zoom = mode === 'spring-zoom' ? p : mode === 'system' ? smoothstep(p) : smootherstep(p);
    const travel = mode === 'spring-zoom' ? smoothstep(p) : zoom;
    const overshoot = mode === 'spring-zoom' ? Math.min(phase, 0) : 0;
    const w = mix(width, target.width, zoom) - width * overshoot;
    const h = mix(height, target.height, zoom) - height * overshoot;
    const cx = mix(width / 2, target.x + target.width / 2, travel);
    const cy = mix(height / 2, target.y + target.height / 2, travel);
    out.x = cx - w / 2;
    out.y = cy - h / 2;
    out.scaleX = w / width;
    out.scaleY = h / height;
    out.opacity = windowOpacity(phase);
}

// Each mesh row is [left, width, y, horizontal skew]. A regular mesh is
// affine across a row, with optional bounded asymmetric stretch for Suck.
// Precompute 41 rows per frame; the vertex callback does only arithmetic.
export const MESH_ROWS = 40;
export const MESH_COLUMNS = 12;
export const MESH_STRIDE = 4;

// Clutter.DeformEffect receives the padded offscreen texture in resource
// pixels, whereas the paint volume and dock rectangle are actor-local
// logical pixels. On a 125% display Mutter may use a 2x resource scale.
// Convert the destination to texture units before deforming the vertices.
export function meshTextureTarget(width, height, sourceWidth, sourceHeight, paint, target, resourceScale, out) {
    const scale = resourceScale > 0 ? resourceScale : 1;
    const originX = paint.x - (width / scale - paint.width) / 2;
    const originY = paint.y - (height / scale - paint.height) / 2;
    const scaleX = target.width / sourceWidth;
    const scaleY = target.height / sourceHeight;
    out.x = (target.x - originX * (1 - scaleX)) * scale;
    out.y = (target.y - originY * (1 - scaleY)) * scale;
    out.width = width * scaleX;
    out.height = height * scaleY;
    out.originX = originX;
    out.originY = originY;
}

export function meshBounds(mesh, rows, out) {
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (let row = 0; row <= rows; row++) {
        const index = row * MESH_STRIDE;
        left = Math.min(left, mesh[index]);
        right = Math.max(right, mesh[index] + mesh[index + 1]);
        top = Math.min(top, mesh[index + 2]);
        bottom = Math.max(bottom, mesh[index + 2]);
    }
    out.x1 = left;
    out.x2 = right;
    out.y1 = top;
    out.y2 = bottom;
}

function setRow(mesh, row, center, width, y, skew = 0) {
    const index = row * MESH_STRIDE;
    mesh[index] = center - width / 2;
    mesh[index + 1] = width;
    mesh[index + 2] = y;
    mesh[index + 3] = skew;
}

function fillRect(mesh, rows, x, y, width, height) {
    for (let row = 0; row <= rows; row++)
        setRow(mesh, row, x + width / 2, width, y + height * row / rows);
}

export function prepareMeshFrame(mode, phase, width, height, target, mesh, rows = MESH_ROWS) {
    const p = clamp(phase, 0, 1);
    if (p === 0) {
        fillRect(mesh, rows, 0, 0, width, height);
        return;
    }
    if (p === 1) {
        fillRect(mesh, rows, target.x, target.y, target.width, target.height);
        return;
    }

    const sourceX = width / 2;
    const sourceY = height / 2;
    const targetX = target.x + target.width / 2;
    const targetY = target.y + target.height / 2;
    const down = targetY >= sourceY;
    const t = smootherstep(p);

    switch (mode) {
    case 'genie': {
        // The edge nearest the dock pinches first; an S-curve carries that
        // narrowing up the window while the second phase glides/compresses.
        const near = smootherstep(p / 0.65);
        const far = smootherstep((p - 0.24) / 0.76);
        const glide = smootherstep((p - 0.12) / 0.88);
        for (let row = 0; row <= rows; row++) {
            const v = row / rows;
            const edge = smoothstep(down ? v : 1 - v);
            const pinch = mix(far, near, edge);
            const center = mix(sourceX, targetX, mix(pinch, glide, 0.12));
            const rowWidth = mix(width, target.width, pinch);
            const y = mix(height * v, target.y + target.height * v, glide);
            setRow(mesh, row, center, rowWidth, y);
        }
        break;
    }
    case 'suck': {
        // Pull the nearest edge toward the target ahead of the other edge,
        // stretching the rows and one side of the window as it is drawn in.
        const pull = smootherstep(p / 0.78);
        const tail = smootherstep((p - 0.18) / 0.82);
        const envelope = Math.sin(Math.PI * p) ** 2;
        const side = (targetX - sourceX) / (width + Math.abs(targetX - sourceX));
        const direction = down ? 1 : -1;
        const stretch = height * 0.13 * envelope * (1 - t);
        const rowHeight = mix(height, target.height, t) + stretch;
        const centerY = mix(sourceY, targetY, t);
        for (let row = 0; row <= rows; row++) {
            const v = row / rows;
            const edge = down ? v : 1 - v;
            const pinch = mix(tail, pull, edge);
            const center = mix(sourceX, targetX, pinch);
            const rowWidth = mix(width, target.width, pinch);
            const bent = v + direction * 0.42 * envelope * v * (1 - v);
            const y = centerY + (bent - 0.5) * rowHeight;
            setRow(mesh, row, center, rowWidth, y, side * 0.34 * envelope);
        }
        break;
    }
    case 'ripple': {
        const envelope = Math.sin(Math.PI * p) ** 2;
        const centerX = mix(sourceX, targetX, t);
        const centerY = mix(sourceY, targetY, t);
        const rowWidth = mix(width, target.width, t);
        const rowHeight = mix(height, target.height, t);
        for (let row = 0; row <= rows; row++) {
            const v = row / rows;
            const wave = Math.sin(2 * Math.PI * (v - 0.75 * p));
            const center = centerX + rowWidth * 0.07 * envelope * wave;
            const w = rowWidth * (1 + 0.06 * envelope * wave);
            const bent = v + 0.26 * envelope * Math.sin(2 * Math.PI * v) / (2 * Math.PI);
            setRow(mesh, row, center, w, centerY + (bent - 0.5) * rowHeight);
        }
        break;
    }
    case 'fold': {
        // Four accordion pleats stay aligned to the 40-row mesh. Compress
        // alternating panels without reversing row order or introducing Z.
        const envelope = Math.sin(Math.PI * p) ** 2;
        const centerX = mix(sourceX, targetX, t);
        const centerY = mix(sourceY, targetY, t);
        const rowWidth = mix(width, target.width, t);
        const rowHeight = mix(height, target.height, t);
        const folds = 4;
        for (let row = 0; row <= rows; row++) {
            const v = row / rows;
            const edge = down ? v : 1 - v;
            const fraction = edge * folds % 1;
            const pleat = 1 - Math.abs(2 * fraction - 1);
            const inward = down ? 1 : -1;
            const bent = v + inward * 0.78 * envelope * pleat / (2 * folds);
            const w = rowWidth * (1 - 0.16 * envelope * pleat);
            setRow(mesh, row, centerX, w, centerY + (bent - 0.5) * rowHeight);
        }
        break;
    }
    default:
        throw new Error(`Unknown mesh animation: ${mode}`);
    }
}

// No allocations, trigonometry, or per-vertex calls into the compositor.
// The vertex is the original Clutter texture vertex, mutated in place.
export function deformMeshVertex(mesh, rows, width, height, vertex) {
    const index = Math.round(rows * clamp(vertex.y / height, 0, 1)) * MESH_STRIDE;
    const u = vertex.x / width;
    const stretched = u + mesh[index + 3] * u * (1 - u);
    vertex.x = mesh[index] + stretched * mesh[index + 1];
    vertex.y = mesh[index + 2];
}

export function intersects(a, b) {
    return a.x < b.x + b.width && a.x + a.width > b.x &&
        a.y < b.y + b.height && a.y + a.height > b.y;
}
