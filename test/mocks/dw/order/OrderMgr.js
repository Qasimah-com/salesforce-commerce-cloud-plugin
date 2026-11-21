'use strict';

const Order = require('./Order');
const Status = require('../system/Status');

let orders = {};

module.exports = {
    reset: function () { orders = {}; },
    register: function (order) { orders[order.getOrderNo()] = order; return order; },
    all: function () { return Object.keys(orders).map(function (key) { return orders[key]; }); },
    getOrder: function (orderNo, orderToken) {
        const order = orders[orderNo] || null;
        if (order && orderToken !== undefined && order.getOrderToken() !== orderToken) {
            return null;
        }
        return order;
    },
    placeOrder: function (order) {
        if (order.getStatus().value !== Order.ORDER_STATUS_CREATED) {
            return new Status(Status.ERROR, 'ORDER_NOT_CREATED', 'only CREATED orders can be placed');
        }
        order.setStatus(Order.ORDER_STATUS_NEW);
        return new Status(Status.OK);
    },
    failOrder: function (order, reopen) {
        order.setStatus(Order.ORDER_STATUS_FAILED);
        order.reopened = Boolean(reopen);
        return new Status(Status.OK);
    },
    cancelOrder: function (order) {
        if (order.getStatus().value === Order.ORDER_STATUS_COMPLETED) {
            return new Status(Status.ERROR, 'ORDER_COMPLETED', 'cannot cancel');
        }
        order.setStatus(Order.ORDER_STATUS_CANCELLED);
        return new Status(Status.OK);
    },
    processOrders: function (callback) {
        this.all().forEach(callback);
    }
};
