'use strict';

module.exports = {
    wrap: function (fn) { return fn(); },
    begin: function () {},
    commit: function () {},
    rollback: function () {}
};
