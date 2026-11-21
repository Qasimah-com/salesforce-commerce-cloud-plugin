'use strict';

const sent = [];

module.exports = {
    sent: sent,
    reset: function () { sent.length = 0; },
    sendConfirmationEmail: function (order, locale) { sent.push({ orderNo: order.getOrderNo(), locale: locale }); }
};
