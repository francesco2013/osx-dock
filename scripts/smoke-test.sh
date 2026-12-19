#!/usr/bin/env bash
# Runs only an isolated compositor and a throwaway test application.
set -euo pipefail
if [[ $# -gt 1 || ( $# -eq 1 && $1 != --fractional ) ]]; then
    printf 'Usage: %s [--fractional]\n' "$0" >&2
    exit 2
fi
export DOCK_TEST_FRACTIONAL=0
if [[ ${1:-} == --fractional ]]; then
    export DOCK_TEST_FRACTIONAL=1
fi
repo=$(cd -- "$(dirname -- "$0")/.." && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/floating-dock-test.XXXXXX")
mkdir -p "$work"/{config,data,cache,runtime}
chmod 700 "$work/runtime"
export XDG_CONFIG_HOME="$work/config" XDG_DATA_HOME="$work/data" XDG_CACHE_HOME="$work/cache" XDG_RUNTIME_DIR="$work/runtime"
export GSETTINGS_BACKEND=keyfile XDG_CURRENT_DESKTOP=GNOME
unset DBUS_SESSION_BUS_ADDRESS DISPLAY WAYLAND_DISPLAY GNOME_SETUP_DISPLAY XDG_SESSION_ID
export DOCK_TEST_WORK="$work"
"$repo/install.sh"
driver="$work/data/gnome-shell/extensions/floating-dock-test@local.invalid"
mkdir -p "$driver" "$work/data/applications"
cp "$repo/tests/shell/driver.js" "$driver/extension.js"
cp "$repo/tests/shell/app.js" "$work/app.js"
cat > "$driver/metadata.json" <<'JSON'
{"uuid":"floating-dock-test@local.invalid","name":"Floating Dock Test","description":"Temporary test driver","shell-version":["50"]}
JSON
cat > "$work/data/applications/org.example.FloatingDockTest.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Dock Test
Exec=gjs -m $work/app.js
Icon=applications-system
Terminal=false
StartupNotify=true
DESKTOP
cat > "$work/data/applications/org.example.FloatingDockUnpinnedTest.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Dock Test Unpinned
Exec=gjs -m $work/app.js org.example.FloatingDockUnpinnedTest anchor
Icon=applications-system
Terminal=false
StartupNotify=true
DESKTOP
cat > "$work/data/applications/org.example.FloatingDockPinnedAnchor.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Dock Test Pinned Anchor
Exec=gjs -m $work/app.js org.example.FloatingDockPinnedAnchor anchor
Icon=applications-system
Terminal=false
StartupNotify=true
DESKTOP
gsettings set org.gnome.shell enabled-extensions "['floating-dock-test@local.invalid', 'floating-dock@francesco2013.github.io']"
gsettings set org.gnome.shell favorite-apps "['org.example.FloatingDockTest.desktop', 'org.gnome.Calculator.desktop', 'org.gnome.Nautilus.desktop', 'org.example.FloatingDockPinnedAnchor.desktop']"
gsettings set org.gnome.shell disable-user-extensions false
if [[ $DOCK_TEST_FRACTIONAL == 1 ]]; then
    gsettings set org.gnome.mutter experimental-features "['scale-monitor-framebuffer', 'xwayland-native-scaling']"
else
    gsettings set org.gnome.mutter experimental-features '[]'
fi
# Use Ubuntu's installed visual assets in the private settings backend.
if [[ -d /usr/share/icons/Yaru ]]; then
    gsettings set org.gnome.desktop.interface icon-theme Yaru
fi
if [[ -f /usr/share/backgrounds/warty-final-ubuntu.png ]]; then
    gsettings set org.gnome.desktop.background picture-uri 'file:///usr/share/backgrounds/warty-final-ubuntu.png'
    gsettings set org.gnome.desktop.background picture-uri-dark 'file:///usr/share/backgrounds/warty-final-ubuntu.png'
fi
printf 'Isolated logs: %s\n' "$work"
dbus-run-session -- bash -c '
set -euo pipefail
log="$DOCK_TEST_WORK/shell.log"
if [[ $DOCK_TEST_FRACTIONAL == 1 ]]; then
    monitors=(--virtual-monitor=5120x1440@120)
else
    monitors=(--virtual-monitor=1280x800@60 --virtual-monitor=1024x768@120)
fi
gnome-shell --headless --wayland --no-x11 "${monitors[@]}" --wayland-display=dock-test --mode=user >"$log" 2>&1 &
pid=$!
cleanup() {
    if kill -0 "$pid" 2>/dev/null; then
        for uuid in floating-dock-test@local.invalid floating-dock@francesco2013.github.io; do
            timeout 3s gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Extensions.DisableExtension "$uuid" >/dev/null 2>&1 || true
        done
        kill "$pid" 2>/dev/null || true
    fi
    wait "$pid" 2>/dev/null || true
}
trap cleanup EXIT
for i in $(seq 1 240); do
    if grep -q "DOCK TEST COMPLETE\|DOCK TEST FAIL" "$log"; then break; fi
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 1
done
grep "DOCK TEST" "$log" || true
if ! grep -q "DOCK TEST COMPLETE" "$log" || grep -q "DOCK TEST FAIL" "$log"; then
    printf "Test did not complete. Inspect %s\n" "$log" >&2
    exit 1
fi
call() {
    gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method "org.gnome.Shell.Extensions.$1" "$2"
}
call DisableExtension floating-dock-test@local.invalid
call DisableExtension floating-dock@francesco2013.github.io
sleep 1
call EnableExtension floating-dock@francesco2013.github.io
sleep 2
call GetExtensionInfo floating-dock@francesco2013.github.io | tee "$DOCK_TEST_WORK/extension-info"
grep -q "'\''state'\'': <1.0>" "$DOCK_TEST_WORK/extension-info"
call DisableExtension floating-dock@francesco2013.github.io
sleep 1
if grep -E "DOCK TEST FAIL|JS ERROR|Gjs-(CRITICAL|WARNING)|Clutter-CRITICAL|St-CRITICAL|Extension floating-dock@francesco2013.github.io:" "$log"; then
    printf "Shell logged JavaScript errors.\n" >&2
    exit 1
fi
printf "Wayland test and lifecycle checks passed.\n"
' > "$work/runner.log" 2>&1 || { grep -E 'DOCK TEST|JS ERROR|Gjs-(CRITICAL|WARNING)|Clutter-CRITICAL|St-CRITICAL|Extension floating-dock@francesco2013.github.io:' "$work/shell.log" | head -80 || true; tail -10 "$work/runner.log"; exit 1; }
if grep -E 'DOCK TEST FAIL|JS ERROR|Gjs-(CRITICAL|WARNING)|Clutter-CRITICAL|St-CRITICAL' "$work/shell.log"; then
    printf 'Shell logged JavaScript or actor errors during shutdown.\n' >&2
    exit 1
fi
grep -E 'DOCK TEST|Wayland test' "$work/runner.log"
