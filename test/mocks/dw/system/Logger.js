'use strict';

const lines = [];

function record(level, category) {
    return function (message) {
        lines.push({ level: level, category: category, message: message });
    };
}

module.exports = {
    lines: lines,
    reset: function () {
        lines.length = 0;
    },
    getLogger: function (prefix, category) {
        const name = (prefix || '') + '/' + (category || '');
        return {
            debug: record('debug', name),
            info: record('info', name),
            warn: record('warn', name),
            error: record('error', name),
            isDebugEnabled: function () { return true; }
        };
    }
};
