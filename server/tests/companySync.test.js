const test = require('node:test');
const assert = require('node:assert/strict');

const { buildCompanySyncPayload } = require('../companySync');

test('buildCompanySyncPayload includes clerk organization data and tin', () => {
  const payload = buildCompanySyncPayload({
    id: 'org_123',
    name: 'Acme Labs',
    slug: 'acme-labs',
    createdBy: 'user_456',
    publicMetadata: { tin: '123456789' },
    createdAt: 1710000000000,
  });

  assert.equal(payload.clerk_org_id, 'org_123');
  assert.equal(payload.company_name, 'Acme Labs');
  assert.equal(payload.tin, '123456789');
  assert.equal(payload.created_by, 'user_456');
  assert.equal(payload.slug, 'acme-labs');
});

test('buildCompanySyncPayload falls back to empty tin when metadata is missing', () => {
  const payload = buildCompanySyncPayload({
    id: 'org_999',
    name: 'Sample Co',
    slug: 'sample-co',
    createdBy: 'user_999',
  });

  assert.equal(payload.tin, '');
  assert.equal(payload.company_name, 'Sample Co');
});
