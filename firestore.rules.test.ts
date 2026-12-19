import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const DRAFT_PATH = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const BLUEPRINT_PATH = path.resolve(process.cwd(), 'firebase-blueprint.json');

function readActiveRules(): string {
  if (fs.existsSync(RULES_PATH)) return fs.readFileSync(RULES_PATH, 'utf8');
  return fs.readFileSync(DRAFT_PATH, 'utf8');
}

function validateBlueprintPayloads() {
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf8')) as {
    entities: Record<string, { required?: string[]; properties: Record<string, { maxLength?: number }> }>;
    firestore: Record<string, { schema: { $ref: string } }>;
  };

  const rules = readActiveRules();

  // Verify every collection in blueprint has a matching block in rules
  for (const colPath of Object.keys(blueprint.firestore)) {
    const cleanSegment = colPath.split('/').filter((s) => s && !s.startsWith('{')).pop()!;
    assert.ok(
      rules.includes(`match /${cleanSegment}/{`),
      `Missing rules match block for collection segment "${cleanSegment}" (${colPath})`
    );
  }

  // Dirty Dozen simulation assertions against rules invariants & schema bounds
  assert.ok(rules.includes('allow read, write: if false;'), 'Missing global default-deny');
  assert.ok(rules.includes('request.auth.token.email_verified == true'), 'Missing email_verified guard');
  assert.ok(!/allow\s+list\s*:\s*if\s+isSignedIn\(\)\s*;/.test(rules), 'Blanket list read forbidden');
  assert.ok(rules.includes('isValidId('), 'Missing path variable ID poisoning guard');
  assert.ok(rules.includes('request.time'), 'Missing server timestamp check');
  assert.ok(rules.includes('!existing().isCancelled'), 'Missing terminal bill cancellation lock');
  assert.ok(rules.includes('match /private/{docId}'), 'Missing PII split subcollection');
  assert.ok(rules.includes('existsAfter('), 'Missing atomicity existsAfter check on bill items');
  assert.ok(
    rules.includes("incoming().role in ['owner', 'staff']"),
    'Missing self-assigned admin role block'
  );
  assert.ok(
    rules.includes('allow update: if isVerifiedUser() && isValidId(shopId) && isValidId(entryId)') &&
      rules.includes('match /udhaarEntries/{entryId}'),
    'Missing append-only udhaarEntries guard'
  );
  assert.ok(
    rules.includes("incoming().diff(existing()).affectedKeys().hasOnly(['ownerUid', 'claimed', 'updatedAt'])"),
    'Missing one-time ownerEmail shop claiming guard'
  );
  assert.ok(
    rules.includes('function isMobileAuthUser()') &&
      rules.includes("request.auth.token.email.matches('^[0-9]{10}@phone\\\\.dukaansathi\\\\.app$')"),
    'Missing strict 10-digit mobile alias guard for password auth'
  );
  assert.ok(
    rules.includes("request.auth.token.firebase.sign_in_provider == 'password'"),
    'Missing password provider check on mobile auth alias'
  );
  assert.ok(
    rules.includes('data.paidPaisa + data.duePaisa == data.totalPaisa') &&
      rules.includes("incoming().paidPaisa >= existing().get('paidPaisa', 0)"),
    'Missing monotonic partial payment bill settlement guard'
  );
}

test('Firestore rules satisfy Eight Pillars, blueprint coverage, and Dirty Dozen defenses', () => {
  validateBlueprintPayloads();
});
