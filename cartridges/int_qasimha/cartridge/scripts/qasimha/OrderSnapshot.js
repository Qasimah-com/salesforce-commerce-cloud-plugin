'use strict';

function value(money) {
    if (!money || money.available === false) {
        return null;
    }
    return money.value;
}

function addressOf(address) {
    if (!address) {
        return null;
    }
    var country = address.countryCode;
    if (country && typeof country === 'object' && 'value' in country) {
        country = country.value;
    }
    return {
        firstName: address.firstName,
        lastName: address.lastName,
        line1: address.address1,
        line2: address.address2,
        city: address.city,
        region: address.stateCode,
        postalCode: address.postalCode,
        countryCode: country ? String(country).toUpperCase() : null,
        phone: address.phone
    };
}

function imageOf(product) {
    if (!product || typeof product.getImage !== 'function') {
        return null;
    }
    try {
        var image = product.getImage('small', 0);
        return image ? image.getHttpsURL().toString() : null;
    } catch (e) {
        return null;
    }
}

function lineOf(pli) {
    var gross = value(pli.grossPrice);
    if (gross === null) {
        var error = new Error('items: line ' + pli.productID + ' has no price');
        error.name = 'QasimhaValidationError';
        error.field = 'items';
        throw error;
    }
    return {
        id: pli.productID || pli.UUID,
        name: pli.productName,
        sku: pli.productID,
        quantity: pli.quantityValue,
        grossPrice: gross,
        tax: value(pli.tax) || 0,
        digital: false,
        imageUrl: imageOf(pli.product)
    };
}

function orderCountOf(order) {
    try {
        var customerRecord = order.getCustomer();
        if (customerRecord && customerRecord.registered && typeof customerRecord.getOrderHistory === 'function') {
            var history = customerRecord.getOrderHistory();
            return history ? history.orderCount : null;
        }
    } catch (e) {
        return null;
    }
    return null;
}

function fromOrder(order, options) {
    var opts = options || {};
    var billing = order.getBillingAddress();
    var shipment = order.getDefaultShipment();
    var shipping = shipment ? shipment.getShippingAddress() : null;
    var lines = order.getAllProductLineItems().toArray()
        .map(lineOf)
        .filter(function (line) { return line.grossPrice > 0 && line.quantity >= 1; });
    var billingAddress = addressOf(billing);
    var nameSource = billing || shipping;
    return {
        reference: order.getOrderNo(),
        currencyCode: order.getCurrencyCode(),
        totalGross: value(order.getTotalGrossPrice()),
        merchandizeAdjustedGross: value(order.getAdjustedMerchandizeTotalGrossPrice()),
        shippingAdjustedGross: value(order.getAdjustedShippingTotalGrossPrice()) || 0,
        lines: lines,
        consumer: {
            firstName: nameSource ? nameSource.firstName : null,
            lastName: nameSource ? nameSource.lastName : null,
            phone: (billing && billing.phone) || (shipping && shipping.phone) || null,
            email: order.getCustomerEmail()
        },
        shippingAddress: addressOf(shipping),
        billingAddress: billingAddress,
        description: (opts.siteName ? opts.siteName + ' - ' : '') + 'order ' + order.getOrderNo(),
        locale: opts.locale || order.getCustomerLocaleID(),
        orderCount: orderCountOf(order)
    };
}

module.exports = {
    fromOrder: fromOrder,
    addressOf: addressOf,
    lineOf: lineOf
};
