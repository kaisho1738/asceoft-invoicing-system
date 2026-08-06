export function invoiceReminder({ clientName, invoiceLabel, amountLabel, dueDate, companyName }) {
    const displayCompany = companyName || 'Asceoft Invoicing';

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
        body { margin: 0; padding: 0; background-color: #f4f4f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
        .wrapper { max-width: 600px; margin: 0 auto; padding: 24px 16px; }
        .card { background: #ffffff; border-radius: 12px; padding: 32px; box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
        .greeting { font-size: 20px; font-weight: 600; color: #1a1a1a; margin-bottom: 8px; }
        .body-text { font-size: 14px; color: #555; line-height: 1.6; margin-bottom: 20px; }
        .invoice-details { background: #f9f9f7; border-radius: 8px; padding: 20px; margin-bottom: 20px; }
        .detail-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 14px; }
        .detail-label { color: #888; }
        .detail-value { font-weight: 600; color: #1a1a1a; }
        .amount-row { display: flex; justify-content: space-between; padding: 12px 0 0; margin-top: 12px; border-top: 1px solid #e5e5e5; font-size: 16px; font-weight: 700; color: #1a1a1a; }
        .footer { margin-top: 24px; font-size: 12px; color: #aaa; text-align: center; line-height: 1.6; }
        .footer a { color: #888; text-decoration: none; }
    </style>
</head>
<body>
    <div class="wrapper">
        <div class="card">
            <div class="greeting">Dear ${clientName},</div>
            <div class="body-text">
                This is a friendly reminder regarding your outstanding invoice. Please review the details below and arrange payment at your earliest convenience.
            </div>

            <div class="invoice-details">
                <div class="detail-row">
                    <span class="detail-label">Invoice: </span>
                    <span class="detail-value">${invoiceLabel}</span>
                </div>
                <div class="detail-row">
                    <span class="detail-label">Due Date: </span>
                    <span class="detail-value">${dueDate}</span>
                </div>
                <div class="amount-row">
                    <span>Total Amount Due: </span>
                    <span>${amountLabel}</span>
                </div>
            </div>

            <div class="body-text">
                If you have already made the payment, please disregard this message. For any questions or concerns, feel free to reach out to our billing team.
            </div>

            <div class="footer">
                ${displayCompany} &bull; Automated invoice reminder<br/>
            </div>
        </div>
    </div>
</body>
</html>`.trim();
}

export function actualInvoice({ clientName, invoiceLabel, dueDate, companyName }) {
    const displayCompany = companyName || 'Asceoft Invoicing';

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
        body { margin: 0; padding: 0; background-color: #f4f4f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
        .wrapper { max-width: 600px; margin: 0 auto; padding: 24px 16px; }
        .card { background: #ffffff; border-radius: 12px; padding: 32px; box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
        .greeting { font-size: 20px; font-weight: 600; color: #1a1a1a; margin-bottom: 8px; }
        .body-text { font-size: 14px; color: #555; line-height: 1.6; margin-bottom: 20px; }
        .attachment-note { display: flex; align-items: center; gap: 10px; background: #f9f9f7; border-radius: 8px; padding: 16px 20px; margin-bottom: 20px; font-size: 14px; color: #1a1a1a; font-weight: 600; }
        .footer { margin-top: 24px; font-size: 12px; color: #aaa; text-align: center; line-height: 1.6; }
    </style>
</head>
<body>
    <div class="wrapper">
        <div class="card">
            <div class="greeting">Dear ${clientName},</div>
            <div class="body-text">
                Please find your invoice <strong>${invoiceLabel}</strong> attached as a PDF. Kindly review it and remit payment by <strong>${dueDate}</strong>.
            </div>
            
            <div class="body-text">
                If you have already made the payment, please disregard this message. For any questions, feel free to reach out to our billing team.
            </div>

            <div class="footer">
                ${displayCompany} &bull; Invoice delivery<br/>
            </div>
        </div>
    </div>
</body>
</html>`.trim();
}

export function paymentApproved({ clientName, invoiceLabel, amountLabel, companyName }) {
    const displayCompany = companyName || 'Asceoft Invoicing';

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
        body { margin: 0; padding: 0; background-color: #f4f4f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
        .wrapper { max-width: 600px; margin: 0 auto; padding: 24px 16px; }
        .card { background: #ffffff; border-radius: 12px; padding: 32px; box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
        .greeting { font-size: 20px; font-weight: 600; color: #1a1a1a; margin-bottom: 8px; }
        .body-text { font-size: 14px; color: #555; line-height: 1.6; margin-bottom: 20px; }
        .invoice-details { background: #f9f9f7; border-radius: 8px; padding: 20px; margin-bottom: 20px; }
        .detail-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 14px; }
        .detail-label { color: #888; }
        .detail-value { font-weight: 600; color: #1a1a1a; }
        .amount-row { display: flex; justify-content: space-between; padding: 12px 0 0; margin-top: 12px; border-top: 1px solid #e5e5e5; font-size: 16px; font-weight: 700; color: #1a1a1a; }
        .footer { margin-top: 24px; font-size: 12px; color: #aaa; text-align: center; line-height: 1.6; }
    </style>
</head>
<body>
    <div class="wrapper">
        <div class="card">
            <div class="greeting">Dear ${clientName},</div>
            <div class="body-text">
                Great news! Your payment for invoice <strong>${invoiceLabel}</strong> has been <strong>approved</strong>. Thank you for your payment.
            </div>

            <div class="invoice-details">
                <div class="detail-row">
                    <span class="detail-label">Invoice: </span>
                    <span class="detail-value">${invoiceLabel}</span>
                </div>
                <div class="amount-row">
                    <span>Amount: </span>
                    <span>${amountLabel}</span>
                </div>
            </div>

            <div class="body-text">
                If you have any questions, feel free to reach out to our billing team.
            </div>

            <div class="footer">
                ${displayCompany} &bull; Payment confirmation<br/>
            </div>
        </div>
    </div>
</body>
</html>`.trim();
}

export function paymentRejected({ clientName, invoiceLabel, amountLabel, message, companyName }) {
    const displayCompany = companyName || 'Asceoft Invoicing';

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
        body { margin: 0; padding: 0; background-color: #f4f4f4; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
        .wrapper { max-width: 600px; margin: 0 auto; padding: 24px 16px; }
        .card { background: #ffffff; border-radius: 12px; padding: 32px; box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
        .greeting { font-size: 20px; font-weight: 600; color: #1a1a1a; margin-bottom: 8px; }
        .body-text { font-size: 14px; color: #555; line-height: 1.6; margin-bottom: 20px; }
        .invoice-details { background: #f9f9f7; border-radius: 8px; padding: 20px; margin-bottom: 20px; }
        .detail-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 14px; }
        .detail-label { color: #888; }
        .detail-value { font-weight: 600; color: #1a1a1a; }
        .amount-row { display: flex; justify-content: space-between; padding: 12px 0 0; margin-top: 12px; border-top: 1px solid #e5e5e5; font-size: 16px; font-weight: 700; color: #1a1a1a; }
        .message-box { background: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 16px 20px; margin-bottom: 20px; font-size: 14px; color: #1a1a1a; line-height: 1.6; }
        .message-label { font-size: 11px; color: #b45309; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px; font-weight: 600; }
        .footer { margin-top: 24px; font-size: 12px; color: #aaa; text-align: center; line-height: 1.6; }
    </style>
</head>
<body>
    <div class="wrapper">
        <div class="card">
            <div class="greeting">Dear ${clientName},</div>
            <div class="body-text">
                We were unable to approve the payment for invoice <strong>${invoiceLabel}</strong>. Please review the reason below and contact us if you have any questions.
            </div>

            <div class="invoice-details">
                <div class="detail-row">
                    <span class="detail-label">Invoice: </span>
                    <span class="detail-value">${invoiceLabel}</span>
                </div>
                <div class="amount-row">
                    <span>Amount: </span>
                    <span>${amountLabel}</span>
                </div>
            </div>

            <div class="message-box">
                <div class="message-label">Reason for rejection</div>
                ${message}
            </div>

            <div class="body-text">
                If you believe this was a mistake, please reach out to our billing team.
            </div>

            <div class="footer">
                ${displayCompany} &bull; Payment notice<br/>
            </div>
        </div>
    </div>
</body>
</html>`.trim();
}

