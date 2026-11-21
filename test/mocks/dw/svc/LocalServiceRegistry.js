'use strict';

let credential = { url: 'https://api-uat.qasimha.com', password: 'sk_test_abcdefghijklmnop1234' };
let http = null;
let unavailable = null;
const calls = [];

function makeService(id, definition) {
    const svc = {
        id: id,
        method: 'GET',
        url: null,
        headers: {},
        authentication: 'BASIC',
        encoding: null,
        client: null,
        getConfiguration: function () {
            return {
                getCredential: function () {
                    return {
                        getURL: function () { return credential.url; },
                        getPassword: function () { return credential.password; },
                        getUser: function () { return 'qasimha'; }
                    };
                }
            };
        },
        setRequestMethod: function (method) { svc.method = method; },
        setURL: function (url) { svc.url = url; },
        addHeader: function (name, value) { svc.headers[name] = value; },
        setAuthentication: function (mode) { svc.authentication = mode; },
        setEncoding: function (encoding) { svc.encoding = encoding; },
        call: function (params) {
            const body = definition.createRequest(svc, params);
            const request = {
                method: svc.method, url: svc.url, headers: Object.assign({}, svc.headers), body: body, authentication: svc.authentication
            };
            calls.push(request);
            if (unavailable) {
                return { ok: false, status: 'SERVICE_UNAVAILABLE', unavailableReason: unavailable, error: 0, errorMessage: unavailable };
            }
            let response;
            try {
                response = http(request);
            } catch (e) {
                return { ok: false, status: 'ERROR', error: 0, errorMessage: e.message };
            }
            const client = {
                statusCode: response.statusCode,
                text: response.text,
                getResponseHeader: function (name) {
                    const headers = response.headers || {};
                    const match = Object.keys(headers).find(function (key) { return key.toLowerCase() === name.toLowerCase(); });
                    return match ? headers[match] : null;
                }
            };
            svc.client = client;
            if (response.statusCode >= 200 && response.statusCode < 300) {
                return { ok: true, status: 'OK', object: definition.parseResponse(svc, client) };
            }
            return { ok: false, status: 'ERROR', error: response.statusCode, errorMessage: response.text };
        }
    };
    return svc;
}

module.exports = {
    calls: calls,
    reset: function () {
        credential = { url: 'https://api-uat.qasimha.com', password: 'sk_test_abcdefghijklmnop1234' };
        http = null;
        unavailable = null;
        calls.length = 0;
    },
    setCredential: function (values) { credential = Object.assign({}, credential, values); },
    setHttp: function (fn) { http = fn; },
    setUnavailable: function (reason) { unavailable = reason; },
    createService: function (id, definition) { return makeService(id, definition); }
};
