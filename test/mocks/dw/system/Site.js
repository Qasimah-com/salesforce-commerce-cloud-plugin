'use strict';

let preferences = {};

const current = {
    getName: function () { return 'Test Site'; },
    getID: function () { return 'RefArch'; },
    getCustomPreferenceValue: function (name) {
        return Object.prototype.hasOwnProperty.call(preferences, name) ? preferences[name] : null;
    }
};

module.exports = {
    getCurrent: function () { return current; },
    setPreferences: function (values) { preferences = Object.assign({}, values); },
    reset: function () { preferences = {}; }
};
