const API_BASE = 'http://localhost:4000/api';

async function handleResponse(response) {
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json.message || 'Request failed');
  }
  return json;
}

export async function fetchClients(token) {
  const response = await fetch(`${API_BASE}/clients`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}

export async function addClientById(token, customerId) {
  const response = await fetch(`${API_BASE}/clients`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ customer_id: customerId })
  });
  return handleResponse(response);
}

export async function fetchInvoices(token, customerId) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/invoices`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}
