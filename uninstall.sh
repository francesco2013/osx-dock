#!/usr/bin/env bash
set -euo pipefail
uuid=floating-dock@francesco2013.github.io
target=${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$uuid
if [[ ! -d "$target" ]]; then
    printf 'Floating Dock is already uninstalled.\n'
    exit 0
fi
enabled=$(gnome-extensions list --enabled)
if grep -Fxq "$uuid" <<< "$enabled"; then
    gnome-extensions disable "$uuid"
fi
if [[ -f "$target/restore-ubuntu-dock" ]]; then
    gnome-extensions enable ubuntu-dock@ubuntu.com
fi
rm -rf -- "$target"
printf 'Uninstalled %s\n' "$uuid"
