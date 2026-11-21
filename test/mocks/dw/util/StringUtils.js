'use strict';

module.exports = {
    formatMoney: function (money) {
        return money.currencyCode + ' ' + money.value.toFixed(2);
    }
};
