'use strict';

var QasimhaClient = require('./QasimhaClient');
var Logger = require('./Logger');
var Config = require('./Config');

function client(options) {
    var service = require('*/cartridge/scripts/services/qasimhaService');
    var opts = options || {};
    var keyEnvironment = service.keyEnvironment();
    if (keyEnvironment && keyEnvironment !== Config.environment()) {
        Logger.forCategory('api').warn('[api] the service credential key belongs to another environment', {
            keyEnvironment: keyEnvironment,
            environment: Config.environment(),
            key: service.maskedKey()
        });
    }
    return QasimhaClient.create({
        call: service.call,
        logger: Logger.forCategory('api'),
        language: opts.language || 'en'
    });
}

module.exports = {
    client: client
};
