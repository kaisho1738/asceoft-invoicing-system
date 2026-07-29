import test from 'node:test';
import assert from 'node:assert/strict';

import { validateClientPayload } from '../services/clientService.js';

test('validateClientPayload rejects duplicate contact emails within the same client', () => {
  assert.throws(() => {
    validateClientPayload(
      {
        client_type: 'corporate',
        display_name: 'Acme Labs',
        contact_persons: [
          { email: 'ada@example.com' },
          { email: 'ADA@example.com' },
        ],
      },
      [],
    );
  }, /unique email address/);
});

test('validateClientPayload rejects duplicate corporate names within the same company', () => {
  assert.throws(() => {
    validateClientPayload(
      {
        client_type: 'corporate',
        display_name: 'Acme Labs',
        contact_persons: [{ email: 'ada@example.com' }],
      },
      [
        { client_id: 1, client_type: 'corporate', display_name: 'Acme Labs' },
      ],
      2,
    );
  }, /already exists/);
});

test('validateClientPayload allows a unique corporate client and unique emails', () => {
  assert.doesNotThrow(() => {
    validateClientPayload(
      {
        client_type: 'corporate',
        display_name: 'New Company',
        contact_persons: [
          { email: 'ada@example.com' },
          { email: 'grace@example.com' },
        ],
      },
      [
        { client_id: 1, client_type: 'corporate', display_name: 'Acme Labs' },
      ],
      2,
    );
  });
});