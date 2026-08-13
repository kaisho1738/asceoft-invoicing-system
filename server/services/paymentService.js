import supabase from '../supabase.js';
import * as paymentRepo from '../repositories/paymentRepository.js';


//Logic for invoice payments (the payments table).


const PAYMENT_METHODS = new Set(['cash', 'gcash', 'bank_transfer', 'card']);

export function serializePayment(payment) {
  if (!payment) return payment;
  return {
    payment_id: payment.payment_id,
    invoice_id: payment.invoice_id,
    payment_date: payment.payment_date,
    payment_method: payment.payment_method,
    amount_paid: payment.amount_paid,
    reference_number: payment.reference_number,
    proof_of_payment_url: payment.proof_of_payment_url || null,
    is_verified: payment.is_verified,
    verified_by: payment.verified_by,
    verified_by_name: payment.users
      ? `${payment.users.first_name || ''} ${payment.users.last_name || ''}`.trim()
      : '',
    created_at: payment.created_at,
    updated_at: payment.updated_at,
  };
}

async function getDbUser(clerkUserId) {
  const { data, error } = await supabase
    .from('users')
    .select('user_id')
    .eq('clerk_user_id', clerkUserId)
    .single();

  if (error || !data) {
    throw Object.assign(new Error('User not found'), { statusCode: 404 });
  }
  return data;
}

export function validatePaymentPayload(payload = {}) {
  const paymentMethod = String(payload.payment_method || '').trim().toLowerCase();
  if (!PAYMENT_METHODS.has(paymentMethod)) {
    throw Object.assign(
      new Error('Payment method is required (cash, gcash, bank_transfer, or card)'),
      { statusCode: 400 }
    );
  }

  if (!payload.payment_date) {
    throw Object.assign(new Error('Payment date is required'), { statusCode: 400 });
  }

  const amountPaid = Number(payload.amount_paid);
  if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
    throw Object.assign(new Error('Amount paid must be greater than zero'), { statusCode: 400 });
  }

  const referenceNumber = String(payload.reference_number || '').trim();
  if (!referenceNumber) {
    throw Object.assign(new Error('Reference number is required'), { statusCode: 400 });
  }

  return {
    payment_method: paymentMethod,
    payment_date: payload.payment_date,
    amount_paid: amountPaid,
    reference_number: referenceNumber,
    proof_of_payment_url: payload.proof_of_payment_url || null,
  };
}
=
export async function createPayment({ invoiceId, companyId, clerkUserId, paymentData }) {
  const { user_id } = await getDbUser(clerkUserId);
  const validated = validatePaymentPayload(paymentData);

  const payment = await paymentRepo.create({
    invoice_id: invoiceId,
    payment_date: validated.payment_date,
    payment_method: validated.payment_method,
    amount_paid: validated.amount_paid,
    reference_number: validated.reference_number,
    proof_of_payment_url: validated.proof_of_payment_url,
    is_verified: true,
    verified_by: user_id,
  });

  return serializePayment(payment);
}

export async function deletePayment(paymentId) {
  return paymentRepo.remove(paymentId);
}
