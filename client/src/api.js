const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

async function handleResponse(response) {
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json.message || 'Request failed');
  }
  return json;
}

function getHeaders(token, orgId, isJson = false) {
  const headers = {};
  if (isJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (orgId) {
    headers['org-id'] = orgId;
  }
  return headers;
}

export async function fetchClients(token, orgId) {
  const response = await fetch(`${API_BASE}/clients`, {
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function addClientById(token, orgId, customerId) {
  const response = await fetch(`${API_BASE}/clients`, {
    method: 'POST',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify({ customer_id: customerId })
  });
  return handleResponse(response);
}

export async function createClient(token, orgId, clientData) {
  const response = await fetch(`${API_BASE}/clients`, {
    method: 'POST',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify(clientData)
  });
  return handleResponse(response);
}

export async function updateClient(token, orgId, customerId, clientData) {
  const response = await fetch(`${API_BASE}/clients/${customerId}`, {
    method: 'PUT',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify(clientData)
  });
  return handleResponse(response);
}

export async function updateClientDocumentStatus(token, orgId, customerId, documentStatus) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/document-status`, {
    method: 'PATCH',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify({ document_status: documentStatus })
  });
  return handleResponse(response);
}

export async function deleteClient(token, orgId, customerId) {
  const response = await fetch(`${API_BASE}/clients/${customerId}`, {
    method: 'DELETE',
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function unarchiveClient(token, orgId, customerId) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/unarchive`, {
    method: 'POST',
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function writeOffClientInvoices(token, orgId, customerId, reason) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/write-off-invoices`, {
    method: 'POST',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify({ reason })
  });
  return handleResponse(response);
}

export async function sendArchiveReminder(token, orgId, customerId, options = {}) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/send-archive-reminder`, {
    method: 'POST',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify(options)
  });
  return handleResponse(response);
}

export async function fetchInvoices(token, orgId, customerId) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/invoices`, {
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function fetchAllInvoices(token, orgId) {
  const response = await fetch(`${API_BASE}/invoices`, {
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function fetchInvoiceById(token, orgId, invoiceId) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}`, {
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function createInvoice(token, orgId, invoiceData) {
  const response = await fetch(`${API_BASE}/invoices`, {
    method: 'POST',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify(invoiceData)
  });
  return handleResponse(response);
}

export async function updateInvoice(token, orgId, invoiceId, invoiceData) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}`, {
    method: 'PUT',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify(invoiceData)
  });
  return handleResponse(response);
}

export async function deleteInvoice(token, orgId, invoiceId) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}`, {
    method: 'DELETE',
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function voidInvoice(token, orgId, invoiceId, voidData) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/void`, {
    method: 'POST',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify(voidData)
  });
  return handleResponse(response);
}

export async function updateInvoicePaymentStatus(token, orgId, invoiceId, paymentStatus, message, paymentData) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/payment-status`, {
    method: 'PATCH',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify({
      payment_status: paymentStatus,
      ...(message ? { message } : {}),
      ...(paymentData && Object.keys(paymentData).length > 0 ? { payment: paymentData } : {})
    })
  });
  return handleResponse(response);
}

export async function fetchClientDocuments(token, orgId, customerId) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/documents`, {
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function fetchInvoiceReminders(token, orgId, invoiceId) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/reminders`, {
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function getInvoiceUploadUrl(token, orgId, invoiceId) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/upload-url`, {
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function sendInvoiceEmail(token, orgId, invoiceId, emailData) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/send`, {
    method: 'POST',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify(emailData)
  });
  return handleResponse(response);
}

export async function uploadClientDocument(token, orgId, customerId, formData) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/documents`, {
    method: 'POST',
    headers: getHeaders(token, orgId),
    body: formData
  });
  return handleResponse(response);
}

export async function deleteClientDocument(token, orgId, customerId, documentId) {
  const response = await fetch(`${API_BASE}/clients/${customerId}/documents/${documentId}`, {
    method: 'DELETE',
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function createInvoiceReminder(token, orgId, invoiceId, reminderData) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/reminders`, {
    method: 'POST',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify(reminderData)
  });
  return handleResponse(response);
}

export async function fetchInvoiceNotifications(token, orgId, invoiceId) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/replies`, {
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function acknowledgeNotification(token, orgId, invoiceId, replyId) {
  const response = await fetch(`${API_BASE}/invoices/${invoiceId}/replies/${replyId}/ack`, {
    method: 'POST',
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function deleteReplyAttachment(token, orgId, invoiceId, replyId, attachmentId) {
  const response = await fetch(
    `${API_BASE}/invoices/${invoiceId}/replies/${replyId}/attachments/${attachmentId}`,
    {
      method: 'DELETE',
      headers: getHeaders(token, orgId)
    }
  );
  return handleResponse(response);
}

export async function fetchCompanyBranding(token, orgId) {
  const response = await fetch(`${API_BASE}/company`, {
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function uploadCompanyLogo(token, orgId, formData) {
  const response = await fetch(`${API_BASE}/company/logo`, {
    method: 'POST',
    headers: getHeaders(token, orgId),
    body: formData
  });
  return handleResponse(response);
}

export async function removeCompanyLogo(token, orgId) {
  const response = await fetch(`${API_BASE}/company/logo`, {
    method: 'DELETE',
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function updateDefaultTemplate(token, orgId, template) {
  const response = await fetch(`${API_BASE}/company/default-template`, {
    method: 'PUT',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify({ template })
  });
  return handleResponse(response);
}

export async function fetchCompanyProfile(token, orgId) {
  const response = await fetch(`${API_BASE}/company/profile`, {
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function updateCompanyProfile(token, orgId, profileData) {
  const response = await fetch(`${API_BASE}/company/profile`, {
    method: 'PUT',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify(profileData)
  });
  return handleResponse(response);
}

export async function inviteMember(token, orgId, emailAddress) {
  const response = await fetch(`${API_BASE}/company/invite`, {
    method: 'POST',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify({ emailAddress })
  });
  return handleResponse(response);
}

export async function fetchFinancialSettings(token, orgId) {
  const response = await fetch(`${API_BASE}/company/financial`, {
    headers: getHeaders(token, orgId)
  });
  return handleResponse(response);
}

export async function updateFinancialSettings(token, orgId, settingsData) {
  const response = await fetch(`${API_BASE}/company/financial`, {
    method: 'PUT',
    headers: getHeaders(token, orgId, true),
    body: JSON.stringify(settingsData)
  });
  return handleResponse(response);
}

