import supabase from '../supabase.js';

//Supabase queries for the payments table.

const PAYMENT_SELECT = `
  payment_id,
  invoice_id,
  payment_date,
  payment_method,
  amount_paid,
  reference_number,
  proof_of_payment_url,
  is_verified,
  verified_by,
  created_at,
  updated_at,
  users (
    user_id,
    first_name,
    last_name
  )
`;

export async function create(paymentData) {
  const { data, error } = await supabase
    .from('payments')
    .insert(paymentData)
    .select(PAYMENT_SELECT)
    .single();

  if (error) {
    if (error.code === '23505') {
      throw Object.assign(
        new Error('A payment with this reference number already exists'),
        { statusCode: 409 }
      );
    }
    throw error;
  }

  return data;
}

export async function findByInvoiceId(invoiceId) {
  const { data, error } = await supabase
    .from('payments')
    .select(PAYMENT_SELECT)
    .eq('invoice_id', invoiceId)
    .order('payment_id', { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function findById(paymentId) {
  const { data, error } = await supabase
    .from('payments')
    .select(PAYMENT_SELECT)
    .eq('payment_id', paymentId)
    .single();

  if (error) throw error;
  return data;
}

export async function remove(paymentId) {
  const { error } = await supabase
    .from('payments')
    .delete()
    .eq('payment_id', paymentId);

  if (error) throw error;
  return { payment_id: paymentId };
}
