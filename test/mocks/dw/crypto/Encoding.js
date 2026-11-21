'use strict';

module.exports = {
    toHex: function (bytes) {
        return Buffer.from(bytes).toString('hex');
    },
    toBase64: function (bytes) {
        return Buffer.from(bytes).toString('base64');
    }
};
