'use strict';

function Status(status, code, message) {
    this.status = status;
    this.code = code || null;
    this.message = message || null;
}

Status.OK = 0;
Status.ERROR = 1;

Object.defineProperty(Status.prototype, 'error', {
    get: function () { return this.status === Status.ERROR; }
});

module.exports = Status;
