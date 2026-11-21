'use strict';

const Site = require('dw/system/Site');
const Config = require('*/cartridge/scripts/qasimha/Config');

describe('Config', () => {
    beforeEach(() => Site.reset());

    test('reads the site preferences with safe defaults', () => {
        expect(Config.isEnabled()).toBe(false);
        expect(Config.environment()).toBe('sandbox');
        expect(Config.publishableKey()).toBeNull();
        expect(Config.webhookSecret()).toBeNull();
        expect(Config.minAmount()).toBeNull();
        expect(Config.widgetProduct()).toBe(false);
        Site.setPreferences({
            qasimhaEnabled: true, qasimhaEnvironment: { value: 'production', displayValue: 'Production' }, qasimhaPublishableKey: ' pk_live_ABC123 ',
            qasimhaWebhookSecret: 'whsec_x', qasimhaMinAmount: 100, qasimhaMaxAmount: 4000, qasimhaWidgetProduct: true, qasimhaWidgetCart: false
        });
        expect(Config.isEnabled()).toBe(true);
        expect(Config.environment()).toBe('production');
        expect(Config.publishableKey()).toBe('pk_live_ABC123');
        expect(Config.webhookSecret()).toBe('whsec_x');
        expect(Config.minAmount()).toBe(10000);
        expect(Config.maxAmount()).toBe(400000);
        expect(Config.widgetProduct()).toBe(true);
        expect(Config.widgetCart()).toBe(false);
    });

    test('rejects malformed publishable keys and non-positive limits', () => {
        Site.setPreferences({ qasimhaPublishableKey: 'sk_live_notpublishable', qasimhaMinAmount: -1, qasimhaMaxAmount: 'x' });
        expect(Config.publishableKey()).toBeNull();
        expect(Config.minAmount()).toBeNull();
        expect(Config.maxAmount()).toBeNull();
    });

    test('availability needs the switch, SAR and an amount inside the range', () => {
        Site.setPreferences({ qasimhaEnabled: true, qasimhaMinAmount: 100, qasimhaMaxAmount: 4000 });
        expect(Config.isAvailableFor('SAR', 100)).toBe(true);
        expect(Config.isAvailableFor('SAR', 4000)).toBe(true);
        expect(Config.isAvailableFor('SAR', 99.99)).toBe(false);
        expect(Config.isAvailableFor('SAR', 4000.01)).toBe(false);
        expect(Config.isAvailableFor('USD', 500)).toBe(false);
        expect(Config.isAmountInRange(0)).toBe(false);
        Site.setPreferences({ qasimhaEnabled: false });
        expect(Config.isAvailableFor('SAR', 500)).toBe(false);
        Site.setPreferences({ qasimhaEnabled: true });
        expect(Config.isAvailableFor('sar', 5)).toBe(true);
        expect(Config.language('ar_SA')).toBe('ar');
        expect(Config.language('en_SA')).toBe('en');
    });
});
