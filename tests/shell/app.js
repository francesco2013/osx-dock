import Gtk from 'gi://Gtk?version=4.0';

const app = new Gtk.Application({application_id: ARGV[0] ?? 'org.example.FloatingDockTest'});
app.connect('activate', () => {
    for (let i = 0; i < 2; i++) {
        const window = new Gtk.ApplicationWindow({application: app, title: `Dock test ${i + 1}`,
            default_width: 480, default_height: 320, child: new Gtk.Label({label: `Window ${i + 1}`})});
        window.present();
    }
});
app.run([]);
