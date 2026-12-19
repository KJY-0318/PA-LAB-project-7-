// A resized layout already makes room for the keyboard. Only pad an obscured layout.
export function editorKeyboardInset(focused, mobile, layoutHeight, viewport) {
  if (!focused || !mobile || !viewport) return 0;
  // Account for pinch zoom and ignore small changes from browser toolbars.
  const covered = Math.round(layoutHeight - viewport.height * (viewport.scale || 1));
  return covered >= 100 ? covered : 0;
}
