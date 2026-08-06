const API_BASE = '/api';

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

export async function createClient(token, clientData) {
  const response = await fetch(`${API_BASE}/clients`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(clientData)
  });
  return handleResponse(response);
}

export async function updateClient(token, customerId, clientData) {
  const response = await fetch(`${API_BASE}/clients/${customerId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(clientData)
  });
  return handleResponse(response);
}

export async function updateClientDocumentStatus(token, customerId, documentStatus) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/document-status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ document_status: documentStatus })
  });
  return handleResponse(response);
}

export async function deleteClient(token, customerId) {
  const response = await fetch(`${API_BASE}/clients/${customerId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
  return handleResponse(response);
}

export async function unarchiveClient(token, customerId) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/unarchive`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
  return handleResponse(response);
}

export async function writeOffClientInvoices(token, customerId, reason) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/write-off-invoices`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ reason })
  });
  return handleResponse(response);
}

export async function fetchInvoices(token, customerId) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/invoices`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}

export async function fetchAllInvoices(token) {
  const response = await fetch(`${API_BASE}/invoices`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}

export async function fetchInvoiceById(token, invoiceId) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}

export async function createInvoice(token, invoiceData) {
  const response = await fetch(`${API_BASE}/invoices`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(invoiceData)
  });
  return handleResponse(response);
}

export async function updateInvoice(token, invoiceId, invoiceData) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(invoiceData)
  });
  return handleResponse(response);
}

export async function deleteInvoice(token, invoiceId) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
  return handleResponse(response);
}

export async function voidInvoice(token, invoiceId, voidData) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/void`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(voidData)
  });
  return handleResponse(response);
}

export async function updateInvoicePaymentStatus(token, invoiceId, paymentStatus, message) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/payment-status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      payment_status: paymentStatus,
      ...(message ? { message } : {})
    })
  });
  return handleResponse(response);
}

export async function fetchClientDocuments(token, customerId) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/documents`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}

export async function fetchInvoiceReminders(token, invoiceId) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/reminders`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}

export async function sendInvoiceEmail(token, invoiceId, emailData) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/send`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(emailData)
  });
  return handleResponse(response);
}

export async function uploadClientDocument(token, customerId, formData) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/documents`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData
  });
  return handleResponse(response);
}

export async function deleteClientDocument(token, customerId, documentId) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/documents/${documentId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}

export async function createInvoiceReminder(token, invoiceId, reminderData) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/reminders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(reminderData)
  });
  return handleResponse(response);
}

export async function fetchInvoiceNotifications(token, invoiceId) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/replies`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}

export async function acknowledgeNotification(token, invoiceId, replyId) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/replies/${replyId}/ack`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}

export async function fetchCompanyBranding(token) {
  const response = await fetch(`${API_BASE}/company`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}

export async function uploadCompanyLogo(token, formData) {
  const response = await fetch(`${API_BASE}/company/logo`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData
  });
  return handleResponse(response);
}

export async function removeCompanyLogo(token) {
  const response = await fetch(`${API_BASE}/company/logo`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` }
  });
  return handleResponse(response);
}

export async function updateDefaultTemplate(token, template) {
  const response = await fetch(`${API_BASE}/company/default-template`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ template })
  });
  return handleResponse(response);
}
