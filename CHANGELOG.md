# Changelog

All notable changes to Floating Dock are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Optional **3D animated icons** (`icon-3d`). When enabled in Preferences, Floating Dock generates a 3D extruded icon from each app's local flat icon the first time that app appears, caches the animation frames under the user cache directory, and reuses them on later launches. Flat icons remain the default and the fallback if generation fails.

## [1.4.2] - 2026-12-31

### Changed
- Dock background is now one seamless rounded panel: blur fills the whole pill, clipped to the rounded corners; slightly more transparent glass.

## [1.4.1] - 2026-12-21

### Changed
- **Refreshed README**: rewritten documentation showcasing the current v1.4.0 feature set.

### Added
- **7 new `1600×900` screenshots**: light and dark frosted glass, Firefox and Opera window overviews, Trash menu and emptied Trash, and Preferences.
- **4 new 60 fps action videos**: dock magnification, multi-window overview with v1.4.0 hover zoom and live close button, emptying the Trash, and all 7 minimize & restore effects.

## [1.4.0] - 2026-12-21

### Changed
- **GNOME Overview-style window previews**: removed the blue hover contour border in the application window overview in favor of a smooth centered hover zoom (with sibling raise and reduced-motion support) and subtle frame shadow.
- **Refined dock glass translucency**: tuned light and dark frosted-glass pill opacity for a cleaner translucent look.

### Added
- **In-overview window close button**: hovering or focusing a window preview reveals a circular top-right `×` button that closes the window without activating it, re-laying out remaining previews in place and dismissing the overview automatically when the last window closes.
- Unit tests verifying the updated overview stylesheet rules, hover zoom, close button, and unmanaged window signal cleanup.

## [1.3.1] - 2026-12-20

### Fixed
- **Window overview outlines now match the visible window frames**: previews are sized from each window's frame instead of its compositor buffer, so client-side shadows no longer shrink or offset the preview, and the highlight outline sits exactly on the window edge.
- The fallback app icon (shown when a live preview is unavailable) is now centered precisely inside its preview.

### Added
- Unit tests for preview buffer geometry with client-side shadows.

## [1.3.0] - 2026-12-20

### Added
- A **Window overview** multi-window click mode that presents every open window of the selected app in a non-overlapping layout over the desktop wallpaper. Select a preview to activate its window, including minimized windows or those on another workspace.

### Changed
- Window overview is now the default multi-window click mode. Show all windows, Window previews and Cycle windows remain available in Preferences.

## [1.2.0] - 2026-12-20

### Added
- A **Multiple-window click** preference (`multi-window-click`) with Show all windows, Window previews and Cycle windows modes. Changes apply immediately.
- Unit and compositor smoke tests for the three multi-window click modes, including simultaneous restore animations and MRU stacking.

### Changed
- Clicking an app with multiple windows now restores and raises its windows on the current workspace by default, focusing the most recently used window. If none are on the current workspace, the app's windows are restored across workspaces and its most recently used window is activated.

## [1.1.1] - 2026-12-19

### Fixed
- **Running indicators are now clearly visible and show one dot per open window**: apps with several windows display a matching row of dots (scaled to fit the icon width), instead of a single faint 5 px dot.
- **Higher-contrast indicator styling**: dots have a white outline and drop shadow in light mode and an inverted fill in dark mode, so they stand out on any wallpaper; the focused app's dots are highlighted in accent blue.

### Added
- Unit tests for per-window indicator counts and layout (`tests/indicators.test.js`).

## [1.1.0] - 2026-12-19

### Added
- **Four new dock-anchored window animations** alongside upgraded **Genie** and **Scale** effects (plus **System style**):
  - **Suck** (`suck`): quick, asymmetric pull toward the dock icon.
  - **Liquid Ripple** (`ripple`): gentle flowing waves while the window contracts.
  - **Accordion Fold** (`fold`): clean geometric pleats folding into and out of the dock.
  - **Spring Zoom** (`spring-zoom`): critically damped zoom with a subtle settling bounce on restore.
- **Dock-anchored open and close animations** (`map` and `destroy`) in addition to minimize and restore, for both pinned and unpinned applications. Unpinned app icons stay in place until their last window finishes closing.
- **Automatic display resolution and HiDPI / fractional scaling adaptation**:
  - Mesh deformation coordinates and paint-volume bounds convert dynamically between actor-local logical coordinates and Mutter's live offscreen `resource_scale` on every frame (supporting 100%, 125%, 150%, 175%, 200%, 300%, and mixed multi-monitor scales).
  - Listens to `St.ThemeContext` `scale-factor` changes alongside `monitors-changed` so docks rebuild and active effects settle automatically when resolution or scaling changes mid-session without restarting GNOME Shell.
- **Window animation demo videos and documentation**:
  - Added short 30 fps MP4 and 20 fps GIF demos for all six custom effects under `docs/demo/effects/`.
  - Added `docs/animations.md` detailing all seven animation modes, dock-anchoring behavior, and scaling adaptation.
- **Expanded test coverage**:
  - Unit tests covering all animation modes and fractional/integer resource scales (`1×` through `3×`).
  - Headless Wayland smoke tests verifying rendered dock-end pixel bounds for pinned and unpinned apps across all modes and operations, plus `./scripts/smoke-test.sh --fractional` testing 125% scaling on a `5120x1440@120Hz` virtual display and live runtime scale switches (`125% → 200% → 100%`).

### Fixed
- Expanded `FloatingDockMeshEffect` paint-volume bounds (`vfunc_modify_paint_volume`) and compensated for offscreen texture padding so deformed meshes reaching into the dock are never clipped mid-flight.
- Prevented native GNOME Shell open/close animations from racing with or overriding Floating Dock's dock-anchored transitions while preserving clean Shell window bookkeeping.
- Kept dock layout stable during minimize and revealed hidden docks automatically during transitions.

## [1.0.0] - 2026-12-18

### Added
- Initial release of Floating Dock for GNOME Shell 50 (Wayland).
- Translucent frosted glass pill with `Shell.BlurEffect` and automatic light/dark mode styling.
- Continuous cosine-bell lens magnification with analytical critically damped springs (refresh-rate independent across 60 Hz, 120 Hz, and higher).
- Native Ubuntu/GNOME icon theme integration, app favorites, drag-to-reorder/unpin, Trash with native Nautilus confirmation dialog, and Show Applications launcher.
- Minimized window thumbnails beside running apps with click-to-restore.
- Genie, Scale, and System window minimize/restore animations.
- Always show, Dodge active window, and Auto-hide visibility modes, automatic fullscreen hiding, and multi-monitor support.
- GTK4 / Adwaita preferences window, GSettings CLI schema, and safe reversible `install.sh` / `uninstall.sh` scripts.
