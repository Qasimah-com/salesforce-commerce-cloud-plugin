'use strict';

const crypto = require('crypto');

module.exports = {
    createUUID: function () {
        return crypto.randomBytes(14).toString('base64').replace(/[^A-Za-z0-9]/g, '').substring(0, 28);
    }
};
