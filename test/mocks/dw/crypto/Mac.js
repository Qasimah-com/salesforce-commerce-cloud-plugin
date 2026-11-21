'use strict';

const crypto = require('crypto');

function Mac(algorithm) {
    this.algorithm = algorithm;
}

Mac.HMAC_SHA_256 = 'HmacSHA256';
Mac.HMAC_SHA_512 = 'HmacSHA512';

Mac.prototype.digest = function (message, key) {
    const nodeAlgorithm = this.algorithm === Mac.HMAC_SHA_512 ? 'sha512' : 'sha256';
    return crypto.createHmac(nodeAlgorithm, Buffer.from(String(key), 'utf8')).update(Buffer.from(String(message), 'utf8')).digest();
};

module.exports = Mac;
