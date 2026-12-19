<h1 align="center">Floating Dock</h1>

<p align="center"><strong>A glass dock with macOS-style magnification and dock-anchored window animations for GNOME Shell 50.</strong></p>

<p align="center">
  <img src="docs/media/badge-gnome-shell.svg" alt="GNOME Shell 50" height="28">
  &nbsp;
  <img src="docs/media/badge-gjs-clutter.svg" alt="GJS · Clutter · St" height="28">
  &nbsp;
  <img src="docs/media/badge-wayland-hidpi.svg" alt="Wayland · HiDPI" height="28">
  &nbsp;
  <img src="docs/media/badge-zero-deps.svg" alt="Zero runtime deps" height="28">
</p>

<p align="center">
  <a href="docs/media/hero-desktop.png">
    <img src="docs/media/hero-desktop.png" alt="Floating Dock on a GNOME desktop with the Calculator window open, the Settings icon magnified under the pointer, and a tooltip following the hovered icon." width="100%">
  </a>
</p>

<p align="center">
  <a href="docs/media/demo.mp4">
    <img src="docs/media/demo.gif" alt="Animated walkthrough: hovering the dock to magnify icons, minimizing the Calculator window into its dock icon with the Genie effect, and restoring it from the minimized thumbnail." width="900">
  </a>
</p>
<p align="center"><em>Hover the lens, minimize with Genie, and restore from the dock &mdash; <a href="docs/media/demo.mp4">watch the 9.5-second MP4</a>.</em></p>

<p align="center">
  <a href="#what-floating-dock-does">What it does</a> ·
  <a href="#visual-gallery">Visual gallery</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#using-the-dock">Using the dock</a> ·
  <a href="#preferences">Preferences</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#testing-and-development">Testing</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

## What Floating Dock Does

Floating Dock is a standalone, macOS-inspired bottom-edge dock for **GNOME Shell 50 on Wayland**. It replaces GNOME's overview dash with a translucent frosted-glass pill that uses the desktop's own app icons, GNOME favorites, running windows, and Trash. A continuous lens magnifies icons under the pointer, and seven dock-anchored transitions animate windows opening, minimizing, restoring, and closing. The preferences window is GTK4/Adwaita, every setting is also exposed through GSettings, and the extension has no external runtime dependencies.

### Glass, lens, and spring physics

- **Frosted glass with real blur** — `Shell.BlurEffect` sits behind a translucent tint, hairline border, and shadow. The dock follows GNOME's light/dark color scheme, with separate glass styling for each.
- **Continuous lens magnification** — a symmetric cosine bell with a continuous first derivative at its center and outer radius. Icons keep stable base allocations and animate through transforms; themed textures are requested at peak magnification and scaled into their slots.
- **Analytical springs** — critically damped motion uses measured elapsed time, so 60 Hz, 120 Hz, and higher refresh displays produce the same result. Screen-width fitting scales magnification down if the dock would otherwise exceed the monitor. The launch bounce settles when a window maps, and times out after 12 seconds.
- **Pointer-focused details** — tooltips track the hovered icon, a hidden dock reveals itself for window transitions, and GNOME's reduced-motion preference completes transitions immediately.
- **Per-window running indicators** — one 7 px dot per open window, centered under the icon and auto-scaled to fit crowded slots. Dots have contrasting borders and shadows in light and dark themes, and the focused app is highlighted in accent blue (light mode) or light blue (dark mode).

### Window animations anchored to the icon

Each mode targets the live stage bounds of the app's dock icon, or of its minimized thumbnail when restoring. Transitions apply to **opening, minimizing, restoring, and closing** windows and adapt to monitor resolution, integer scaling, and fractional HiDPI scaling.

| Mode | Key | Type | Duration | Motion |
| --- | --- | --- | --- | --- |
| **Genie** | `genie` | Mesh deformation | 420 ms | Pinches into a curved funnel, then glides into the dock. |
| **Scale** | `scale` | Actor transform | 260 ms | Smooth, centered compression and expansion. |
| **Suck** | `suck` | Mesh deformation | 350 ms | A quick, asymmetric pull toward the dock icon. |
| **Liquid Ripple** | `ripple` | Mesh deformation | 420 ms | Gentle flowing waves while the window contracts. |
| **Accordion Fold** | `fold` | Mesh deformation | 360 ms | A sequence of clean geometric pleats. |
| **Spring Zoom** | `spring-zoom` | Actor transform | 300 ms | A damped zoom with a small settling bounce on restore. |
| **System style** | `system` | Actor transform | 250 ms | A short GNOME-style scale transition anchored to the dock. |

- **Native Shell protocol** — while enabled, Floating Dock intercepts GNOME Shell 50's map, minimize, unminimize, and destroy callbacks, connects its own, and restores the original handlers on disable. Unsupported surfaces and transient dialogs without independent dock slots keep Shell's behavior.
- **Scaling without a restart** — the extension tracks monitor changes, `St.ThemeContext` scale-factor changes, and each actor's live Clutter `resource_scale`. Mesh and transform targets are converted between logical and texture units every frame, so 100%–300% and fractional scales such as 125% or 150% stay anchored without restarting GNOME Shell.
- **Interruptions and reduced motion** — rapid reversals (unminimizing mid-minimize) resume from the intermediate phase. A hidden dock is revealed for the transition, and GNOME's reduced-motion setting finishes transitions immediately.

See [docs/animations.md](docs/animations.md) for the per-effect notes and additional demo clips.

### Native GNOME integration

- **Your icon theme** — app icons come from `Shell.App.create_icon_texture()`, so they match the active GNOME icon theme.
- **Favorites and windows** — pin and unpin apps, reorder them by dragging, and interact with real GNOME favorites and running windows. Minimized windows appear as live thumbnails beside their running app, ready to restore with a click.
- **Trash and Show Applications** — the Trash icon opens the file manager; right-click actions include **Open Trash** and **Empty Trash…**, delegated to Nautilus (including its confirmation flow). The launcher button at the right end toggles GNOME's application grid. `Super+A` and Activities search continue to work.
- **Visibility and fullscreen** — choose **Always show** (reserves a screen strut), **Dodge active window**, or **Auto-hide** with bottom-edge pointer reveal. Fullscreen windows hide the dock on their monitor.
- **Multi-monitor** — show the dock on the primary display only or on every connected monitor. Each dock follows its monitor's bounds and scale factor.
- **Overview dash replacement** — GNOME's overview dash is hidden while the extension is enabled and restored on disable; the dock provides its own Show Applications button.

## Visual Gallery

| Hover magnification — light | Frosted glass — dark |
| :---: | :---: |
| [![Floating Dock light mode](docs/media/hero-desktop.png)](docs/media/hero-desktop.png) | [![Floating Dock dark mode](docs/media/dock-dark.png)](docs/media/dock-dark.png) |
| **The dock over a live desktop.** The Calculator window is open, the Settings icon is magnified under the pointer, and its tooltip follows the hovered icon. | **A palette for the dark theme.** The frosted tint, hairline border, shadow, tooltip, and running indicators all switch for dark mode. |

| Genie minimize | Preferences |
| :---: | :---: |
| [![Genie minimize animation](docs/media/genie-minimize.png)](docs/media/genie-minimize.png) | [![Floating Dock preferences](docs/media/preferences.png)](docs/media/preferences.png) |
| **Genie, mid-flight.** A minimizing window pinches into its dock icon. The other six modes target the same icon bounds with different motion. | **GTK4/Adwaita preferences.** Appearance and Behavior groups expose icon size, magnification, radius, thumbnails, visibility, window animation, and multi-monitor support. |

*Screenshots and the demo are real captures of Floating Dock running under GNOME Shell on Wayland; no personal data is shown. The demo is a 9.5-second excerpt of the repository's 60 fps recording.*

## Quick Start

**Prerequisites**

- **GNOME Shell 50 on Wayland** (tested with GNOME Shell 50.1, Mutter 50.1, GJS 1.88).
- `glib-compile-schemas` (from `libglib2.0-bin` on Ubuntu/Debian) for installation.
- **Node.js** optional, only for the unit tests.
- No root privileges are required; the installer never modifies system files.

**Install and enable**

The commands below refer to the extension by the UUID declared in `metadata.json` (also shown by `gnome-extensions list` once installed). Load it into your shell first:

```sh
EXTENSION_UUID=$(python3 -c 'import json; print(json.load(open("metadata.json"))["uuid"])')
```

```sh
# from a local checkout of this repository
./install.sh --enable
```

The installer copies the extension to `${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$EXTENSION_UUID`, compiles its GSettings schema, disables Ubuntu Dock if it is active (recording that state so uninstall can restore it), and enables Floating Dock.

> **First-time install on Wayland:** GNOME Shell only discovers newly added extension directories when a session starts. If the installer reports that Floating Dock could not become active immediately, **log out and log back in once**, then run `./install.sh --enable` again (or enable it with `gnome-extensions enable "$EXTENSION_UUID"`).

To install the files without changing which dock is enabled:

```sh
./install.sh
```

**Update**

```sh
git pull
./install.sh
```

GNOME Shell caches imported JavaScript modules for the lifetime of a Wayland session, so log out and back in after updating JavaScript files. Stylesheet-only changes reload when the extension is disabled and enabled again.

**Remove**

```sh
./uninstall.sh
```

The uninstaller disables Floating Dock, re-enables Ubuntu Dock if the installer originally disabled it, and deletes the installed extension directory. Your GSettings preferences are preserved in case you reinstall later.

## Using the Dock

- **Magnify and preview labels:** hover over an icon and glide along the dock to expand nearby icons; tooltips track the hovered icon.
- **Launch, focus, or minimize:** click an idle app to launch it (with a launch bounce until its window opens). Click a running single-window app to focus it, or click again while focused to minimize it. Clicking an app with multiple windows opens a window preview menu.
- **Cycle windows:** scroll the mouse wheel over an app icon to cycle through its open windows.
- **Open a new window:** middle-click an app icon (for apps that support multiple windows).
- **Context menu:** right-click an app for its window list, **New Window**, **Keep in Dock / Remove from Dock**, and **Quit**.
- **Reorder or unpin:** click, hold, and drag a pinned app sideways to reorder it, or drag it well above the dock and release to unpin it.
- **Minimized windows:** click any minimized window thumbnail on the dock to restore it.
- **Trash:** click Trash to open it in your default file manager. Right-click for **Open Trash** and **Empty Trash…** (delegated to Nautilus).
- **Show Applications:** click the launcher button at the right end of the dock to toggle GNOME's application grid. `Super+A` and Activities search continue to work normally.

## Preferences

Open the GTK4/Adwaita preferences window:

```sh
gnome-extensions prefs "$EXTENSION_UUID"
```

You can also read or change any setting from the terminal using `gsettings`:

```sh
SCHEMA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$EXTENSION_UUID/schemas"
gsettings --schemadir "$SCHEMA_DIR" list-recursively org.gnome.shell.extensions.floating-dock
```

| Setting key | UI label | Default | Range / values | Description |
| --- | --- | --- | --- | --- |
| `icon-size` | Icon size | `56` | `24` – `96` | Base icon size in logical pixels |
| `magnification` | Magnification | `1.65` | `1.0` – `2.5` | Peak hover magnification multiplier |
| `spread` | Magnification radius | `150` | `48` – `400` | Distance from pointer affected by the lens (logical px) |
| `minimized-thumbnails` | Minimized window thumbnails | `true` | `true` / `false` | Show minimized windows separately beside running apps |
| `visibility` | Visibility | `'dodge'` | `'always'`, `'dodge'`, `'auto'` | Always reserve space, dodge the active window, or auto-hide |
| `animation` | Window animation | `'genie'` | `'genie'`, `'scale'`, `'suck'`, `'ripple'`, `'fold'`, `'spring-zoom'`, `'system'` | Open, minimize, restore, and close effect |
| `all-monitors` | All monitors | `false` | `true` / `false` | Show the dock on every connected display |

Example — set icon size to `54` and visibility to `always`:

```sh
SCHEMA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$EXTENSION_UUID/schemas"
gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock icon-size 54
gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock visibility 'always'
```

### Customizing transparency

The frosted tint, border, and shadow live in `stylesheet.css` under `.floating-dock-glass` and `.floating-dock-tint`, with `.dark` overrides for dark mode. Lower the alpha values for a more transparent dock, then reinstall and reload the stylesheet:

```sh
./install.sh
gnome-extensions disable "$EXTENSION_UUID"
gnome-extensions enable "$EXTENSION_UUID"
```

## Architecture

```text
GNOME Shell 50 (Wayland)
          │
          ▼
extension.js ── lifecycle · monitor rebuilds · overview dash · icon geometry
          │
          ├── lib/apps.js ............ favorites, running windows, launch state, Trash
          ├── lib/dock.js ............ actor tree, hover, drag, bounce, tooltip, strut, dots
          ├── lib/windowEffects.js ... native map/minimize/unminimize/destroy callbacks
          ├── lib/intellihide.js ..... overlap, fullscreen, pointer-edge reveal
          ├── lib/menu.js ............ window list, Clutter previews, context actions
          └── lib/physics.js ......... cosine lens, springs, geometry, mesh math
          │
          ▼
Clutter frame clock → St actors + Shell.BlurEffect → Mutter compositor
prefs.js + schemas/ → GTK4/Adwaita preferences and GSettings
```

| File | Responsibility |
| --- | --- |
| `extension.js` | Extension lifecycle, monitor creation and rebuilds, overview dash visibility, window icon geometry, settings-driven rebuilds |
| `lib/apps.js` | Application model, favorites, running-window tracking, launch state, native activation, Trash, and Show Applications |
| `lib/dock.js` | Screen-local actor tree, frame-clock rendering, hover, drag, launch bounce, tooltip, strut, and indicators |
| `lib/windowEffects.js` | Frame-clock mesh deformation and zoom animations, Shell completion protocol, and handler interception/restoration |
| `lib/intellihide.js` | Active-window overlap, fullscreen checks, pointer-edge reveal, and Wayland barriers |
| `lib/menu.js` | Shell popup menu, multi-window previews with Clutter clones, and Trash actions |
| `lib/physics.js` | Pure cosine bell, analytical critically damped spring, dock geometry, bounce, and mesh coordinates |
| `lib/lifetime.js` | Explicit signal ownership and cleanup |
| `prefs.js`, `schemas/` | GTK4/Adwaita preferences window and local GSettings schema |
| `stylesheet.css` | Independent light/dark glass, pill tooltip, indicators, and separators |

**Rendering.** `Clutter.Timeline` follows the actor's frame clock. The cosine lens has a continuous first derivative at its center and outer radius. A stable base coordinate system computes the lens expansion and anchors the point beneath the pointer. Icon slots keep their base allocation and animate through transforms; themed icons render at peak magnification resolution and scale into their slots. Screen-width fitting smoothly scales down magnification if the dock would otherwise exceed the monitor width.

**Interception.** GNOME Shell 50 binds its native map, minimize, unminimize, and destroy callbacks during startup. While enabled, Floating Dock blocks those handlers, connects its own, and restores the original handler IDs on disable. Unsupported surfaces and transient dialogs without independent dock slots retain Shell's behavior. Mesh modes use a lightweight tiled `Clutter.DeformEffect` with an expanded paint volume; Scale, Spring Zoom, and System style use actor transforms. All seven modes follow the compositor's frame clock and the measured stage bounds of the app icon or minimized thumbnail.

### Tech stack

- **GNOME Shell 50 extension APIs**, GJS, Clutter, St, Shell (`BlurEffect`, app and window APIs), and Mtk for geometry.
- **GTK4 and libadwaita** for preferences; **GSettings** for settings and CLI control.
- **Wayland**, with live tracking of Clutter `resource_scale`, monitor changes, and theme scale-factor changes.
- **No external runtime dependencies.** Node.js is used only by the test suite; shell scripts handle install, uninstall, and smoke testing.
- **MIT License** — see [LICENSE](LICENSE).

## Testing and Development

Run the unit tests, strict schema validation, and shell-script syntax checks:

```sh
npm test
glib-compile-schemas --strict --dry-run schemas
for script in install.sh uninstall.sh scripts/smoke-test.sh; do bash -n "$script"; done
```

The unit tests use Node's built-in test runner with zero dependencies and cover the lens and spring math, mesh and transform geometry, dock geometry, indicators, and app-item window counts.

The optional headless compositor smoke test requires **GNOME Shell 50** with its headless Wayland compositor:

```sh
./scripts/smoke-test.sh
./scripts/smoke-test.sh --fractional
```

- **Isolated session** — each run gets temporary XDG directories, a private D-Bus session, temporary GTK4 test apps, and virtual displays (`1280x800@60Hz` and `1024x768@120Hz`) without touching host Shell settings. It exercises layout, hover magnification, drag reorder and unpin, menus, Trash D-Bus confirmation, Show Applications, every animation mode and operation for pinned and unpinned apps, rendered dock-end pixel bounds, rapid reversal, reduced motion, secondary-monitor targeting, window destruction, dodge/auto-hide/fullscreen, preferences, and the disable/re-enable lifecycle. Rendered PNG screenshots are saved to the printed temporary directory.
- **Fractional scaling and live scale regression** — `./scripts/smoke-test.sh --fractional` uses a `5120x1440@120Hz` virtual display at 125% scaling, verifies animation modes on both sides of the ultrawide desktop while Mutter uses 2× offscreen textures, then switches scaling live (125% → 200% → 100%) without restarting GNOME Shell.

<details>
<summary>Nested Wayland development</summary>

On GNOME 49+, nested testing uses `--devkit` (replacing the older `--nested` flag; see the [GNOME JavaScript extension development guide](https://gjs.guide/extensions/development/creating.html)). Requires `/usr/libexec/mutter-devkit`:

```sh
(
    test_root=$(mktemp -d)
    export XDG_CONFIG_HOME="$test_root/config"
    export XDG_DATA_HOME="$test_root/data"
    export XDG_CACHE_HOME="$test_root/cache"
    export GSETTINGS_BACKEND=keyfile
    EXTENSION_UUID=$(python3 -c 'import json; print(json.load(open("metadata.json"))["uuid"])')
    mkdir -p "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME"
    ./install.sh
    gsettings set org.gnome.shell enabled-extensions "['$EXTENSION_UUID']"
    gsettings set org.gnome.shell disable-user-extensions false
    dbus-run-session -- gnome-shell --devkit --wayland --wayland-display="floating-dock-dev-$$"
)
```

</details>

## Good to Know

- **One dock at a time.** Floating Dock and Ubuntu Dock manage the same desktop area. The extension refuses to enable while Ubuntu Dock is active; `install.sh --enable` disables it for you. To switch back manually:

  ```sh
  gnome-extensions disable "$EXTENSION_UUID"
  gnome-extensions enable ubuntu-dock@ubuntu.com
  ```

  Disable Ubuntu Dock and enable Floating Dock to switch back.

- **Wayland session discovery.** A new extension directory is only discovered at session start; log out and back in after the first install if needed. JavaScript updates also require a fresh session, while stylesheet changes reload on disable/enable.
- **Minimize-effect conflicts.** If you use another minimize-effect extension such as **Compiz Alike Magic Lamp Effect**, disable it so it does not conflict with Genie. Other Compiz effects such as `compiz-windows-effect` work alongside Floating Dock.
- **Reduced motion.** GNOME's accessibility setting for reduced motion is respected; transitions complete immediately.
- **Bottom-edge placement only.** Side-edge placement is not implemented.
- **Minimized live previews.** Thumbnail content depends on whether Mutter retains the window's surface texture; a native application icon is always shown as a fallback.
- **Preferences survive removal.** `uninstall.sh` removes the installed extension but keeps your GSettings values for a later reinstall. Re-enable Ubuntu Dock from the commands above if you want to go back.
- **GNOME Shell 50 only.** `metadata.json` targets shell version 50.

<p align="center"><em>Floating Dock 1.1.1 &mdash; MIT License</em></p>
