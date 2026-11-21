'use strict';

let store = {};

function keyOf(type, key) {
    return type + '::' + key;
}

module.exports = {
    reset: function () { store = {}; },
    all: function (type) {
        return Object.keys(store).filter(function (k) { return k.indexOf(type + '::') === 0; }).map(function (k) { return store[k]; });
    },
    getCustomObject: function (type, key) {
        return store[keyOf(type, key)] || null;
    },
    createCustomObject: function (type, key) {
        if (store[keyOf(type, key)]) {
            throw new Error('duplicate custom object ' + type + ' ' + key);
        }
        const record = { type: type, key: key, custom: {}, creationDate: new Date() };
        store[keyOf(type, key)] = record;
        return record;
    },
    remove: function (record) {
        delete store[keyOf(record.type, record.key)];
    },
    queryCustomObjects: function (type, query, sort, cutoff) {
        const rows = this.all(type).filter(function (record) {
            return !(query && query.indexOf('creationDate <') === 0) || record.creationDate < cutoff;
        });
        let index = 0;
        return {
            hasNext: function () { return index < rows.length; },
            next: function () { return rows[index++]; },
            close: function () {}
        };
    }
};
