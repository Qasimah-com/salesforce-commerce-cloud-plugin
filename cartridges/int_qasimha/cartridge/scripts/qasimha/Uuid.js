'use strict';

var V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
var HEX32 = /^[0-9a-fA-F]{32}$/;

function fromHex(hex32) {
    if (typeof hex32 !== 'string' || !HEX32.test(hex32)) {
        throw new Error('A UUID needs 32 hex characters of randomness');
    }
    var h = hex32.toLowerCase();
    var variant = ((parseInt(h.charAt(16), 16) & 0x3) | 0x8).toString(16);
    return h.substring(0, 8) + '-' + h.substring(8, 12) + '-4' + h.substring(13, 16) + '-' + variant + h.substring(17, 20) + '-' + h.substring(20, 32);
}

function v4(randomHex) {
    return fromHex(typeof randomHex === 'function' ? randomHex(16) : randomHex);
}

function isV4(value) {
    return typeof value === 'string' && V4.test(value);
}

module.exports = {
    fromHex: fromHex,
    v4: v4,
    isV4: isV4
};
