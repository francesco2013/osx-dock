import Gtk from 'gi://Gtk?version=4.0';

const app = new Gtk.Application({application_id: ARGV[0] ?? 'org.example.FloatingDockTest'});
app.connect('activate', () => {
    if (ARGV[1] === 'anchor') {
        // An undecorated, solid-color surface makes actual rendered bounds
        // measurable in compositor screenshots without confusing shadows or
        // titlebar decorations with a geometry error.
        const area = new Gtk.DrawingArea();
        area.set_draw_func((_area, cr) => {
            cr.setSourceRGB(0.06, 0.94, 0.25);
            cr.paint();
        });
        new Gtk.ApplicationWindow({application: app, title: 'Anchor test', decorated: false,
            default_width: 480, default_height: 320, child: area}).present();
        return;
    }
    for (let i = 0; i < 2; i++) {
        const window = new Gtk.ApplicationWindow({application: app, title: `Dock test ${i + 1}`,
            default_width: 480, default_height: 320, child: new Gtk.Label({label: `Window ${i + 1}`})});
        window.present();
    }
});
app.run([]);
