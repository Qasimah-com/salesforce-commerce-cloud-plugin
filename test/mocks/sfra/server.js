'use strict';

module.exports = {
    get: function () {},
    post: function () {},
    append: function () {},
    prepend: function () {},
    extend: function () {},
    exports: function () { return {}; },
    middleware: { https: function (req, res, next) { next(); } }
};
