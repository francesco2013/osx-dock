<h1 align="center">Floating Dock</h1>

<p align="center"><strong>A macOS-inspired floating glass dock for GNOME Shell 50 on Wayland.</strong></p>

<p align="center">
  <img src="docs/media/badge-gnome-shell.svg" alt="GNOME Shell 50">
  <img src="docs/media/badge-wayland-hidpi.svg" alt="Wayland and HiDPI">
  <img src="docs/media/badge-frosted-glass.svg" alt="Frosted glass">
  <img src="docs/media/badge-gtk4.svg" alt="GTK4 preferences">
</p>

![Floating Dock with Firefox, GNOME Files, a magnified Firefox icon and translucent light glass](docs/media/hero-dock-light.png)

<p align="center">
  <a href="docs/media/demo.mp4"><img src="docs/media/demo.gif" alt="Cursor gliding across the dock, opening GNOME Files window previews, restoring Opera and switching to dark glass" width="100%"></a>
</p>

<p align="center"><a href="docs/media/demo.mp4"><strong>Watch the full-resolution MP4 · 1600 × 900 · 60 fps</strong></a></p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#gallery">Gallery</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#using-the-dock">Controls</a> ·
  <a href="#preferences">Preferences</a> ·
  <a href="#architecture">Architecture</a>
</p>

## Features

| Feature | What it does |
| --- | --- |
| **Frosted glass** | Live backdrop blur, translucent light and dark gradients, a fine border and a floating shadow. Follows the GNOME color scheme. |
| **Fluid magnification** | A continuous cosine lens expands neighboring icons around the pointer. Frame-clock-driven, critically damped springs keep motion smooth at different refresh rates. |
| **Native app icons** | Uses the active GNOME icon theme, favorites, running apps, Trash and Show Applications. Launching apps bounce until their windows map. |
| **Windows at a glance** | One running indicator per window, a blue focused-app indicator, configurable multi-window clicks and separate thumbnails for minimized windows. |
| **Seven window effects** | Dock-anchored open, minimize, restore and close animations with support for rapid reversals and reduced motion. |
| **Flexible visibility** | Always show, dodge the active window or auto-hide with bottom-edge reveal. Fullscreen windows hide the dock on their monitor. |
| **Wayland and HiDPI** | Primary-monitor or all-monitor placement, with live scale and monitor tracking. |
| **Native preferences** | GTK4 and libadwaita controls backed by GSettings. No external runtime dependencies. |

## Gallery

The dock is shown with 14 pinned applications, including Firefox, Opera, GNOME Files, Sublime Text, GIMP and VLC. The 1600 × 900 captures show native application windows, real window previews and two minimized thumbnails under GNOME Shell 50.

### Application window overview

[![Two Firefox windows displayed side by side for selection](docs/media/app-window-overview.png)](docs/media/app-window-overview.png)

The default window overview adapts its layout to the number and aspect ratios of open windows. Previews are aligned to each window's visible frame (client-side shadows are cropped), zoom smoothly on hover, and show a GNOME Overview-style top-right close button. Click a preview to activate that window, click its close button to close it in place, or dismiss the overview to return to the desktop.

| Three windows | Four windows |
| :---: | :---: |
| [![Three Firefox windows across one row](docs/media/app-window-overview-three.png)](docs/media/app-window-overview-three.png) | [![Four Firefox windows arranged in a grid](docs/media/app-window-overview-four.png)](docs/media/app-window-overview-four.png) |

### Dock appearance

| Light glass and magnification | Dark glass |
| :---: | :---: |
| [![Light glass with app tooltip](docs/media/hero-dock-light.png)](docs/media/hero-dock-light.png) | [![Dark glass with running indicators](docs/media/dock-dark-glass.png)](docs/media/dock-dark-glass.png) |
| Firefox and Files above the translucent light dock, with Firefox magnified. | Opera and Files above the dark tint, with light running dots and a blue focused-app indicator. |

| Window previews | Preferences |
| :---: | :---: |
| [![Multiple window previews](docs/media/dock-previews.png)](docs/media/dock-previews.png) | [![GTK4 libadwaita preferences](docs/media/preferences.png)](docs/media/preferences.png) |
| Choose between two open GNOME Files windows using the optional **Window previews** click mode. | Adjust appearance, visibility and window animation. |

### Dock interactions

[![Launch bounce, three Files windows and the native Empty Trash workflow](docs/media/dock-actions.gif)](docs/media/dock-actions.mp4)

[Watch the full-resolution interaction demo](docs/media/dock-actions.mp4)

| Launch bounce | Per-window indicators |
| :---: | :---: |
| [![Text Editor icon rising during startup](docs/media/dock-launch-bounce.png)](docs/media/dock-launch-bounce.png) | [![Three blue running indicators beneath Files](docs/media/dock-indicators-detail.png)](docs/media/dock-window-indicators.png) |
| Text Editor bounces while its window opens. | Opening a third Files window adds a third running dot. |

| Trash context menu | Native confirmation |
| :---: | :---: |
| [![Trash context menu with Empty Trash available](docs/media/dock-trash-menu-detail.png)](docs/media/dock-trash-menu.png) | [![GNOME Files Empty Trash confirmation](docs/media/dock-trash-confirmation-detail.png)](docs/media/dock-trash-confirmation.png) |
| Right-click Trash for Open Trash and Empty Trash. | Confirm to empty the Trash and [return to the empty icon](docs/media/dock-trash-empty.png). |

### Window animations

Each effect uses the live bounds of the dock icon or minimized thumbnail.

| Effect | Duration | Motion |
| --- | ---: | --- |
| Genie | 420 ms | Curved funnel into the dock |
| Scale | 260 ms | Centered compression and expansion |
| Suck | 350 ms | Asymmetric pull toward the icon |
| Liquid Ripple | 420 ms | Flowing waves during contraction |
| Accordion Fold | 360 ms | Geometric folds |
| Spring Zoom | 300 ms | Damped zoom with a settling bounce |
| System style | 250 ms | GNOME-style scale transition |

[![All seven minimize effects demonstrated with Firefox](docs/media/window-effects.gif)](docs/media/window-effects.mp4)

The preview slows each minimize effect for easier comparison. [Watch all seven minimize and restore effects at normal speed](docs/media/window-effects.mp4), or see [animation details](docs/animations.md).

## Quick start

**Requirements**

- GNOME Shell 50 on Wayland.
- `glib-compile-schemas` (provided by `libglib2.0-bin` on Debian and Ubuntu).
- A local checkout of this repository. No root privileges are needed.

Run from the repository root:

```sh
./install.sh --enable
```

The installer copies the extension into your user extension directory, compiles its schema and enables it. If Ubuntu Dock is active, it is disabled and its state is saved for restoration during uninstall.

On the first install, GNOME may need a new session to discover the extension. If activation fails, sign out, sign back in and run the command again.

To install without enabling, or to update an existing installation:

```sh
./install.sh
```

After updating JavaScript, sign out and back in to reload GNOME Shell's module cache. Stylesheet changes can be reloaded by disabling and enabling the extension.

For other extension commands, read the UUID from the checkout:

```sh
EXTENSION_UUID=$(python3 -c 'import json; print(json.load(open("metadata.json"))["uuid"])')
gnome-extensions prefs "$EXTENSION_UUID"
```

To remove Floating Dock:

```sh
./uninstall.sh
```

The uninstaller removes the extension and restores Ubuntu Dock if the installer disabled it. GSettings values are retained.

## Using the dock

| Action | Control |
| --- | --- |
| Magnify and see the app name | Hover or glide across icons |
| Launch, focus or minimize a single-window app | Left-click its icon |
| View and select any open window of an app | Left-click its icon (default for multiple windows) |
| Cycle through open windows | Scroll over an app icon |
| Open a new window | Middle-click the app, where supported |
| Pin, unpin, quit or open a window | Right-click for the context menu |
| Reorder favorites | Drag a pinned app sideways |
| Unpin by dragging | Drag a favorite well above the dock and release |
| Restore a minimized window | Click its thumbnail |
| Open or empty Trash | Click Trash, or right-click for actions |
| Show applications | Click the launcher or press `Super+A` |

The **Multiple-window click** preference controls how an app icon responds when it has more than one open window:

- **Window overview** (`overview`, default) displays all open windows of the app in a large, non-overlapping layout over the wallpaper, including minimized windows and windows on other workspaces. Hover a preview to zoom it and reveal its top-right close button, select a window to activate it, or press Escape or click the background to dismiss the overview. Arrow keys or Tab navigate the previews and Enter selects the focused window.
- **Show all windows** (`show-all`) restores and raises the app's windows on the current workspace and focuses the most recently used one. If the app has no windows on the current workspace, its windows are restored across workspaces and the most recently used window is activated on its workspace.
- **Window previews** (`previews`) opens the thumbnail popup shown in the dock walkthrough.
- **Cycle windows** (`cycle`) advances focus through the app's open windows, like scrolling over its icon.

Changes take effect on the next click.

## Preferences

Open the preferences using GNOME Extensions or the command in Quick start.

| Setting | Default | Range or choices |
| --- | --- | --- |
| Icon size | 56 px | 24–96 logical px |
| Magnification | 1.65× | 1.00–2.50× |
| Magnification radius | 150 px | 48–400 logical px |
| Minimized window thumbnails | On | On / Off |
| Visibility | Dodge active window | Always show / Dodge active window / Auto-hide |
| Window animation | Genie | All seven effects |
| Multiple-window click | Window overview | Window overview / Show all windows / Window previews / Cycle windows |
| All monitors | Off | On / Off |

The settings are also available through GSettings:

```sh
SCHEMA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$EXTENSION_UUID/schemas"
gsettings --schemadir "$SCHEMA_DIR" list-recursively org.gnome.shell.extensions.floating-dock

gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock icon-size 64
gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock visibility 'always'
gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock multi-window-click 'overview'
```

### Glass customization

The rendering uses `Shell.BlurEffect` with radius 32 and brightness 1.0, with a separate tint layer defined in [stylesheet.css](stylesheet.css).

| Layer | Light | Dark |
| --- | --- | --- |
| Base glass | `rgba(224, 234, 245, 0.06)` | `rgba(22, 30, 44, 0.08)` |
| Gradient top | `rgba(247, 250, 255, 0.36)` | `rgba(37, 46, 60, 0.42)` |
| Gradient bottom | `rgba(215, 228, 243, 0.22)` | `rgba(26, 34, 47, 0.28)` |
| Running dot | `#172b45` | `#f4f8ff` |
| Focused dot | `#0875df` | `#78c5ff` |

The glass, tint, border, shadow, tooltip and indicators can be customized in the stylesheet. Reinstall and reload the extension after changing it.

## Architecture

| Component | Responsibility |
| --- | --- |
| [extension.js](extension.js) | Lifecycle, monitor rebuilds, overview dash and window geometry |
| [lib/apps.js](lib/apps.js) | GNOME favorites, app and window tracking, launches and Trash |
| [lib/dock.js](lib/dock.js) | Clutter/St actor layout, blur, pointer tracking, lens, bounce and indicators |
| [lib/physics.js](lib/physics.js) | Cosine lens, analytical spring, geometry and deformation math |
| [lib/windowEffects.js](lib/windowEffects.js) | Shell window transition callbacks and animation modes |
| [lib/menu.js](lib/menu.js) | Context menus and native Clutter window previews |
| [lib/windowOverview.js](lib/windowOverview.js) | Application window selection overview with live previews and monitor-aware grid layout |
| [lib/intellihide.js](lib/intellihide.js) | Visibility, active-window overlap and Wayland edge reveal |
| [prefs.js](prefs.js) and [schemas/](schemas/) | GTK4/libadwaita preferences and GSettings |

Icon textures are requested at peak magnification resolution, then scaled using actor transforms. The lens adjusts to fit the screen width, and window transitions track stage coordinates and resource scaling. GNOME's reduced-motion preference is respected.

### Testing

```sh
npm test
glib-compile-schemas --strict --dry-run schemas
./scripts/smoke-test.sh
./scripts/smoke-test.sh --fractional
```

Node.js is needed only for unit tests. The smoke tests require GNOME Shell 50 and launch an isolated headless Wayland compositor.

Floating Dock targets GNOME Shell 50, with bottom-edge placement. Disable competing docks and window-minimize extensions before enabling it. Minimized thumbnails depend on Mutter retaining the surface texture, with an app icon fallback.

[Changelog](CHANGELOG.md) · [MIT License](LICENSE)
