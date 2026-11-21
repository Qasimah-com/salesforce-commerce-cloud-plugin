'use strict';

module.exports = {
    testEnvironment: 'node',
    roots: ['<rootDir>/test'],
    testMatch: ['**/test/unit/**/*.test.js'],
    moduleNameMapper: {
        '^dw/(.*)$': '<rootDir>/test/mocks/dw/$1',
        '^server$': '<rootDir>/test/mocks/sfra/server',
        '^\\*/cartridge/scripts/checkout/checkoutHelpers$': '<rootDir>/test/mocks/sfra/checkoutHelpers',
        '^\\*/cartridge/(.*)$': '<rootDir>/cartridges/int_qasimha/cartridge/$1'
    },
    collectCoverageFrom: ['cartridges/int_qasimha/cartridge/scripts/**/*.js'],
    coverageDirectory: 'coverage'
};
