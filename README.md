<h1 align="center">Floating Dock</h1>

<p align="center"><strong>A macOS-inspired floating frosted-glass dock for GNOME Shell 50 on Wayland.</strong></p>

<p align="center">
  <img src="docs/media/badge-gnome-shell.svg" alt="GNOME Shell 50">
  <img src="docs/media/badge-wayland-hidpi.svg" alt="Wayland and HiDPI">
  <img src="docs/media/badge-frosted-glass.svg" alt="Frosted glass">
  <img src="docs/media/badge-gtk4.svg" alt="GTK4 preferences">
</p>

![Floating Dock with real Firefox and Opera windows, magnified Firefox icon, running indicators, and frosted light glass](docs/media/hero-dock-light.png)

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#action-demos--gallery">Action Demos &amp; Gallery</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#using-the-dock">Controls</a> ·
  <a href="#preferences">Preferences</a> ·
  <a href="#architecture">Architecture</a>
</p>

## Features

| Feature | What it does |
| --- | --- |
| **Frosted glass** | Live `Shell.BlurEffect` backdrop blur with translucent light and dark glass tints, fine edge highlights, and floating shadows that follow the GNOME color scheme. |
| **Fluid magnification** | Continuous cosine-lens magnification driven by frame-clock-synchronized, critically damped springs for silky-smooth motion across refresh rates. |
| **Multi-window overview** | Clicking a running app with multiple windows displays all of its windows together in an adaptive non-overlapping grid with GNOME Overview-style `1.04×` centered hover zoom and an in-place top-right circular `×` close button. |
| **Native app icons & Trash** | Uses the active GNOME icon theme, favorites, running apps, per-window running indicators (with a blue focused-app indicator), minimized window thumbnails, native Trash menu, and Show Applications. |
| **Optional 3D animated icons** | When enabled, each app icon is generated on the fly from its local flat artwork as a shaded 3D sprite with idle and hover motion, then cached for reuse. |
| **Seven window effects** | Dock-anchored open, minimize, restore, and close animations (**Genie**, **Scale**, **Suck**, **Liquid Ripple**, **Accordion Fold**, **Spring Zoom**, and **System style**) with rapid-reversal support and reduced-motion respect. |
| **Flexible visibility** | Always show, dodge the active window, or auto-hide with bottom-edge reveal. Fullscreen windows automatically hide the dock on their monitor. |
| **Wayland & HiDPI** | Primary-monitor or all-monitor placement with automatic logical-to-physical coordinate conversion across `100%`–`300%` and fractional scaling. |
| **Native preferences** | Clean GTK4 and libadwaita preferences window backed by GSettings with zero external runtime dependencies. |

## Action Demos & Gallery

All screenshots and 60 fps videos below were captured in an isolated GNOME Shell 50 Wayland session at **1600 × 900** using real **Firefox** and **Opera** windows.

### Dock magnification & frosted glass

<p align="center">
  <a href="docs/media/dock-magnification.mp4"><img src="docs/media/dock-magnification.gif" alt="Smooth cosine-lens dock magnification across pinned apps in light and dark frosted glass" width="100%"></a>
</p>

<p align="center"><a href="docs/media/dock-magnification.mp4"><strong>Watch full-resolution MP4 · 1600 × 900 · 60 fps</strong></a></p>

| Light glass & magnification | Dark glass & running indicators |
| :---: | :---: |
| [![Light glass dock with magnified Firefox icon and tooltip](docs/media/hero-dock-light.png)](docs/media/hero-dock-light.png) | [![Dark glass dock with magnified Opera icon and focused indicator](docs/media/dock-dark-glass.png)](docs/media/dock-dark-glass.png) |
| Frosted light glass with Firefox magnified, per-window dots, and a minimized window thumbnail. | Dark tint with high-contrast running dots and a blue focused-app indicator under Opera. |

### Multi-window overview (hover zoom & live close)

<p align="center">
  <a href="docs/media/window-overview.mp4"><img src="docs/media/window-overview.gif" alt="Multi-window overview showing four Firefox windows, 1.04x centered hover zoom, closing a window live via the top-right close button, and smooth re-layout" width="100%"></a>
</p>

<p align="center"><a href="docs/media/window-overview.mp4"><strong>Watch full-resolution MP4 · 1600 × 900 · 60 fps</strong></a></p>

Clicking a dock icon with multiple open windows arranges all of that app's windows together over the wallpaper with client-side shadows cropped to each window's visible frame. Hovering a preview smoothly scales it to `1.04×` centered (with no border outline) and reveals a GNOME Overview-style circular dark `×` close button at the top-right corner. Clicking `×` closes the window in place and smoothly re-layouts the remaining windows.

| Four Firefox windows (2 × 2 grid) | Three Opera windows (single row) |
| :---: | :---: |
| [![Four real Firefox windows in adaptive grid with 1.04x hover zoom and close button](docs/media/app-window-overview.png)](docs/media/app-window-overview.png) | [![Three real Opera windows side by side with 1.04x hover zoom and close button](docs/media/app-window-overview-opera.png)](docs/media/app-window-overview-opera.png) |
| Four Firefox windows with centered `1.04×` hover zoom and top-right `×` close button. | Three Opera windows displayed side by side with centered hover zoom and close button. |

### Emptying the Trash

<p align="center">
  <a href="docs/media/trash-empty.mp4"><img src="docs/media/trash-empty.gif" alt="Right-clicking the full Trash icon, opening the Trash menu, confirming Empty Trash, and returning to the empty Trash icon" width="100%"></a>
</p>

<p align="center"><a href="docs/media/trash-empty.mp4"><strong>Watch full-resolution MP4 · 1600 × 900 · 60 fps</strong></a></p>

| Trash context menu | Empty Trash state |
| :---: | :---: |
| [![Right-click Trash context menu showing Open Trash and Empty Trash](docs/media/dock-trash-menu.png)](docs/media/dock-trash-menu.png) | [![Dock showing empty Trash icon after emptying Trash](docs/media/dock-trash-empty.png)](docs/media/dock-trash-empty.png) |
| Right-click the Trash icon for **Open Trash** and **Empty Trash…**. | After confirming the native GNOME Files prompt, the icon updates cleanly to empty. |

### All seven window minimize & restore effects

Every effect anchors dynamically to the live stage bounds of the app's dock icon or minimized window thumbnail and adapts automatically to display resolution and fractional scaling.

<p align="center">
  <a href="docs/media/window-effects.mp4"><img src="docs/media/window-effects.gif" alt="All seven Floating Dock minimize and restore effects demonstrated with real Firefox and Opera windows" width="100%"></a>
</p>

<p align="center"><a href="docs/media/window-effects.mp4"><strong>Watch all 7 effects · 1600 × 900 · 60 fps MP4</strong></a> · <a href="docs/animations.md">Animation details</a></p>

| Effect | Setting key | Duration | Motion |
| --- | --- | ---: | --- |
| **Genie** (default) | `genie` | 420 ms | Pinches into a curved funnel and glides into the dock |
| **Scale** | `scale` | 260 ms | Smooth centered compression and expansion |
| **Suck** | `suck` | 350 ms | Quick asymmetric pull toward the dock icon |
| **Liquid Ripple** | `ripple` | 420 ms | Gentle flowing waves while contracting |
| **Accordion Fold** | `fold` | 360 ms | Clean geometric pleats folding into the dock |
| **Spring Zoom** | `spring-zoom` | 300 ms | Critically damped zoom with a subtle settling bounce |
| **System style** | `system` | 250 ms | Crisp GNOME-style scale transition |

### Native GTK4 preferences

[![Floating Dock GTK4 and libadwaita preferences window](docs/media/preferences.png)](docs/media/preferences.png)

## Quick Start

**Requirements**

- GNOME Shell 50 on Wayland.
- `glib-compile-schemas` (provided by `libglib2.0-bin` on Debian and Ubuntu).
- A local checkout of this repository (no root privileges required).

Run from the repository root:

```sh
./install.sh --enable
```

The installer copies the extension into your user extensions directory, compiles its GSettings schema, and enables it. If Ubuntu Dock is active, it is disabled and its previous state is saved for restoration on uninstall.

On a first install, GNOME Shell may need a new session to discover the extension. If activation fails, sign out, sign back in, and run `./install.sh --enable` again.

To install without enabling, or to update an existing installation:

```sh
./install.sh
```

After updating JavaScript files, sign out and back in to reload GNOME Shell's module cache. Stylesheet changes can be reloaded by disabling and re-enabling the extension.

To open preferences from the command line:

```sh
EXTENSION_UUID=$(python3 -c 'import json; print(json.load(open("metadata.json"))["uuid"])')
gnome-extensions prefs "$EXTENSION_UUID"
```

To remove Floating Dock and restore Ubuntu Dock (if previously disabled):

```sh
./uninstall.sh
```

## Using the Dock

| Action | Control |
| --- | --- |
| Magnify and preview app names | Hover or glide across dock icons |
| Launch, focus, or minimize a single-window app | Left-click its icon |
| View and select any open window of an app | Left-click its icon (default for multiple windows) |
| Close a window from the multi-window overview | Hover the preview and click its top-right `×` button |
| Cycle through an app's open windows | Scroll over its dock icon |
| Open a new window | Middle-click the app (where supported) |
| Pin, unpin, quit, or open a window | Right-click for the context menu |
| Reorder pinned favorites | Drag a pinned icon horizontally |
| Unpin a favorite | Drag a pinned icon well above the dock and release |
| Restore a minimized window | Click its minimized thumbnail |
| Open or empty Trash | Left-click to open, or right-click for **Empty Trash…** |
| Show applications | Click the launcher icon or press `Super+A` |

### Multiple-window click modes

The **Multiple-window click** preference controls what happens when you left-click an app icon with more than one open window:

- **Window overview** (`overview`, default) — Displays all open windows of the app (including minimized windows and windows on other workspaces) in an adaptive non-overlapping layout over the wallpaper. Hover a preview for `1.04×` centered zoom and its top-right `×` close button, click a preview to activate it, use Arrow keys / Tab + Enter for keyboard navigation, or press `Escape` / click the background to dismiss.
- **Show all windows** (`show-all`) — Restores and raises the app's windows on the current workspace and focuses the most recently used one (or switches to the workspace where its windows live).
- **Window previews** (`previews`) — Opens a compact thumbnail popup menu directly above the dock icon.
- **Cycle windows** (`cycle`) — Cycles focus through the app's open windows.

## Preferences

Open preferences through GNOME Extensions or `gnome-extensions prefs`:

| Setting | Default | Range or choices |
| --- | --- | --- |
| **Icon size** | `56 px` | `24–96` logical px |
| **Magnification** | `1.65×` | `1.00–2.50×` |
| **Magnification radius** | `150 px` | `48–400` logical px |
| **Minimized window thumbnails** | On | On / Off |
| **Visibility** | Dodge active window | Always show / Dodge active window / Auto-hide |
| **Window animation** | Genie | Genie / Scale / Suck / Liquid Ripple / Accordion Fold / Spring Zoom / System style |
| **Multiple-window click** | Window overview | Window overview / Show all windows / Window previews / Cycle windows |
| **All monitors** | Off | On / Off |
| **3D animated icons** | Off | On / Off |

All settings can also be scripted via `gsettings`:

```sh
SCHEMA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$EXTENSION_UUID/schemas"
gsettings --schemadir "$SCHEMA_DIR" list-recursively org.gnome.shell.extensions.floating-dock

gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock icon-size 64
gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock visibility 'always'
gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock multi-window-click 'overview'
gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock icon-3d true
```

### Glass customization

The dock surface uses `Shell.BlurEffect` (radius `32`, brightness `1.0`) paired with a separate tint layer in [stylesheet.css](stylesheet.css):

| Layer | Light | Dark |
| --- | --- | --- |
| Base glass | `rgba(224, 234, 245, 0.06)` | `rgba(22, 30, 44, 0.08)` |
| Gradient top | `rgba(247, 250, 255, 0.36)` | `rgba(37, 46, 60, 0.42)` |
| Gradient bottom | `rgba(215, 228, 243, 0.22)` | `rgba(26, 34, 47, 0.28)` |
| Running dot | `#172b45` | `#f4f8ff` |
| Focused dot | `#0875df` | `#78c5ff` |

## Architecture

| Component | Responsibility |
| --- | --- |
| [extension.js](extension.js) | Lifecycle, monitor rebuilds, overview dash integration, and window geometry |
| [lib/apps.js](lib/apps.js) | GNOME favorites, app and window tracking, launches, and Trash monitoring |
| [lib/dock.js](lib/dock.js) | Clutter/St layout, backdrop blur, pointer tracking, magnification lens, launch bounce, indicators, and optional 3D icon playback |
| [lib/icon3d.js](lib/icon3d.js) & [lib/icon3dCache.js](lib/icon3dCache.js) | On-the-fly 3D icon rasterizer, yaw animation frames, and disk/memory cache |
| [lib/physics.js](lib/physics.js) | Cosine lens, analytical spring solver, geometry, and mesh deformation math |
| [lib/windowEffects.js](lib/windowEffects.js) | Shell window transition callbacks and all seven animation modes |
| [lib/menu.js](lib/menu.js) | Context menus and native Clutter window previews |
| [lib/windowOverview.js](lib/windowOverview.js) | Multi-window selection overview with `1.04×` hover zoom, live close button, and adaptive layout |
| [lib/intellihide.js](lib/intellihide.js) | Visibility modes, active-window overlap detection, and Wayland bottom-edge reveal |
| [prefs.js](prefs.js) & [schemas/](schemas/) | GTK4/libadwaita preferences UI and GSettings schema |

Icon textures are requested at peak magnification resolution and scaled via actor transforms. When **3D animated icons** is on, the first appearance of an app looks up its current theme icon, rasterizes extruded animation frames without network access, writes a sprite sheet to `~/.cache/floating-dock/icon-3d/`, and plays those frames with a light idle bob and hover tilt. Later appearances reuse the cache. If generation fails, the original flat icon stays in place. Window transitions track live stage coordinates and Mutter's offscreen `resource_scale`, and GNOME's reduced-motion preference is respected automatically.

### Testing

```sh
npm test
glib-compile-schemas --strict --dry-run schemas
./scripts/smoke-test.sh
./scripts/smoke-test.sh --fractional
```

Node.js is only required for unit tests. The smoke tests launch an isolated headless GNOME Shell 50 Wayland compositor.

Floating Dock targets GNOME Shell 50 with bottom-edge placement. Disable competing docks and window-minimize extensions before enabling it. Minimized thumbnails rely on Mutter retaining the window surface texture, with an automatic app-icon fallback.

[Changelog](CHANGELOG.md) · [MIT License](LICENSE)
