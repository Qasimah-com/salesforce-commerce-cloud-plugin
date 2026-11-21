'use strict';

module.exports = {
    msg: function (key) { return key; },
    msgf: function (key) { return key + ' ' + Array.prototype.slice.call(arguments, 3).join(' '); }
};
