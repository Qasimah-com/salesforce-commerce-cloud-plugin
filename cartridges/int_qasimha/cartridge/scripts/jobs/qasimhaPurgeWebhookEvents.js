'use strict';

var Logger = require('*/cartridge/scripts/qasimha/Logger');
var WebhookHandler = require('*/cartridge/scripts/qasimha/WebhookHandler');

function removeRecord(record) {
    var CustomObjectMgr = require('dw/object/CustomObjectMgr');
    var Transaction = require('dw/system/Transaction');
    Transaction.wrap(function () {
        CustomObjectMgr.remove(record);
    });
}

function execute(parameters) {
    var CustomObjectMgr = require('dw/object/CustomObjectMgr');
    var Status = require('dw/system/Status');
    var log = Logger.forCategory('webhook');
    var retention = parseInt(parameters && parameters.RetentionDays, 10);
    if (!(retention > 0)) {
        retention = 30;
    }
    var cutoff = new Date(Date.now() - retention * 24 * 60 * 60 * 1000);
    var removed = 0;
    var failed = 0;
    var iterator = CustomObjectMgr.queryCustomObjects(WebhookHandler.EVENT_OBJECT, 'creationDate < {0}', null, cutoff);
    try {
        while (iterator.hasNext()) {
            try {
                removeRecord(iterator.next());
                removed++;
            } catch (e) {
                failed++;
            }
        }
    } finally {
        iterator.close();
    }
    log.info('[webhook] purge finished', { removed: removed, failed: failed, retentionDays: retention });
    return failed > 0 ? new Status(Status.ERROR, 'ERROR', removed + ' removed, ' + failed + ' failed')
        : new Status(Status.OK, 'OK', removed + ' removed');
}

module.exports = {
    execute: execute
};
