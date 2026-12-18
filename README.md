# Floating Dock for GNOME Shell 50

Floating Dock is a standalone bottom-edge dock for GNOME Shell on Wayland. Its translucent blue-gray glass, rounded silhouette, native icons, animated lens magnification and window effects form a distinct desktop interface inspired by the behavior of floating docks. It uses the active Ubuntu icon theme through `Shell.App.create_icon_texture()` and St's regular themed icons.

## Install and use

Run from the repository root in a GNOME Shell 50 session.

```sh
./install.sh --enable
```

The installer copies the extension to `${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/floating-dock@local.invalid`, compiles its local GSettings schema and enables it. If Ubuntu Dock is currently enabled, the installer disables it and records that change for the uninstaller. On a new installation, GNOME may discover the directory only after a normal sign-out and sign-in. In that case run the same command once again after signing in. Install without enabling with `./install.sh`.

To open its preferences:

```sh
gnome-extensions prefs floating-dock@local.invalid
```

To switch temporarily back to Ubuntu Dock:

```sh
gnome-extensions disable floating-dock@local.invalid
gnome-extensions enable ubuntu-dock@ubuntu.com
```

To switch back to Floating Dock, disable Ubuntu Dock first and enable Floating Dock. The two extensions manage the same desktop area. Floating Dock restores the original GNOME overview dash on disable. The installer and uninstaller handle Ubuntu Dock's separate extension state.

```sh
./uninstall.sh
```

The uninstaller disables Floating Dock, restores Ubuntu Dock when the installer had disabled it, and removes the installed extension directory. Settings remain in the user's GSettings backend so reinstalling retains preferences. GNOME Shell caches imported ESM modules in the current process. After replacing the files with an updated version, sign out and back in to load the new code on Wayland.

## Interactions

- Hover an icon or move along the dock to expand the surrounding icons. The tooltip tracks the active icon.
- Click an idle app to launch it. Click a single-window app to focus it, or click it again when focused to minimize. Apps with multiple windows display a preview menu.
- Scroll over an app to cycle its windows. Middle-click opens a new window for apps that support it.
- Right-click an app for its window list, New Window, Keep in Dock / Remove from Dock and Quit. Click a minimized thumbnail to restore its window.
- Hold and drag a pinned app to reorder it. Release it well above the dock to unpin it.
- Click Trash to open the native trash location in the default file manager. Right-click for Open Trash and Empty Trash, which uses Nautilus' native confirmation dialog.
- Click Show Applications at the right end of the dock to open GNOME's application grid. Click again to return to the desktop or workspace overview. Super+A and Activities search are also available.

Preferences include icon size, maximum magnification, lens radius, dock visibility, window animation, monitor coverage and minimized thumbnails. Always-show reserves a stable edge strut. Dodge mode reacts to the focused window's frame intersecting the dock. Auto-hide reveals the dock at the bottom edge. Fullscreen windows suppress the dock on their monitor.

## Architecture

| File | Responsibility |
| --- | --- |
| `extension.js` | Extension lifecycle, monitor creation/rebuild, overview dash visibility, window icon geometry and restoration |
| `lib/apps.js` | Application system, favorites, window signals, launch state, native activation and trash |
| `lib/dock.js` | Screen-local actor tree, frame-clock rendering, hover, drag, launch bounce, tooltip, and strut |
| `lib/physics.js` | Pure cosine bell, analytical critically damped spring, dock geometry, bounce and mesh coordinates |
| `lib/windowEffects.js` | Clutter mesh deformation and Scale animation, Shell completion protocol and handler restoration |
| `lib/intellihide.js` | Active-window overlap, fullscreen checks, pointer edge reveal and Wayland barriers |
| `lib/menu.js` | Shell popup menu and multi-window preview with Clutter clones |
| `lib/lifetime.js` | Explicit signal ownership and cleanup |
| `prefs.js` / `schemas/` | GTK4/Adwaita preferences and local GSettings schema |
| `stylesheet.css` | Independent light/dark glass, pill-shaped tooltip, indicators and separators |

### Rendering and physics

`Clutter.Timeline` follows the actor's frame clock. The cosine lens has a continuous first derivative at its center and at its outer radius. A stable base coordinate system computes the expansion, then anchors the point beneath the mouse during lens movement. Screen-width fitting reduces magnification smoothly when the apps would otherwise exceed the monitor. Icon slots keep their base allocation and use transforms. Themed icons are rendered at peak magnification resolution and scaled into their slots. The glass/tint panels resize with the layout, with the rectangular background blur inset within the rounded tint. Springs use the analytical critically damped solution with measured elapsed time, so the curve is independent of the refresh rate. The launch bounce continues while the new window is pending, settles when a new window maps or Shell reports that the first launch completed, and times out after twelve seconds if a new window never appears. Reduced-motion settings use immediate positioning and the system window animation behavior.

### Minimize and restore

Shell 50 binds its native minimize and unminimize callbacks to its window-manager signal handlers during startup. The extension records and blocks those two handlers while enabled, connects its own callbacks, and restores the original handler IDs on disable. Unsupported window types, overview states, monitor-sized windows and missing destinations use Shell's native behavior. Genie uses a tiled `Clutter.DeformEffect` whose upper and lower edges contract at different times into the icon's rectangle. Scale uses the same destination with independent horizontal and vertical transforms. Both directions use the same curve. Minimize targets the measured app icon; restore starts at the measured minimized thumbnail when available, falling back to the app icon. Animation completion or interruption clears the effect, resets the actor transform and completes the corresponding `Shell.WM` operation.

### Environment observed before implementation

- Ubuntu 26.04.1 LTS, GNOME Shell 50.1, Mutter 50.1, GJS 1.88.0 and a Wayland session.
- Installed Ubuntu Dock `ubuntu-dock@ubuntu.com` version 105. Its `docking.js`, `dash.js`, `appIcons.js`, `intellihide.js` and supporting utilities were examined read-only for application tracking, favorites, struts, barriers and dash restoration.
- Shell/St/Clutter/Meta/Mtk/Cogl typelibs have API version 18 on this system. GTK 4 and Adwaita 1 typelibs are available. Relevant installed API checks confirmed `Shell.BlurEffect.radius`, `Shell.App`, `Shell.WindowTracker`, `Clutter.Timeline.actor`, `Clutter.DeformEffect`, `Meta.Barrier.backend`, `Meta.Window.set_icon_geometry`, `Mtk.Rectangle` and native St actors. The Shell JS resources were examined for its window-manager and layout completion contracts.
- `affectsInputRegion` is absent from Shell 50's chrome layout parameters. The extension uses reactive children and Shell's current `addChrome` / `addTopChrome` contract.

## Tests

```sh
npm test
glib-compile-schemas --strict --dry-run schemas
for script in install.sh uninstall.sh scripts/smoke-test.sh; do bash -n "$script"; done
./scripts/smoke-test.sh
```

The JavaScript math suite uses the built-in Node test runner without external dependencies. The shell smoke test creates temporary XDG config/data/cache/runtime directories, a private D-Bus session, a synthetic two-window GTK4 app and two virtual displays (1280×800 at 60 Hz and 1024×768 at 120 Hz). It uses virtual mouse movement in that compositor and does not change host Shell settings. The script prints the temporary log directory, which contains Shell logs and rendered PNG screenshots of the hover state, light/dark appearance, window menus, Genie in motion, thumbnails, edge reveal and preferences. Ubuntu’s installed Yaru icons and wallpaper are used in the private settings backend when available.

### Observed test results

The final rendered headless run completed 70 interaction assertions and the subsequent disable/enable/disable cycle with the extension reporting active and an empty error field after re-enable. The seven physics tests passed, and strict schema compilation and JavaScript/shell syntax checks passed. An isolated command fixture also verified schema installation, stock-dock state capture, uninstallation and restoration of the stock-dock state.

| Area | Verified in the isolated compositor |
| --- | --- |
| Layout and settings | Primary dock, hidden native dash, two displays, stable always-show struts, light/dark appearance, live icon-size change |
| Pointer | Native virtual pointer motion at the icon, magnification, tooltip, return to baseline |
| Applications | Native app launch, two tracked Wayland windows, running indicator, launch bounce scheduling and settling |
| Mouse and keyboard interactions | Actual click launch, pinned reorder, drag-away unpin, wheel cycling, left-click previews, right-click menu, Escape dismissal, Alt+F4, single-window click minimize/restore |
| Trash | Right-click menu, open action, empty/nonempty sensitivity and a confirmation-required D-Bus request to a mock Nautilus service with a disposable fixture |
| Show Applications | Ubuntu-themed launcher, native app grid, desktop/overview toggle behavior and layout clearance above the magnified dock |
| Window effects | Genie and reverse Genie active and completed, captured live mesh deformation, minimized thumbnail and click-to-restore, Scale and reverse Scale completed |
| Visibility | Overlapping and non-overlapping dodge cases, auto-hide, released struts, bottom edge reveal, fullscreen hide and return |
| Preferences/lifecycle | Preferences window opened, actual plus/minus clicks updated icon size, extension disabled, re-enabled and disabled again |

No JS errors, GJS warnings/criticals or St/Clutter criticals were reported in the final compositor log, including shutdown. The separate GNOME Extensions preferences process emitted two GJS introspection warnings about mismatched getter/setter metadata for `Adw.PreferencesWindow::visible-page`; its preferences window opened successfully. The private session also emitted expected service warnings for unavailable systemd transient scope creation, FUSE/portal mounts, PipeWire and shutdown service connections. A completely warning-free session was therefore unavailable on the target environment.

### Nested Wayland development

The older command `dbus-run-session -- gnome-shell --nested --wayland` failed on GNOME Shell 50.1 with `Unknown option --nested`. GNOME 49 and later use `--devkit` instead, as documented in the [GNOME JavaScript extension development guide](https://gjs.guide/extensions/development/creating.html).

```sh
(
    test_root=$(mktemp -d)
    export XDG_CONFIG_HOME="$test_root/config"
    export XDG_DATA_HOME="$test_root/data"
    export XDG_CACHE_HOME="$test_root/cache"
    export GSETTINGS_BACKEND=keyfile
    mkdir -p "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME"
    ./install.sh
    gsettings set org.gnome.shell enabled-extensions "['floating-dock@local.invalid']"
    gsettings set org.gnome.shell disable-user-extensions false
    dbus-run-session -- gnome-shell --devkit --wayland --wayland-display="floating-dock-dev-$$"
)
```

The target machine's Shell started with `--devkit` but Mutter reported that `/usr/libexec/mutter-devkit` was missing. A visible nested desktop was therefore unavailable in this environment. The automated test instead starts an isolated **headless Wayland compositor** with virtual displays through the installed GNOME Shell 50.1 binary. This tests live Shell/GJS code paths and animation execution while keeping the host session running. Once the devkit helper is installed, a visible development instance can be used to inspect rendering, pointer feel and window deformation on physical monitors.

The design and effect curves are original implementations. Pixel-level visual matching, subjective animation parity, fractional scaling and actual presentation frame pacing on physical 60/120 Hz displays have not been measured. Side-edge placement is outside the current bottom-edge implementation. Minimized live preview content depends on whether Mutter retains the window surface texture; a native application icon remains available in each thumbnail slot.
