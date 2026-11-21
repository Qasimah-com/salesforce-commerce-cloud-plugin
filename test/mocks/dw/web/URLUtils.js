'use strict';

function build(scheme, args) {
    const action = args[0];
    const pairs = [];
    for (let i = 1; i + 1 < args.length; i += 2) {
        pairs.push(encodeURIComponent(args[i]) + '=' + encodeURIComponent(args[i + 1]));
    }
    const text = scheme + '://shop.example/on/demandware.store/Sites-RefArch-Site/ar_SA/' + action + (pairs.length ? '?' + pairs.join('&') : '');
    return { toString: function () { return text; } };
}

module.exports = {
    url: function () { return build('https', Array.prototype.slice.call(arguments)); },
    https: function () { return build('https', Array.prototype.slice.call(arguments)); },
    http: function () { return build('http', Array.prototype.slice.call(arguments)); },
    staticURL: function (path) { return { toString: function () { return '/on/demandware.static/-/Sites-RefArch-Site/default/v1' + path; } }; }
};
