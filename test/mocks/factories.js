'use strict';

const Order = require('./dw/order/Order');

function money(value, currency) {
    return { value: value, currencyCode: currency || 'SAR', available: value !== null && value !== undefined };
}

function collection(items) {
    return {
        toArray: function () { return items.slice(); },
        get empty() { return items.length === 0; },
        get length() { return items.length; },
        size: function () { return items.length; }
    };
}

function address(overrides) {
    return Object.assign({
        firstName: 'Noura',
        lastName: 'Al-Shammari',
        address1: 'King Fahd Road 12',
        address2: null,
        city: 'Riyadh',
        stateCode: 'Riyadh',
        postalCode: '12345',
        countryCode: { value: 'SA' },
        phone: '0512349999'
    }, overrides || {});
}

function line(overrides) {
    const spec = Object.assign({ id: 'SKU-1', name: 'Item', quantity: 1, gross: 100, tax: 13.04, adjustedGross: null }, overrides || {});
    return {
        productID: spec.id,
        productName: spec.name,
        UUID: 'uuid-' + spec.id,
        quantityValue: spec.quantity,
        grossPrice: money(spec.gross),
        adjustedGrossPrice: money(spec.adjustedGross === null ? spec.gross : spec.adjustedGross),
        tax: money(spec.tax),
        product: spec.image === false ? null : { getImage: function () { return { getHttpsURL: function () { return { toString: function () { return 'https://shop.example/images/' + spec.id + '.jpg'; } }; } }; } }
    };
}

function order(overrides) {
    const spec = Object.assign({
        orderNo: '00001234',
        orderToken: 'tok-1234',
        status: Order.ORDER_STATUS_CREATED,
        total: 1362.10,
        merchandise: 1100.00,
        shipping: 25.00,
        currency: 'SAR',
        lines: [line()],
        custom: {},
        email: 'shopper@example.com',
        locale: 'ar_SA',
        registered: false,
        orderCount: 0,
        shippingStatus: Order.SHIPPING_STATUS_NOTSHIPPED,
        trackingNumber: null,
        shippingMethodName: 'Standard'
    }, overrides || {});
    let status = spec.status;
    let confirmationStatus = Order.CONFIRMATION_STATUS_NOTCONFIRMED;
    let exportStatus = Order.EXPORT_STATUS_NOTEXPORTED;
    let paymentStatus = Order.PAYMENT_STATUS_NOTPAID;
    const notes = [];
    const transaction = { transactionID: null, type: null, processor: null,
        setTransactionID: function (id) { this.transactionID = id; },
        setType: function (type) { this.type = type; },
        setPaymentProcessor: function (processor) { this.processor = processor; } };
    const instrument = {
        paymentMethod: 'QASIMHA',
        getPaymentMethod: function () { return 'QASIMHA'; },
        getPaymentTransaction: function () { return transaction; }
    };
    const customerRecord = {
        registered: spec.registered,
        getID: function () { return 'cust-1'; },
        getOrderHistory: function () { return { orderCount: spec.orderCount }; }
    };
    return {
        custom: Object.assign({}, spec.custom),
        notes: notes,
        instrument: instrument,
        transaction: transaction,
        reopened: false,
        getOrderNo: function () { return spec.orderNo; },
        getOrderToken: function () { return spec.orderToken; },
        getStatus: function () { return { value: status }; },
        setStatus: function (value) { status = value; },
        getConfirmationStatus: function () { return { value: confirmationStatus }; },
        setConfirmationStatus: function (value) { confirmationStatus = value; },
        getExportStatus: function () { return { value: exportStatus }; },
        setExportStatus: function (value) { exportStatus = value; },
        getPaymentStatus: function () { return { value: paymentStatus }; },
        setPaymentStatus: function (value) { paymentStatus = value; },
        getShippingStatus: function () { return { value: spec.shippingStatus }; },
        getTotalGrossPrice: function () { return money(spec.total, spec.currency); },
        getAdjustedMerchandizeTotalGrossPrice: function () { return money(spec.merchandise, spec.currency); },
        getAdjustedShippingTotalGrossPrice: function () { return money(spec.shipping, spec.currency); },
        getCurrencyCode: function () { return spec.currency; },
        getCustomerEmail: function () { return spec.email; },
        getCustomerLocaleID: function () { return spec.locale; },
        getCustomer: function () { return customerRecord; },
        getBillingAddress: function () { return spec.billing === null ? null : address(spec.billing); },
        getDefaultShipment: function () {
            return {
                getShippingAddress: function () { return spec.shippingAddress === null ? null : address(spec.shippingAddress); },
                getShippingMethod: function () {
                    return spec.shippingMethodName ? { getDisplayName: function () { return spec.shippingMethodName; } } : null;
                },
                getTrackingNumber: function () { return spec.trackingNumber; }
            };
        },
        getAllProductLineItems: function () { return collection(spec.lines); },
        getPaymentInstruments: function () { return collection([instrument]); },
        addNote: function (subject, text) { notes.push({ subject: subject, text: text }); }
    };
}

module.exports = {
    money: money,
    collection: collection,
    address: address,
    line: line,
    order: order
};
