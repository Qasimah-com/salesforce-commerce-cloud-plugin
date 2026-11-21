'use strict';

var Uuid = require('./Uuid');

function hmacSha256Hex(secret, message) {
    var Mac = require('dw/crypto/Mac');
    var Encoding = require('dw/crypto/Encoding');
    var mac = new Mac(Mac.HMAC_SHA_256);
    return Encoding.toHex(mac.digest(message, secret));
}

function randomHex(byteCount) {
    var SecureRandom = require('dw/crypto/SecureRandom');
    var Encoding = require('dw/crypto/Encoding');
    var random = new SecureRandom();
    var hex = '';
    while (hex.length < byteCount * 2) {
        hex += Encoding.toHex(random.nextBytes(byteCount));
    }
    return hex.substring(0, byteCount * 2);
}

function uuid() {
    try {
        return Uuid.v4(randomHex(16));
    } catch (e) {
        var UUIDUtils = require('dw/util/UUIDUtils');
        return UUIDUtils.createUUID();
    }
}

module.exports = {
    hmacSha256Hex: hmacSha256Hex,
    randomHex: randomHex,
    uuid: uuid
};
