# Floating Dock for GNOME Shell 50

**Version:** `1.1.1` · **License:** MIT · **Target:** GNOME Shell 50 (Wayland) · [Changelog](CHANGELOG.md)

A standalone, macOS-inspired bottom-edge floating dock for **GNOME Shell 50 on Wayland**. Built with native GNOME Shell / Clutter / St APIs and zero external runtime dependencies, Floating Dock pairs translucent frosted glass, continuous parabolic icon magnification, smooth spring physics, and seven dock-anchored window animations (for opening, minimizing, restoring, and closing windows) with automatic resolution and HiDPI/fractional scaling adaptation.

## What's New in v1.1.1

- **Per-window running indicators:** Each running app now displays one indicator dot per open window (for example, three open Terminal windows show three dots), centered under the icon and automatically scaled to fit the icon width.
- **Higher contrast on light and dark themes:** Larger 7 px dots with crisp contrasting borders and shadows (deep navy with white border in light mode, bright off-white with dark border in dark mode), plus bright accent-blue highlighting for the focused app.
- **Indicator test coverage:** Added unit and shell-driver tests verifying per-window dot counts, centering, and scaling.

## Demo

![Floating Dock live demo — hover magnification, Genie minimize, and restore](docs/demo/floating-dock-demo.gif)

[Watch the 60 fps MP4 demo](docs/demo/floating-dock-demo.mp4)

## Window Animation Effects

Every animation is anchored to its dock icon (or minimized thumbnail) across **open, minimize, restore, and close**, and adapts automatically to any resolution and integer or fractional display scaling. See [docs/animations.md](docs/animations.md) for full details.

| Genie | Scale |
| :---: | :---: |
| ![Genie dock-anchored animation](docs/demo/effects/genie.gif) | ![Scale dock-anchored animation](docs/demo/effects/scale.gif) |
| Pinches into a curved funnel, then glides into the dock. ([MP4](docs/demo/effects/genie.mp4)) | Smooth, centered compression and expansion. ([MP4](docs/demo/effects/scale.mp4)) |

| Suck | Liquid Ripple |
| :---: | :---: |
| ![Suck dock-anchored animation](docs/demo/effects/suck.gif) | ![Liquid Ripple dock-anchored animation](docs/demo/effects/ripple.gif) |
| A quick, asymmetric pull toward the dock icon. ([MP4](docs/demo/effects/suck.mp4)) | Gentle flowing waves while the window contracts. ([MP4](docs/demo/effects/ripple.mp4)) |

| Accordion Fold | Spring Zoom |
| :---: | :---: |
| ![Accordion Fold dock-anchored animation](docs/demo/effects/fold.gif) | ![Spring Zoom dock-anchored animation](docs/demo/effects/spring-zoom.gif) |
| A sequence of clean geometric pleats. ([MP4](docs/demo/effects/fold.mp4)) | A damped zoom with a small settling bounce on restore. ([MP4](docs/demo/effects/spring-zoom.mp4)) |

A seventh **System style** (`system`) mode provides a short GNOME-style scale transition anchored to the dock.

## Screenshots

### Light Mode (Hover Magnification)
![Floating Dock in light mode with hover magnification](docs/screenshots/dock-magnified.png)

### Dark Mode (Translucent Frosted Glass)
![Floating Dock in dark mode with hover magnification](docs/screenshots/dock-dark.png)

## Features

- **Frosted glass pill** with real background blur (`Shell.BlurEffect`) and automatic light/dark theme styling.
- **Smooth lens magnification** using a continuous cosine bell curve and analytical critically damped springs that stay consistent across 60 Hz, 120 Hz, and higher refresh rates.
- **Seven dock-anchored window animations** for opening, minimizing, restoring, and closing windows. Choose Genie, Scale, Suck, Liquid Ripple, Accordion Fold, Spring Zoom, or System style.
- **Automatic resolution & HiDPI/fractional scaling adaptation**: dynamically tracks live Clutter `resource_scale` and display scale changes (100%–300% and fractional scales like 125% or 150%) without restarting GNOME Shell.
- **Per-window running indicators**: one high-contrast dot under each app icon for every open window (e.g. three Terminal windows show three dots), clearly visible on both light and dark themes, with the focused app highlighted.
- **Minimized window thumbnails** shown beside running apps (with click-to-restore).
- **Native Ubuntu/GNOME integration**: uses your active icon theme (`Shell.App.create_icon_texture()`), native app favorites, Trash (with Nautilus's native confirmation dialog for Empty Trash), and GNOME's Show Applications grid.
- **Flexible visibility modes**: Always show (reserves screen strut), Dodge active window, or Auto-hide with bottom-edge pointer reveal. Fullscreen windows automatically hide the dock on their monitor.
- **Multi-monitor support**: show on the primary display or every connected monitor.
- **GTK4 / Adwaita preferences window** and full GSettings CLI support.
- **Safe, reversible install**: no root privileges required, never modifies system files, and cleanly restores Ubuntu Dock on uninstall.

## Requirements

- **GNOME Shell 50** on Wayland (tested on Ubuntu 26.04 LTS, GNOME Shell 50.1, Mutter 50.1, GJS 1.88).
- `glib-compile-schemas` (included with `libglib2.0-bin` on Ubuntu) for installing.
- Node.js (optional, only for running the unit tests).

## Quick Start

Clone the repository and run the installer from the repository root:

```sh
git clone https://github.com/francesco2013/osx-dock.git
cd osx-dock
./install.sh --enable
```

The installer copies the extension to `${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/floating-dock@francesco2013.github.io`, compiles its GSettings schema, disables Ubuntu Dock if it is active (recording that state so uninstall can restore it), and enables Floating Dock.

> **First-time install on Wayland:** GNOME Shell only discovers newly added extension directories when a session starts. If the installer reports that Floating Dock could not become active immediately, **log out and log back in once**, then run `./install.sh --enable` again (or enable it with `gnome-extensions enable floating-dock@francesco2013.github.io`).

To install the files without changing which dock is enabled:

```sh
./install.sh
```

## How-To Guides

### Using the Dock

- **Magnify & preview labels:** Hover over an icon and glide along the dock to smoothly expand nearby icons; tooltips track the hovered icon.
- **Launch, focus, or minimize:** Click an idle app to launch it (with a launch bounce until its window opens). Click a running single-window app to focus it, or click again while focused to minimize it. Clicking an app with multiple windows opens a window preview menu.
- **Cycle windows:** Scroll the mouse wheel over an app icon to cycle through its open windows.
- **Open a new window:** Middle-click an app icon (for apps that support multiple windows).
- **Context menu:** Right-click an app for its window list, **New Window**, **Keep in Dock / Remove from Dock**, and **Quit**.
- **Reorder or unpin:** Click, hold, and drag a pinned app sideways to reorder it, or drag it well above the dock and release to unpin it.
- **Minimized windows:** Click any minimized window thumbnail on the dock to restore it.
- **Trash:** Click Trash to open it in your default file manager. Right-click for **Open Trash** and **Empty Trash…** (uses Nautilus's native confirmation dialog).
- **Show Applications:** Click the launcher button at the right end of the dock to toggle GNOME's application grid. `Super+A` and Activities search continue to work normally.

### Opening & Configuring Settings

Open the GTK4/Adwaita preferences window:

```sh
gnome-extensions prefs floating-dock@francesco2013.github.io
```

![Floating Dock GTK4/Adwaita Preferences window](docs/screenshots/preferences.png)

You can also read or change any setting from the terminal using `gsettings`:

```sh
SCHEMA_DIR="$HOME/.local/share/gnome-shell/extensions/floating-dock@francesco2013.github.io/schemas"
gsettings --schemadir "$SCHEMA_DIR" list-recursively org.gnome.shell.extensions.floating-dock
```

| Setting key | UI label | Default | Range / values | Description |
| --- | --- | --- | --- | --- |
| `icon-size` | Icon size | `56` | `24` – `96` | Base icon size in logical pixels |
| `magnification` | Magnification | `1.65` | `1.0` – `2.5` | Peak hover magnification multiplier |
| `spread` | Magnification radius | `150` | `48` – `400` | Distance from pointer affected by the lens (logical px) |
| `minimized-thumbnails` | Minimized window thumbnails | `true` | `true` / `false` | Show minimized windows separately beside running apps |
| `visibility` | Visibility | `'dodge'` | `'always'`, `'dodge'`, `'auto'` | Always reserve space, dodge active window, or auto-hide |
| `animation` | Window animation | `'genie'` | `'genie'`, `'scale'`, `'suck'`, `'ripple'`, `'fold'`, `'spring-zoom'`, `'system'` | Open, minimize, restore, and close effect |
| `all-monitors` | All monitors | `false` | `true` / `false` | Show the dock on every connected display |

Example — set icon size to `54` and visibility to `always`:

```sh
SCHEMA_DIR="$HOME/.local/share/gnome-shell/extensions/floating-dock@francesco2013.github.io/schemas"
gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock icon-size 54
gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock visibility 'always'
```

### Customizing Dock Transparency & Styling

The frosted glass tint, border, and shadow live in `stylesheet.css` under `.floating-dock-glass` and `.floating-dock-tint` (with `.dark` overrides for dark mode).

1. Edit the alpha values in `stylesheet.css` (lower alpha = more transparent).
2. Reinstall and reload CSS live (no logout needed for stylesheet-only changes):

```sh
./install.sh
gnome-extensions disable floating-dock@francesco2013.github.io
gnome-extensions enable floating-dock@francesco2013.github.io
```

### Updating to a Newer Version

```sh
git pull
./install.sh
```

Because GNOME Shell caches imported JavaScript ESM modules for the lifetime of a Wayland session, **log out and log back in** after updating JavaScript files so the new code loads.

### Switching Back to Ubuntu Dock (Temporary Rollback)

Floating Dock and Ubuntu Dock manage the same desktop area, so keep only one enabled at a time. To switch back to Ubuntu Dock temporarily:

```sh
gnome-extensions disable floating-dock@francesco2013.github.io
gnome-extensions enable ubuntu-dock@ubuntu.com
```

To switch back to Floating Dock:

```sh
gnome-extensions disable ubuntu-dock@ubuntu.com
gnome-extensions enable floating-dock@francesco2013.github.io
```

### Uninstalling

```sh
./uninstall.sh
```

The uninstaller disables Floating Dock, re-enables Ubuntu Dock if the installer originally disabled it, and deletes the installed extension directory. Your GSettings preferences are preserved in case you reinstall later.

## Troubleshooting

- **No dock appears after first install:** On Wayland, GNOME Shell cannot discover a brand-new extension directory mid-session. Log out and back in once, then run `./install.sh --enable`.
- **Doubled or glitchy minimize animations:** If you have another minimize-effect extension enabled — such as **Compiz Alike Magic Lamp Effect** (`compiz-alike-magic-lamp-effect@hermes83.github.com`) — disable it so it does not conflict with Floating Dock's Genie effect. Other Compiz effects (such as `compiz-windows-effect@hermes83.github.com`) work fine alongside Floating Dock.
- **Code changes didn't take effect after running `./install.sh`:** CSS changes reload on disable/enable, but JavaScript changes require logging out and back in on Wayland.
- **Reduced motion enabled in GNOME Accessibility:** Floating Dock respects GNOME's reduced-motion setting by completing window transitions immediately.

## Architecture

| File | Responsibility |
| --- | --- |
| `extension.js` | Extension lifecycle, monitor creation/rebuild, overview dash visibility, window icon geometry and restoration |
| `lib/apps.js` | Application system, favorites, window signals, launch state, native activation and Trash |
| `lib/dock.js` | Screen-local actor tree, frame-clock rendering, hover, drag, launch bounce, tooltip, and strut |
| `lib/physics.js` | Pure cosine bell, analytical critically damped spring, dock geometry, bounce and mesh coordinates |
| `lib/windowEffects.js` | Frame-clock mesh deformation and zoom animations, Shell completion protocol and handler restoration |
| `lib/intellihide.js` | Active-window overlap, fullscreen checks, pointer edge reveal and Wayland barriers |
| `lib/menu.js` | Shell popup menu and multi-window preview with Clutter clones |
| `lib/lifetime.js` | Explicit signal ownership and cleanup |
| `prefs.js` / `schemas/` | GTK4/Adwaita preferences window and local GSettings schema |
| `stylesheet.css` | Independent light/dark glass, pill-shaped tooltip, indicators and separators |

### Rendering and Physics

`Clutter.Timeline` follows the actor's frame clock. The cosine lens has a continuous first derivative at its center and outer radius. A stable base coordinate system computes the expansion and anchors the point beneath the pointer during lens movement. Screen-width fitting smoothly scales down magnification if the dock would otherwise exceed the monitor width. Icon slots keep their base allocation and animate via transforms, while themed icons render at peak magnification resolution and scale into their slots. Springs use the analytical critically damped solution with measured elapsed time, making motion refresh-rate independent. The launch bounce runs while a new window is pending, settles when the window maps (or Shell reports launch completion), and times out after 12 seconds if no window appears.

### Minimize and Restore

GNOME Shell 50 binds its native map, minimize, unminimize, and destroy callbacks during startup. While enabled, Floating Dock blocks those handlers, connects its own callbacks, and restores the original handler IDs on disable. Unsupported surfaces and transient dialogs without independent dock slots retain Shell's behavior. Reduced motion completes transitions immediately. Genie, Suck, Liquid Ripple, and Accordion Fold use a lightweight tiled `Clutter.DeformEffect` with an expanded paint volume and compensation for offscreen texture padding. Scale, Spring Zoom, and System style use actor transforms with independent horizontal and vertical scaling. All seven modes use the compositor's frame clock and follow the measured stage bounds of the app icon or minimized thumbnail. New windows wait for both allocations to become available. Minimizing and closing target the app icon, and restoring starts from the minimized thumbnail when available. A hidden dock is revealed for the transition, and an unpinned app's icon stays in place until its last window closes.

## Testing & Development

Run the full test suite (physics math unit tests, strict GSettings schema validation, shell script syntax checks, and headless Wayland compositor smoke tests):

```sh
npm test
glib-compile-schemas --strict --dry-run schemas
for script in install.sh uninstall.sh scripts/smoke-test.sh; do bash -n "$script"; done
./scripts/smoke-test.sh
./scripts/smoke-test.sh --fractional
```

- **Unit tests (`npm test`):** Uses the built-in Node test runner with zero external dependencies.
- **Headless compositor smoke test (`./scripts/smoke-test.sh`):** Spins up isolated temporary XDG directories, a private D-Bus session, GTK4 test apps, and two virtual displays (`1280x800@60Hz` and `1024x768@120Hz`) without touching host Shell settings. It exercises layout, hover magnification, drag reorder and unpin, menus, Trash D-Bus confirmation, Show Applications, every animation mode and operation for pinned and unpinned apps, actual rendered dock-end pixel bounds, rapid reversal, reduced motion, secondary-monitor animation targeting, window destruction, dodge/auto-hide/fullscreen, preferences, and the disable/re-enable lifecycle. Rendered PNG screenshots are saved to the printed temporary directory.
- **Fractional-scaling & live-scale regression (`./scripts/smoke-test.sh --fractional`):** Uses a `5120x1440@120Hz` virtual display at 125% scaling, verifies all animation modes on both sides of the ultrawide desktop while Mutter uses 2× offscreen textures, and then switches scaling live at runtime (125% → 200% → 100%) without restarting GNOME Shell to confirm automatic resolution and resource-scale adaptation.

### Nested Wayland Development

On GNOME 49+, nested testing uses `--devkit` (replacing the older `--nested` flag; see the [GNOME JavaScript extension development guide](https://gjs.guide/extensions/development/creating.html)). Requires `/usr/libexec/mutter-devkit`:

```sh
(
    test_root=$(mktemp -d)
    export XDG_CONFIG_HOME="$test_root/config"
    export XDG_DATA_HOME="$test_root/data"
    export XDG_CACHE_HOME="$test_root/cache"
    export GSETTINGS_BACKEND=keyfile
    mkdir -p "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME"
    ./install.sh
    gsettings set org.gnome.shell enabled-extensions "['floating-dock@francesco2013.github.io']"
    gsettings set org.gnome.shell disable-user-extensions false
    dbus-run-session -- gnome-shell --devkit --wayland --wayland-display="floating-dock-dev-$$"
)
```

### Known Limitations

- Bottom-edge placement only (side-edge placement is not implemented).
- Minimized window live preview content depends on whether Mutter retains the window's surface texture; a native application icon is always shown as a fallback.

## License

MIT License — see [LICENSE](LICENSE) for details.
