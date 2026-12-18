#!/usr/bin/env bash
set -euo pipefail
uuid=floating-dock@francesco2013.github.io
source_dir=$(cd -- "$(dirname -- "$0")" && pwd)
base_dir=${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions
target=$base_dir/$uuid
if [[ $# -gt 1 || ( $# -eq 1 && $1 != --enable ) ]]; then
    printf 'Usage: %s [--enable]\n' "$0" >&2
    exit 2
fi
mkdir -p -- "$base_dir"
stage=$(mktemp -d -- "$base_dir/.floating-dock.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
cp -- "$source_dir/metadata.json" "$source_dir/extension.js" "$source_dir/prefs.js" "$source_dir/stylesheet.css" "$stage/"
cp -r -- "$source_dir/lib" "$source_dir/schemas" "$stage/"
glib-compile-schemas --strict "$stage/schemas"
if [[ -d "$target" ]]; then
    if [[ -f "$target/restore-ubuntu-dock" ]]; then
        cp -- "$target/restore-ubuntu-dock" "$stage/"
    fi
    rm -rf -- "$target"
fi
mv -- "$stage" "$target"
printf 'Installed %s\n' "$uuid"
if [[ ${1:-} == --enable ]]; then
    enabled=$(gnome-extensions list --enabled)
    if grep -Fxq ubuntu-dock@ubuntu.com <<< "$enabled"; then
        gnome-extensions disable ubuntu-dock@ubuntu.com
        touch "$target/restore-ubuntu-dock"
    fi
    active=false
    if gnome-extensions enable "$uuid"; then
        # Shell discovers/activates user extensions asynchronously.
        for ((attempt=0; attempt<100; attempt++)); do
            info=$(LC_ALL=C gnome-extensions info "$uuid" 2>/dev/null || true)
            if grep -Eq 'State: (ACTIVE|ENABLED)$' <<< "$info"; then
                active=true
                break
            fi
            if grep -Eq 'State: (ERROR|OUT_OF_DATE)$' <<< "$info"; then
                break
            fi
            sleep 0.1
        done
    fi
    if [[ $active != true ]]; then
        gnome-extensions disable "$uuid" 2>/dev/null || true
        if [[ -f "$target/restore-ubuntu-dock" ]]; then
            gnome-extensions enable ubuntu-dock@ubuntu.com
            rm -- "$target/restore-ubuntu-dock"
        fi
        printf 'Floating Dock did not become active. If newly installed, sign out and back in, then rerun with --enable.\n' >&2
        exit 1
    fi
fi
