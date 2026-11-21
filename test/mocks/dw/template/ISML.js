'use strict';

const rendered = [];

module.exports = {
    rendered: rendered,
    reset: function () { rendered.length = 0; },
    renderTemplate: function (template, data) { rendered.push({ template: template, data: data }); }
};
