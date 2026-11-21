(function () {
    'use strict';

    var METHOD_ID = 'QASIMHA';
    var PAYMENT_METHOD_FIELD = 'dwfrm_billing_paymentMethod';

    function ready(fn) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', fn);
        } else {
            fn();
        }
    }

    function selectedMethod() {
        if (!window.jQuery) {
            return null;
        }
        var information = window.jQuery('.payment-information');
        return information.length ? information.data('payment-method-id') : null;
    }

    function withQasimhaMethod(serialized) {
        var kept = String(serialized || '').split('&').filter(function (pair) {
            return pair !== '' && pair.indexOf(PAYMENT_METHOD_FIELD + '=') !== 0;
        });
        kept.push(PAYMENT_METHOD_FIELD + '=' + METHOD_ID);
        return kept.join('&');
    }

    function parseAmount(text) {
        if (text === null || text === undefined) {
            return null;
        }
        var western = String(text).replace(/[٠-٩]/g, function (digit) {
            return String(digit.charCodeAt(0) - 0x0660);
        }).replace(/[۰-۹]/g, function (digit) {
            return String(digit.charCodeAt(0) - 0x06F0);
        });
        var cleaned = western.replace(/[^\d.,]/g, '');
        if (cleaned === '') {
            return null;
        }
        var lastComma = cleaned.lastIndexOf(',');
        var lastDot = cleaned.lastIndexOf('.');
        var decimalIndex = Math.max(lastComma, lastDot);
        var integerPart = cleaned;
        var fraction = '';
        if (decimalIndex !== -1 && cleaned.length - decimalIndex - 1 <= 2) {
            integerPart = cleaned.substring(0, decimalIndex);
            fraction = cleaned.substring(decimalIndex + 1);
        }
        integerPart = integerPart.replace(/[.,]/g, '');
        if (!/^\d{1,9}$/.test(integerPart)) {
            return null;
        }
        return fraction === '' ? integerPart : integerPart + '.' + fraction;
    }

    function refreshCartWidget(data) {
        var widget = document.querySelector('qasimha-widget[data-qasimha-cart]');
        if (!widget) {
            return;
        }
        var totals = null;
        if (data && data.totals) {
            totals = data.totals;
        } else if (data && data.basket && data.basket.totals) {
            totals = data.basket.totals;
        }
        var amount = totals ? parseAmount(totals.grandTotal) : null;
        if (amount) {
            widget.setAttribute('amount', amount);
        }
    }

    function redirect(data) {
        if (data && data.redirectUrl && typeof data.redirectUrl === 'string' && /^https:\/\//.test(data.redirectUrl)) {
            window.location.assign(data.redirectUrl);
            return true;
        }
        return false;
    }

    function autoSubmit() {
        var form = document.querySelector('form[data-qasimha-autosubmit]');
        if (form) {
            form.submit();
        }
    }

    function bind() {
        if (window.jQuery) {
            var $ = window.jQuery;
            $('body').on('checkout:serializeBilling', function (event, payload) {
                if (selectedMethod() === METHOD_ID && payload && typeof payload.callback === 'function') {
                    payload.callback(withQasimhaMethod(payload.data));
                }
            });
            $('body').on('cart:update', function (event, data) {
                refreshCartWidget(data);
            });
            $('body').on('click', '.payment-options .nav-item[data-method-id="QASIMHA"]', function () {
                $('.payment-information').data('payment-method-id', METHOD_ID);
            });
        }
        autoSubmit();
    }

    window.QasimhaCheckout = {
        redirect: redirect,
        parseAmount: parseAmount,
        withQasimhaMethod: withQasimhaMethod
    };

    ready(bind);
}());
