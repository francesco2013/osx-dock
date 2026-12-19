# Window Animations

Floating Dock provides **seven dock-anchored window animation modes** that apply to **opening, minimizing, restoring, and closing** windows. Every mode targets the live stage bounds of the window's dock icon (or its minimized thumbnail when restoring) and adapts automatically to any display resolution and integer or fractional scaling factor.

## Effects Overview

| Mode | Key | Type | Duration | Behavior | Demo |
| --- | --- | --- | --- | --- | --- |
| **Genie** | `genie` | Mesh deformation | 420 ms | Pinches into a curved funnel, then glides into the dock. | [GIF](demo/effects/genie.gif) · [MP4](demo/effects/genie.mp4) |
| **Scale** | `scale` | Actor transform | 260 ms | Smooth, centered compression and expansion into the dock icon. | [GIF](demo/effects/scale.gif) · [MP4](demo/effects/scale.mp4) |
| **Suck** | `suck` | Mesh deformation | 350 ms | A quick, asymmetric pull toward the dock icon. | [GIF](demo/effects/suck.gif) · [MP4](demo/effects/suck.mp4) |
| **Liquid Ripple** | `ripple` | Mesh deformation | 420 ms | Gentle flowing waves while the window contracts. | [GIF](demo/effects/ripple.gif) · [MP4](demo/effects/ripple.mp4) |
| **Accordion Fold** | `fold` | Mesh deformation | 360 ms | A sequence of clean geometric pleats. | [GIF](demo/effects/fold.gif) · [MP4](demo/effects/fold.mp4) |
| **Spring Zoom** | `spring-zoom` | Actor transform | 300 ms | A critically damped zoom with a small settling bounce on restore. | [GIF](demo/effects/spring-zoom.gif) · [MP4](demo/effects/spring-zoom.mp4) |
| **System style** | `system` | Actor transform | 250 ms | A short GNOME-style scale transition anchored to the dock. | — |

## Switching Effects

Open the preferences window (`gnome-extensions prefs floating-dock@francesco2013.github.io`) and choose **Behavior → Window animation**, or switch via `gsettings`:

```sh
SCHEMA_DIR="$HOME/.local/share/gnome-shell/extensions/floating-dock@francesco2013.github.io/schemas"
gsettings --schemadir "$SCHEMA_DIR" set org.gnome.shell.extensions.floating-dock animation 'ripple'
```

## How Dock Anchoring Works

- **Open (`map`)**: Waits until both the window actor and its dock icon allocation are ready, then animates the window out of the dock icon (for both pinned and newly launched unpinned apps).
- **Minimize (`minimize`)**: Funnels or scales the window into its dock icon while keeping the dock layout stable during the transition, then shows its minimized thumbnail (when enabled).
- **Restore (`unminimize`)**: Emerges from the minimized window thumbnail when present, or from the application's dock icon otherwise.
- **Close (`destroy`)**: Anchors the closing animation to the app's dock icon and keeps an unpinned app's icon in place until its last window finishes closing.
- **Hidden docks & interruptions**: Auto-hidden or dodging docks reveal automatically for the transition. Rapid reversals (such as unminimizing mid-minimize) resume smoothly from the exact intermediate phase.
- **Reduced motion**: Respects GNOME's Accessibility reduced-motion preference (`enable-animations = false`) by completing transitions immediately.

## Automatic Resolution & Scaling Adaptation

On Wayland displays with integer or fractional scaling (such as 125%, 150%, 175%, or 200% HiDPI), Mutter renders `Clutter.DeformEffect` offscreen textures in scaled resource pixels while stage coordinates and paint volumes use logical desktop pixels.

Floating Dock reads each window actor's live `resource_scale` and stage geometry on every frame, converts mesh deformation targets and expanded paint-volume bounds between logical and texture units dynamically, and listens to both `monitors-changed` and `St.ThemeContext` `scale-factor` changes. Changing resolution, changing display scaling, or moving windows across monitors with different scale factors works automatically without restarting GNOME Shell.
