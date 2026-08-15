import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeInvoicePayload } from '../services/invoiceService.js';
import { serializeReminder } from '../services/reminderService.js';

test('normalizeInvoicePayload maps frontend invoice data into database fields', () => {
  const payload = normalizeInvoicePayload(
    {
      customer_id: 42,
      invoice_date: '2026-07-01',
      due_date: '2026-07-31',
      total_amount: 125.5,
      invoice_status: 'not sent',
      items: [
        { description: 'Design', quantity: 2, unit_price: 50, subtotal: 100 },
        { description: 'Hosting', quantity: 1, unit_price: 25.5, subtotal: 25.5 },
      ],
    },
    { companyId: 7, userId: 19, internalUserId: 19 },
  );

  assert.equal(payload.client_id, 42);
  assert.equal(payload.company_id, 7);
  assert.equal(payload.created_by, 19);
  assert.equal(payload.updated_by, 19);
  assert.equal(payload.invoice_status, 'not sent');
  assert.deepEqual(payload.items, [
    {
      item_type: 'product',
      description: 'Design',
      quantity: 2,
      unit_price: 50,
      frequency: '',
      rate: 0,
      total_number: null,
      additional_charges: [],
      subtotal: 100,
    },
    {
      item_type: 'product',
      description: 'Hosting',
      quantity: 1,
      unit_price: 25.5,
      frequency: '',
      rate: 0,
      total_number: null,
      additional_charges: [],
      subtotal: 25.5,
    },
  ]);
});

test('normalizeInvoicePayload preserves voided invoices and handles overdue selection', () => {
  const payload = normalizeInvoicePayload(
    {
      customer_id: 42,
      invoice_date: '2026-07-01',
      due_date: '2026-07-31',
      total_amount: 125.5,
      invoice_status: 'overdue',
      void_reason: 'Duplicate invoice',
      items: [{ description: 'Design', quantity: 2, unit_price: 50, subtotal: 100 }],
    },
    { companyId: 7, userId: 19, internalUserId: 19 },
  );

  assert.equal(payload.invoice_status, 'overdue');
  assert.equal(payload.void_reason, 'Duplicate invoice');
});

test('serializeReminder preserves failed delivery details for invoice history', () => {
  const reminder = serializeReminder({
    reminder_id: 101,
    invoice_id: 105,
    sent_at: null,
    reminder_type: 'invoice',
    status: 'failed',
    recipient_email: 'bad.email',
    error_message: 'Invalid email address',
    created_at: '2026-08-14T00:00:00Z',
  });

  assert.equal(reminder.status, 'failed');
  assert.equal(reminder.error_message, 'Invalid email address');
});
