// Position the full compositor buffer so only the visible window frame fits
// inside the preview. Client-side shadows may extend beyond any frame edge.
export function previewBufferGeometry(frame, buffer, width, height) {
    const scaleX = width / Math.max(1, frame.width);
    const scaleY = height / Math.max(1, frame.height);
    return {
        x: (buffer.x - frame.x) * scaleX,
        y: (buffer.y - frame.y) * scaleY,
        width: buffer.width * scaleX,
        height: buffer.height * scaleY,
    };
}

// Choose a grid that maximizes the visible window area while keeping every
// preview, including its caption, inside the available monitor space.
export function overviewLayout(windows, area) {
    if (!windows.length || area.width <= 0 || area.height <= 0)
        return {columns: 0, items: []};

    const gap = Math.min(24, Math.floor(Math.min(area.width, area.height) /
        (2 * Math.ceil(Math.sqrt(windows.length)))));
    let best = null;
    for (let columns = 1; columns <= windows.length; columns++) {
        const rows = Math.ceil(windows.length / columns);
        const cellWidth = (area.width - (columns - 1) * gap) / columns;
        const cellHeight = (area.height - (rows - 1) * gap) / rows;
        if (cellWidth <= 0 || cellHeight <= 0)
            continue;
        const captionHeight = Math.min(32, cellHeight * 0.22);
        const sizes = windows.map(({width, height}) => {
            width = Math.max(1, width);
            height = Math.max(1, height);
            const scale = Math.min(cellWidth / width, (cellHeight - captionHeight) / height);
            return {width: width * scale, height: height * scale};
        });
        const score = sizes.reduce((sum, size) => sum + size.width * size.height, 0);
        if (!best || score > best.score)
            best = {columns, cellHeight, captionHeight, sizes, score};
    }

    const {columns, cellHeight, captionHeight, sizes} = best;
    const items = sizes.map((size, index) => {
        const row = Math.floor(index / columns);
        const column = index % columns;
        const rowSizes = sizes.slice(row * columns, (row + 1) * columns);
        const rowWidth = rowSizes.reduce((sum, item) => sum + item.width, 0) + (rowSizes.length - 1) * gap;
        const offset = rowSizes.slice(0, column).reduce((sum, item) => sum + item.width, 0) + column * gap;
        return {...size, captionHeight,
            x: area.x + (area.width - rowWidth) / 2 + offset,
            y: area.y + row * (cellHeight + gap) + (cellHeight - size.height - captionHeight) / 2};
    });
    return {columns, items};
}
