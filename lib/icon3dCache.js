import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {
    ICON3D_FRAMES, ICON3D_VERSION, cacheFileName, packSpriteSheet,
    renderIcon3DFrame,
} from './icon3d.js';

function pixbufToRgba(pixbuf) {
    let source = pixbuf;
    if (!source.get_has_alpha())
        source = source.add_alpha(false, 0, 0, 0);
    const width = source.get_width();
    const height = source.get_height();
    const rowstride = source.get_rowstride();
    const pixels = source.get_pixels();
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const si = y * rowstride + x * 4;
            const di = (y * width + x) * 4;
            data[di] = pixels[si];
            data[di + 1] = pixels[si + 1];
            data[di + 2] = pixels[si + 2];
            data[di + 3] = pixels[si + 3];
        }
    }
    return {width, height, data};
}

function rgbaToPixbuf(image) {
    const pixbuf = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, image.width, image.height);
    const rowstride = pixbuf.get_rowstride();
    const pixels = pixbuf.get_pixels();
    for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
            const si = (y * image.width + x) * 4;
            const di = y * rowstride + x * 4;
            pixels[di] = image.data[si];
            pixels[di + 1] = image.data[si + 1];
            pixels[di + 2] = image.data[si + 2];
            pixels[di + 3] = image.data[si + 3];
        }
    }
    return pixbuf;
}

function framesFromSheet(sheet, size, count) {
    const frames = [];
    for (let i = 0; i < count; i++)
        frames.push(sheet.new_subpixbuf(i * size, 0, size, size));
    return frames;
}

function loadIconPixbuf(gicon, size) {
    if (!gicon)
        return null;
    try {
        if (gicon instanceof Gio.FileIcon) {
            const path = gicon.get_file()?.get_path();
            if (path)
                return GdkPixbuf.Pixbuf.new_from_file_at_scale(path, size, size, true);
        }
    } catch (_error) {
        // Fall through to the icon theme lookup.
    }
    const flags = St.IconLookupFlags.FORCE_SIZE;
    try {
        const theme = St.IconTheme.new();
        const info = theme.lookup_by_gicon(gicon, size, flags);
        const pixbuf = info?.load_icon();
        if (pixbuf)
            return pixbuf;
    } catch (_error) {
        // Some GIcons only resolve by name.
    }
    try {
        const names = gicon instanceof Gio.ThemedIcon ? gicon.get_names() : [];
        const theme = St.IconTheme.new();
        for (const name of names) {
            try {
                const pixbuf = theme.load_icon(name, size, flags);
                if (pixbuf)
                    return pixbuf;
            } catch (_error) {
                // Try the next fallback name.
            }
        }
    } catch (_error) {
        return null;
    }
    return null;
}

function yawForFrame(index, count) {
    const t = count === 1 ? 0.5 : index / (count - 1);
    return {
        yaw: -28 + 40 * t,
        pitch: 10 + Math.sin(t * Math.PI) * 3,
    };
}

export class Icon3DCache {
    constructor() {
        this.memory = new Map();
        this.pending = new Map();
        this.queue = [];
        this.idle = 0;
        this.directory = GLib.build_filenamev([GLib.get_user_cache_dir(), 'floating-dock', 'icon-3d']);
        try {
            GLib.mkdir_with_parents(this.directory, 0o755);
        } catch (_error) {
            // Icons can still be generated in memory if the cache directory is unavailable.
        }
    }

    request(key, gicon, size, theme, callback) {
        const cached = this.memory.get(key);
        if (cached?.complete) {
            callback(cached);
            return;
        }
        const waiters = this.pending.get(key);
        if (waiters) {
            waiters.push(callback);
            if (cached)
                callback(cached);
            return;
        }
        this.pending.set(key, [callback]);
        if (cached)
            callback(cached);
        this.queue.push({key, gicon, size, theme, frames: [], source: null, next: 0});
        this.pump();
    }

    notify(key, asset) {
        if (asset)
            this.memory.set(key, asset);
        const waiters = this.pending.get(key) ?? [];
        for (const callback of waiters)
            callback(asset);
        if (!asset || asset.complete)
            this.pending.delete(key);
    }

    pump() {
        if (this.idle || !this.queue.length)
            return;
        this.idle = GLib.idle_add(GLib.PRIORITY_LOW, () => {
            this.idle = 0;
            const job = this.queue[0];
            if (!job)
                return GLib.SOURCE_REMOVE;
            try {
                this.step(job);
            } catch (_error) {
                this.queue.shift();
                this.notify(job.key, this.memory.get(job.key) ?? null);
            }
            this.pump();
            return GLib.SOURCE_REMOVE;
        });
    }

    step(job) {
        if (!job.source && !job.frames.length) {
            const cached = this.readDisk(job);
            if (cached) {
                this.queue.shift();
                this.notify(job.key, cached);
                return;
            }
            const pixbuf = loadIconPixbuf(job.gicon, Math.max(job.size, 96));
            if (!pixbuf) {
                this.queue.shift();
                this.notify(job.key, null);
                return;
            }
            job.source = pixbufToRgba(pixbuf);
            const rest = renderIcon3DFrame(job.source.data, job.source.width, job.source.height, {
                size: job.size, supersample: 2,
            });
            const sheet = rgbaToPixbuf(packSpriteSheet([rest]));
            this.notify(job.key, {
                path: null, sheet, frames: framesFromSheet(sheet, job.size, 1), size: job.size, complete: false,
            });
            return;
        }
        if (job.next < ICON3D_FRAMES) {
            const pose = yawForFrame(job.next, ICON3D_FRAMES);
            job.frames.push(renderIcon3DFrame(job.source.data, job.source.width, job.source.height, {
                size: job.size, supersample: 2, yaw: pose.yaw, pitch: pose.pitch,
            }));
            job.next += 1;
            return;
        }
        const sheetImage = packSpriteSheet(job.frames);
        const sheet = rgbaToPixbuf(sheetImage);
        const path = GLib.build_filenamev([this.directory, cacheFileName({id: job.key, theme: job.theme, size: job.size})]);
        try {
            sheet.savev(path, 'png', [], []);
        } catch (_error) {
            // The in-memory frames still work if the cache directory is unwritable.
        }
        this.queue.shift();
        this.notify(job.key, {
            path, sheet, frames: framesFromSheet(sheet, job.size, job.frames.length), size: job.size, complete: true,
        });
    }

    readDisk(job) {
        const path = GLib.build_filenamev([this.directory, cacheFileName({id: job.key, theme: job.theme, size: job.size})]);
        const file = Gio.File.new_for_path(path);
        if (!file.query_exists(null))
            return null;
        try {
            const sheet = GdkPixbuf.Pixbuf.new_from_file(path);
            const frameSize = sheet.get_height();
            const count = Math.max(1, Math.round(sheet.get_width() / Math.max(1, frameSize)));
            if (frameSize > 0 && count >= 1) {
                return {
                    path, sheet, frames: framesFromSheet(sheet, frameSize, count), size: frameSize, complete: true,
                };
            }
        } catch (_error) {
            try {
                file.delete(null);
            } catch (_deleteError) {
                // Regeneration still proceeds if the stale file cannot be removed.
            }
        }
        return null;
    }

    destroy() {
        if (this.idle)
            GLib.source_remove(this.idle);
        this.idle = 0;
        this.queue.length = 0;
        this.pending.clear();
        this.memory.clear();
    }
}

export function icon3DCacheKey({id, gicon, theme, size}) {
    const iconId = gicon?.to_string?.() ?? id;
    return `${id}|${iconId}|${theme}|${size}|${ICON3D_VERSION}`;
}
