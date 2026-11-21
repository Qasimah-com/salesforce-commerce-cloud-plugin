'use strict';

function processForm(req, paymentForm, viewFormData) {
    var viewData = viewFormData || {};
    viewData.paymentMethod = {
        value: paymentForm.paymentMethod.value,
        htmlName: paymentForm.paymentMethod.htmlName
    };
    return { error: false, viewData: viewData };
}

function savePaymentInformation() {
}

module.exports = {
    processForm: processForm,
    savePaymentInformation: savePaymentInformation
};
