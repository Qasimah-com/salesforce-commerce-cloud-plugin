'use strict';

var Money = require('./Money');

var CURRENCY = 'SAR';

function site() {
    return require('dw/system/Site').getCurrent();
}

function pref(name) {
    var value = site().getCustomPreferenceValue(name);
    if (value && typeof value === 'object' && 'value' in value) {
        return value.value;
    }
    return value === undefined ? null : value;
}

function isEnabled() {
    return pref('qasimhaEnabled') === true;
}

function environment() {
    return String(pref('qasimhaEnvironment') || 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox';
}

function publishableKey() {
    var key = pref('qasimhaPublishableKey');
    return typeof key === 'string' && /^pk_(test|live)_[A-Za-z0-9]+$/.test(key.trim()) ? key.trim() : null;
}

function webhookSecret() {
    var secret = pref('qasimhaWebhookSecret');
    return typeof secret === 'string' && secret.trim() !== '' ? secret.trim() : null;
}

function amountPref(name) {
    var value = pref(name);
    if (typeof value !== 'number' || !isFinite(value) || value <= 0) {
        return null;
    }
    return Money.roundToHalalas(value);
}

function minAmount() {
    return amountPref('qasimhaMinAmount');
}

function maxAmount() {
    return amountPref('qasimhaMaxAmount');
}

function widgetProduct() {
    return pref('qasimhaWidgetProduct') === true;
}

function widgetCart() {
    return pref('qasimhaWidgetCart') === true;
}

function language(localeId) {
    return /^ar/i.test(String(localeId || '')) ? 'ar' : 'en';
}

function isCurrencySupported(currencyCode) {
    return String(currencyCode || '').toUpperCase() === CURRENCY;
}

function isAmountInRange(halalas) {
    var min = minAmount();
    var max = maxAmount();
    if (typeof halalas !== 'number' || halalas <= 0) {
        return false;
    }
    if (min !== null && halalas < min) {
        return false;
    }
    if (max !== null && halalas > max) {
        return false;
    }
    return true;
}

function isAvailableFor(currencyCode, amount) {
    return isEnabled() && isCurrencySupported(currencyCode) && isAmountInRange(Money.roundToHalalas(amount));
}

module.exports = {
    CURRENCY: CURRENCY,
    isEnabled: isEnabled,
    environment: environment,
    publishableKey: publishableKey,
    webhookSecret: webhookSecret,
    minAmount: minAmount,
    maxAmount: maxAmount,
    widgetProduct: widgetProduct,
    widgetCart: widgetCart,
    language: language,
    isCurrencySupported: isCurrencySupported,
    isAmountInRange: isAmountInRange,
    isAvailableFor: isAvailableFor
};
