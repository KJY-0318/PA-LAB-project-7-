/** Homepage popular tags show at most this many, already ranked by post count. */
export const POPULAR_TAG_DISPLAY_CAP = 10;

export function popularTagPool(tags) {
  const list = Array.isArray(tags) ? tags : [];
  return list.slice(0, POPULAR_TAG_DISPLAY_CAP);
}

/** How many tag widths fit on one line without clipping the last tag. */
export function visibleTagCount(widths, available, gap = 0) {
  const list = Array.isArray(widths) ? widths : [];
  const space = Number(available) || 0;
  const gutter = Number(gap) || 0;
  let used = 0;
  let count = 0;
  for (const raw of list) {
    const width = Number(raw) || 0;
    const next = count === 0 ? width : used + gutter + width;
    if (next > space + 0.5) break;
    used = next;
    count += 1;
  }
  return count;
}

/** How many preset tags fit on one mobile row. Desktop uses the full list. */
export function mobileTagLimit(width) {
  const value = Number(width) || 0;
  if (value >= 640) return Number.POSITIVE_INFINITY;
  if (value < 360) return 3;
  if (value < 480) return 4;
  return 5;
}

export function tagsForCollapsedRow(presets, limit, selected) {
  const list = Array.isArray(presets) ? presets : [];
  if (!Number.isFinite(limit) || limit >= list.length) return list;
  const visible = list.slice(0, limit);
  if (selected && list.includes(selected) && !visible.includes(selected)) {
    return [selected, ...visible.slice(0, Math.max(0, limit - 1))];
  }
  return visible;
}
