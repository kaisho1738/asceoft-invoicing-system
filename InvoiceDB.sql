-- CSSWENG INVOICING DATABASE
-- ENUMS
CREATE TYPE InvoiceStatus AS ENUM ('not sent', 'unpaid', 'paid', 'overdue', 'voided', 'written off');
CREATE TYPE ItemType AS ENUM ('product', 'service');
CREATE TYPE ReminderStatus AS ENUM ('sent', 'failed', 'pending');
CREATE TYPE PaymentMethod AS ENUM ('cash', 'gcash', 'bank_transfer', 'card');
CREATE TYPE Role AS ENUM ('super admin','admin', 'member', 'client');
CREATE TYPE ClientType AS ENUM ('individual', 'corporate');
CREATE TYPE DocumentStatus AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE PaymentStatus AS ENUM ('awaiting', 'pending', 'approved', 'rejected');
-- ========
-- TABLES
-- ========
-- Company
CREATE TABLE company (
  company_id SERIAL PRIMARY KEY,
  legal_name VARCHAR NOT NULL,
  tin VARCHAR NOT NULL,
  clerk_org_id TEXT UNIQUE,
  company_logo VARCHAR,
  default_template VARCHAR DEFAULT NULL,
  vat_percentage NUMERIC(5, 2) DEFAULT 0.00,
  is_profile_complete BOOLEAN DEFAULT false,
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now()
);
-- Users (clerk_user_id for auth)
CREATE TABLE users (
  user_id SERIAL PRIMARY KEY,
  company_id INT REFERENCES company(company_id) ON DELETE SET NULL,
  clerk_user_id TEXT UNIQUE,
  email VARCHAR UNIQUE NOT NULL,
  password VARCHAR NOT NULL,
  first_name VARCHAR,
  last_name VARCHAR,
  user_role Role,
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now()
);
-- User Companies Junction Table (for multi-organization support)
CREATE TABLE user_companies (
  user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  company_id INT NOT NULL REFERENCES company(company_id) ON DELETE CASCADE,
  role VARCHAR DEFAULT 'member',
  created_at TIMESTAMP DEFAULT now(),
  PRIMARY KEY (user_id, company_id)
);
-- Client
CREATE TABLE client (
  client_id SERIAL PRIMARY KEY,
  company_id INT NOT NULL REFERENCES company(company_id) ON DELETE CASCADE,
  client_type ClientType,
  display_name VARCHAR,
  client_role Role DEFAULT 'client',
  document_status DocumentStatus DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now(),
  deleted_at TIMESTAMP DEFAULT NULL
);
-- ContactPersons
CREATE TABLE contactpersons (
  contact_person_id SERIAL PRIMARY KEY,
  client_id INT NOT NULL REFERENCES client(client_id) ON DELETE CASCADE,
  first_name VARCHAR,
  last_name VARCHAR,
  email VARCHAR,
  phone_number VARCHAR,
  is_primary BOOLEAN DEFAULT false
);
-- BillingInformation
CREATE TABLE billinginformation (
  billing_info_id SERIAL PRIMARY KEY,
  client_id INT NOT NULL REFERENCES client(client_id) ON DELETE CASCADE,
  tin VARCHAR,
  billing_address VARCHAR,
  email VARCHAR
);
-- Products
CREATE TABLE products (
  product_id SERIAL PRIMARY KEY,
  product_name VARCHAR,
  product_code VARCHAR NOT NULL,
  company_id INT NOT NULL REFERENCES company(company_id) ON DELETE CASCADE,
  item_type ItemType NOT NULL,
  unit_price DECIMAL,
  stock_quantity INT,
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now()
);
-- Invoices
CREATE TABLE invoices (
  invoice_id SERIAL PRIMARY KEY,
  client_id INT NOT NULL REFERENCES client(client_id),
  company_id INT NOT NULL REFERENCES company(company_id),
  invoice_date DATE,
  due_date DATE,
  total_amount DECIMAL,
  vat_amount NUMERIC(10, 2) DEFAULT 0.00,
  vat_percentage NUMERIC(5, 2) DEFAULT 0.00,
  invoice_status InvoiceStatus DEFAULT 'not sent',
  payment_status PaymentStatus DEFAULT 'awaiting',
  void_reason TEXT,
  voided_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now(),
  created_by INT NOT NULL REFERENCES users(user_id),
  updated_by INT NOT NULL REFERENCES users(user_id)
);
-- InvoiceItems
CREATE TABLE invoiceitems (
  invoice_item_id SERIAL PRIMARY KEY,
  invoice_id INT NOT NULL REFERENCES invoices(invoice_id) ON DELETE CASCADE,
  product_id INT REFERENCES products(product_id),
  description VARCHAR,
  item_type ItemType DEFAULT 'product',
  quantity INT,
  unit_price DECIMAL,
  subtotal DECIMAL
);
-- Migration: add description and item_type to existing invoiceitems table
-- ALTER TABLE invoiceitems ADD COLUMN description VARCHAR;
-- ALTER TABLE invoiceitems ADD COLUMN item_type ItemType DEFAULT 'product';
-- ALTER TABLE invoiceitems ALTER COLUMN product_id DROP NOT NULL;
-- Payments
CREATE TABLE payments (
  payment_id SERIAL PRIMARY KEY,
  invoice_id INT NOT NULL REFERENCES invoices(invoice_id),
  payment_date DATE,
  payment_method PaymentMethod,
  amount_paid DECIMAL,
  reference_number VARCHAR UNIQUE,
  proof_of_payment_url VARCHAR,
  is_verified BOOLEAN DEFAULT false,
  verified_by INT REFERENCES users(user_id),
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now()
);
-- Reminders
CREATE TABLE reminders (
  reminder_id SERIAL PRIMARY KEY,
  invoice_id INT NOT NULL REFERENCES invoices(invoice_id) ON DELETE CASCADE,
  sent_at TIMESTAMP,
  reminder_type VARCHAR,
  status ReminderStatus,
  recipient_email VARCHAR,
  error_message VARCHAR,
  message_id VARCHAR,
  created_at TIMESTAMP DEFAULT now()
);
-- Replies (client replies to reminder emails)
CREATE TABLE replies (
  reply_id          BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  reminder_id       BIGINT NOT NULL REFERENCES reminders(reminder_id) ON DELETE CASCADE,
  company_id        BIGINT NOT NULL REFERENCES company(company_id) ON DELETE CASCADE,
  email_message_id  TEXT UNIQUE,
  from_email        TEXT,
  from_name         TEXT,
  subject           TEXT,
  snippet           TEXT,
  is_read           BOOLEAN NOT NULL DEFAULT false,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_replies_company  ON replies(company_id);
CREATE INDEX IF NOT EXISTS idx_replies_reminder ON replies(reminder_id);
CREATE INDEX IF NOT EXISTS idx_replies_unread   ON replies(company_id) WHERE is_read = false;
CREATE INDEX IF NOT EXISTS idx_reminders_message_id ON reminders(message_id);
-- ReplyAttachments (images sent by clients in reply emails)
CREATE TABLE reply_attachments (
  attachment_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  reply_id      BIGINT NOT NULL REFERENCES replies(reply_id) ON DELETE CASCADE,
  file_name     TEXT,
  mime_type     TEXT,
  file_url      TEXT NOT NULL,
  size          BIGINT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reply_attachments_reply ON reply_attachments(reply_id);
-- ClientDocument
CREATE TABLE clientdocument (
  document_id SERIAL PRIMARY KEY,
  client_id INT NOT NULL REFERENCES client(client_id) ON DELETE CASCADE,
  document_type VARCHAR,
  file_url VARCHAR NOT NULL,
  created_at TIMESTAMP DEFAULT now(),
  created_by INT NOT NULL REFERENCES users(user_id)
);
-- =============================
-- Clerk Integration Functions
-- =============================
-- Get Clerk user ID from JWT
CREATE OR REPLACE FUNCTION requesting_user_id() RETURNS TEXT AS $$
SELECT NULLIF(
    current_setting('request.jwt.claims', true)::json->>'sub',
    ''
  )::text;
$$ LANGUAGE sql STABLE;
-- Get current user's company_id
CREATE OR REPLACE FUNCTION get_user_company_id() RETURNS INT LANGUAGE sql STABLE AS $$
SELECT company_id
FROM users
WHERE clerk_user_id = requesting_user_id();
$$;
-- Get current user's role
CREATE OR REPLACE FUNCTION get_user_role() RETURNS Role LANGUAGE sql STABLE AS $$
SELECT user_role
FROM users
WHERE clerk_user_id = requesting_user_id();
$$;
-- =====
-- RLS
-- =====
ALTER TABLE company ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE client ENABLE ROW LEVEL SECURITY;
ALTER TABLE contactpersons ENABLE ROW LEVEL SECURITY;
ALTER TABLE billinginformation ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoiceitems ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE reply_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE clientdocument ENABLE ROW LEVEL SECURITY;
-- ==============
-- RLS Policies
-- ==============
-- Company
DROP POLICY IF EXISTS "Company users can view own company" ON company;
CREATE POLICY "Company users can view own company" ON company FOR
SELECT USING (company_id = get_user_company_id());
DROP POLICY IF EXISTS "Company users can update own company" ON company;
CREATE POLICY "Company users can update own company" ON company FOR
UPDATE USING (company_id = get_user_company_id());
-- Users
DROP POLICY IF EXISTS "Users can view same company users" ON users;
CREATE POLICY "Users can view same company users" ON users FOR
SELECT USING (company_id = get_user_company_id());
DROP POLICY IF EXISTS "Users can update own record" ON users;
CREATE POLICY "Users can update own record" ON users FOR
UPDATE USING (clerk_user_id = requesting_user_id());
-- Client
DROP POLICY IF EXISTS "Company users can manage clients" ON client;
CREATE POLICY "Company users can manage clients" ON client USING (company_id = get_user_company_id());
-- BillingInformation
DROP POLICY IF EXISTS "Company users can manage billing info" ON billinginformation;
CREATE POLICY "Company users can manage billing info" ON billinginformation USING (
  client_id IN (
    SELECT client_id
    FROM client
    WHERE company_id = get_user_company_id()
  )
);
-- ContactPersons
DROP POLICY IF EXISTS "Company users can manage contact persons" ON contactpersons;
CREATE POLICY "Company users can manage contact persons" ON contactpersons USING (
  client_id IN (
    SELECT client_id
    FROM client
    WHERE company_id = get_user_company_id()
  )
);
-- ClientDocument
DROP POLICY IF EXISTS "Company users can manage client docs" ON clientdocument;
CREATE POLICY "Company users can manage client docs" ON clientdocument USING (
  client_id IN (
    SELECT client_id
    FROM client
    WHERE company_id = get_user_company_id()
  )
);
-- Products
DROP POLICY IF EXISTS "Company users can manage products" ON products;
CREATE POLICY "Company users can manage products" ON products USING (company_id = get_user_company_id());
-- Invoices
DROP POLICY IF EXISTS "Company users can manage invoices" ON invoices;
CREATE POLICY "Company users can manage invoices" ON invoices USING (
  client_id IN (
    SELECT client_id
    FROM client
    WHERE company_id = get_user_company_id()
  )
);
-- InvoiceItems
DROP POLICY IF EXISTS "Company users can manage invoice items" ON invoiceitems;
CREATE POLICY "Company users can manage invoice items" ON invoiceitems USING (
  invoice_id IN (
    SELECT invoice_id
    FROM invoices
    WHERE client_id IN (
        SELECT client_id
        FROM client
        WHERE company_id = get_user_company_id()
      )
  )
);
-- Payments
DROP POLICY IF EXISTS "Company users can manage payments" ON payments;
CREATE POLICY "Company users can manage payments" ON payments USING (
  invoice_id IN (
    SELECT invoice_id
    FROM invoices
    WHERE client_id IN (
        SELECT client_id
        FROM client
        WHERE company_id = get_user_company_id()
      )
  )
);
-- Reminders
DROP POLICY IF EXISTS "Company users can manage reminders" ON reminders;
CREATE POLICY "Company users can manage reminders" ON reminders USING (
  invoice_id IN (
    SELECT invoice_id
    FROM invoices
    WHERE client_id IN (
        SELECT client_id
        FROM client
        WHERE company_id = get_user_company_id()
      )
  )
);
-- Replies
DROP POLICY IF EXISTS "Company users can manage replies" ON replies;
CREATE POLICY "Company users can manage replies" ON replies USING (company_id = get_user_company_id());
-- ReplyAttachments
DROP POLICY IF EXISTS "Company users can manage reply attachments" ON reply_attachments;
CREATE POLICY "Company users can manage reply attachments" ON reply_attachments USING (
  reply_id IN (
    SELECT reply_id
    FROM replies
    WHERE company_id = get_user_company_id()
  )
);
-- ==========
-- Indexing
-- ==========
CREATE INDEX IF NOT EXISTS idx_users_clerk_id ON users(clerk_user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_client ON invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_company ON invoices(company_id);
CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id);