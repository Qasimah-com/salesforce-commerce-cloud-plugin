'use strict';

const OrderOutcomeRule = require('*/cartridge/scripts/qasimha/OrderOutcomeRule');
const declined = require('../fixtures/order-detail.declined.json');

describe('OrderOutcomeRule', () => {
    test('normalises integer and string statuses to the contract names', () => {
        expect(OrderOutcomeRule.normaliseStatus(5)).toBe('Confirmed');
        expect(OrderOutcomeRule.normaliseStatus('12')).toBe('AwaitingCheckout');
        expect(OrderOutcomeRule.normaliseStatus('confirmed')).toBe('Confirmed');
        expect(OrderOutcomeRule.normaliseStatus('SomethingNew')).toBe('SomethingNew');
        expect(OrderOutcomeRule.normaliseStatus(99)).toBe('99');
        expect(OrderOutcomeRule.normaliseStatus(null)).toBeNull();
    });

    test('classifies statuses', () => {
        expect(OrderOutcomeRule.classify('Confirmed')).toBe('confirmed');
        expect(OrderOutcomeRule.classify(3)).toBe('declined');
        expect(OrderOutcomeRule.classify('Expired')).toBe('closed');
        expect(OrderOutcomeRule.classify('Voided')).toBe('closed');
        expect(OrderOutcomeRule.classify('AwaitingCheckout')).toBe('open');
        expect(OrderOutcomeRule.classify('FullyFulfilled')).toBe('after_payment');
        expect(OrderOutcomeRule.classify('Whatever')).toBe('unknown');
        expect(OrderOutcomeRule.classify(null)).toBe('unknown');
    });

    test('pays only a Confirmed order with the same reference and total to the halala', () => {
        const expected = { reference: 'ORDER-1', totalAmount: 1200 };
        expect(OrderOutcomeRule.evaluate({ status: 'Confirmed', orderReferenceId: 'ORDER-1', totalAmount: 1200.0 }, expected)).toEqual({ paid: true, status: 'Confirmed', reason: 'confirmed' });
        expect(OrderOutcomeRule.evaluate({ status: 5, orderReferenceId: 'ORDER-1', totalAmount: 1200.004 }, expected).paid).toBe(true);
        expect(OrderOutcomeRule.evaluate({ status: 'Confirmed', orderReferenceId: 'ORDER-1', totalAmount: 1200.01 }, expected)).toEqual({ paid: false, status: 'Confirmed', reason: 'total' });
        expect(OrderOutcomeRule.evaluate({ status: 'Confirmed', orderReferenceId: 'ORDER-2', totalAmount: 1200 }, expected).reason).toBe('reference');
        expect(OrderOutcomeRule.evaluate({ status: 'AwaitingCheckout', orderReferenceId: 'ORDER-1', totalAmount: 1200 }, expected).reason).toBe('status');
        expect(OrderOutcomeRule.evaluate({ status: 'Confirmed', orderReferenceId: 'ORDER-1', totalAmount: null }, expected).reason).toBe('total');
        expect(OrderOutcomeRule.evaluate({ status: 'Confirmed', orderReferenceId: 'ORDER-1', totalAmount: 1200 }, { reference: '', totalAmount: 1200 }).reason).toBe('reference');
        expect(OrderOutcomeRule.evaluate(null, expected)).toEqual({ paid: false, status: null, reason: 'no_order' });
    });

    test('the recorded declined order is not paid', () => {
        const outcome = OrderOutcomeRule.evaluate(declined.data, { reference: declined.data.orderReferenceId, totalAmount: 250 });
        expect(outcome).toEqual({ paid: false, status: 'Declined', reason: 'status' });
        expect(OrderOutcomeRule.classify(declined.data.status)).toBe('declined');
    });
});
