import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {WINDOW_ANIMATIONS} from './lib/physics.js';

export default class FloatingDockPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage({title: 'Floating Dock', icon_name: 'preferences-desktop-display-symbolic'});
        window.add(page);
        const appearance = new Adw.PreferencesGroup({title: 'Appearance'});
        const behavior = new Adw.PreferencesGroup({title: 'Behavior'});
        page.add(appearance);
        page.add(behavior);

        const number = (group, title, subtitle, key, min, max, step, digits = 0) => {
            const row = new Adw.SpinRow({title, subtitle, digits,
                adjustment: new Gtk.Adjustment({lower: min, upper: max, step_increment: step, page_increment: step * 5})});
            settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
            group.add(row);
        };
        const toggle = (group, title, subtitle, key) => {
            const row = new Adw.SwitchRow({title, subtitle});
            settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
            group.add(row);
        };
        const choice = (group, title, subtitle, key, labels, values, descriptions = null) => {
            const row = new Adw.ComboRow({title, subtitle, model: Gtk.StringList.new(labels),
                selected: values.indexOf(settings.get_string(key))});
            const updateDescription = () => {
                if (descriptions)
                    row.subtitle = descriptions[row.selected] ?? subtitle;
            };
            updateDescription();
            const id = settings.connect(`changed::${key}`, () => {
                row.selected = values.indexOf(settings.get_string(key));
                updateDescription();
            });
            row.connect('notify::selected', () => {
                if (values[row.selected] !== undefined)
                    settings.set_string(key, values[row.selected]);
                updateDescription();
            });
            window.connect('close-request', () => {
                settings.disconnect(id);
                return false;
            });
            group.add(row);
        };
        number(appearance, 'Icon size', 'Base size in logical pixels', 'icon-size', 24, 96, 2);
        number(appearance, 'Magnification', 'Maximum scale at the pointer', 'magnification', 1, 2.5, 0.05, 2);
        number(appearance, 'Magnification radius', 'Distance from the pointer in logical pixels', 'spread', 48, 400, 4);
        toggle(appearance, 'Minimized window thumbnails', 'Show minimized windows beside running apps', 'minimized-thumbnails');
        choice(behavior, 'Visibility', 'Choose when the dock reserves space or slides away', 'visibility',
            ['Always show', 'Dodge active window', 'Auto-hide'], ['always', 'dodge', 'auto']);
        const animationValues = Object.keys(WINDOW_ANIMATIONS);
        choice(behavior, 'Window animation', 'Animation when opening, minimizing, restoring or closing a window', 'animation',
            animationValues.map(value => WINDOW_ANIMATIONS[value].label), animationValues,
            animationValues.map(value => WINDOW_ANIMATIONS[value].description));
        choice(behavior, 'Multiple-window click', 'Choose what happens when clicking an app with multiple open windows',
            'multi-window-click', ['Window overview', 'Show all windows', 'Window previews', 'Cycle windows'],
            ['overview', 'show-all', 'previews', 'cycle'], ['Display all app windows for selection', 'Restore and raise all app windows',
                'Choose a window from the preview popup', 'Focus the next open window']);
        toggle(behavior, 'All monitors', 'Show a dock on every connected display', 'all-monitors');
        const icons = new Adw.PreferencesGroup({title: 'Icons'});
        page.add(icons);
        toggle(icons, '3D animated icons',
            'Generate a 3D animated icon from each app\'s flat icon the first time it appears, then reuse the cached frames',
            'icon-3d');
    }
}
