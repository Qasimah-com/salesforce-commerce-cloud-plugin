'use strict';

const crypto = require('crypto');

function SecureRandom() {}

SecureRandom.prototype.nextBytes = function (count) {
    return crypto.randomBytes(count);
};

module.exports = SecureRandom;
