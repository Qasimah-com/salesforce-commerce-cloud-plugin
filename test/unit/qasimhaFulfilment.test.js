'use strict';

const OrderMgr = require('dw/order/OrderMgr');
const Order = require('dw/order/Order');
const LocalServiceRegistry = require('dw/svc/LocalServiceRegistry');
const Site = require('dw/system/Site');
const dwLogger = require('dw/system/Logger');
const job = require('*/cartridge/scripts/jobs/qasimhaFulfilment');
const purge = require('*/cartridge/scripts/jobs/qasimhaPurgeWebhookEvents');
const CustomObjectMgr = require('dw/object/CustomObjectMgr');
const factories = require('../mocks/factories');

function shipped(overrides) {
    return OrderMgr.register(factories.order(Object.assign({
        status: Order.ORDER_STATUS_OPEN, shippingStatus: Order.SHIPPING_STATUS_SHIPPED, trackingNumber: 'ARX123',
        custom: { qasimhaOrderId: 'q-' + Math.random().toString(16).slice(2), qasimhaFulfilled: false }
    }, overrides || {})));
}

describe('qasimhaFulfilment job', () => {
    beforeEach(() => {
        OrderMgr.reset();
        LocalServiceRegistry.reset();
        Site.reset();
        dwLogger.reset();
        CustomObjectMgr.reset();
    });

    test('reports each shipped order once with the carrier and tracking number', () => {
        const order = shipped({ orderNo: 'A1' });
        LocalServiceRegistry.setHttp(() => ({ statusCode: 200, text: '{"success":true,"uuid":"u","data":{"id":"q","status":6}}' }));
        const status = job.execute({ LookbackDays: '30' });
        expect(status.error).toBe(false);
        expect(status.message).toBe('1 fulfilled, 0 failed of 1 candidates');
        expect(order.custom.qasimhaFulfilled).toBe(true);
        expect(order.custom.qasimhaStatus).toBe('FullyFulfilled');
        expect(JSON.parse(LocalServiceRegistry.calls[0].body)).toEqual({ shippingCompany: 'Standard', trackingNumber: 'ARX123' });
        expect(LocalServiceRegistry.calls[0].url).toContain('/api/v1/merchant/orders/' + order.custom.qasimhaOrderId + '/fulfill');
        expect(job.execute({}).message).toBe('0 fulfilled, 0 failed of 1 candidates');
        expect(LocalServiceRegistry.calls).toHaveLength(1);
    });

    test('skips unplaced orders, gives up on API refusals and retries transport failures', () => {
        shipped({ orderNo: 'C1', status: Order.ORDER_STATUS_CREATED });
        const refused = shipped({ orderNo: 'R1' });
        const retried = shipped({ orderNo: 'T1' });
        let call = 0;
        LocalServiceRegistry.setHttp((request) => {
            call++;
            if (request.url.indexOf(refused.custom.qasimhaOrderId) !== -1) {
                return { statusCode: 400, text: '{"success":false,"uuid":"u","code":"INVALID_STATUS","message":"cannot"}' };
            }
            throw new Error('Read timed out');
        });
        const status = job.execute({ LookbackDays: 'x' });
        expect(status.error).toBe(true);
        expect(status.message).toBe('1 fulfilled, 1 failed of 3 candidates');
        expect(refused.custom.qasimhaFulfilled).toBe(true);
        expect(refused.notes[0].subject).toBe('Qasimha fulfilment refused');
        expect(retried.custom.qasimhaFulfilled).toBe(false);
        expect(call).toBe(2);
    });

    test('the purge step removes old webhook records only', () => {
        const old = CustomObjectMgr.createCustomObject('QasimhaWebhookEvent', 'evt_old');
        old.creationDate = new Date(Date.now() - 40 * 24 * 3600 * 1000);
        CustomObjectMgr.createCustomObject('QasimhaWebhookEvent', 'evt_new');
        const status = purge.execute({ RetentionDays: '30' });
        expect(status.error).toBe(false);
        expect(status.message).toBe('1 removed');
        expect(CustomObjectMgr.getCustomObject('QasimhaWebhookEvent', 'evt_old')).toBeNull();
        expect(CustomObjectMgr.getCustomObject('QasimhaWebhookEvent', 'evt_new')).not.toBeNull();
    });
});
