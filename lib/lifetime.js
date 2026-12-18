export class Connections {
    constructor() {
        this.entries = [];
    }

    connect(object, signal, callback) {
        const id = object.connect(signal, callback);
        this.entries.push([object, id]);
        return id;
    }

    destroy() {
        for (const [object, id] of this.entries.splice(0).reverse())
            object.disconnect(id);
    }
}
