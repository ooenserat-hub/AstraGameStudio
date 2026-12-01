import test from 'node:test';
import assert from 'node:assert/strict';
import { GameProductionReadinessGate } from '../Platform/Engines/game-production-readiness-gate.mjs';
const gate = new GameProductionReadinessGate();
const manifest = { id: 'sample-survival', runtime: 'unreal-5', status: 'release-candidate', assets: ['Characters/Hero', 'World/Sector01'] };
const keys = ['engineBuild', '3dAssets', 'characterAnimation', 'combatValidation', 'performanceBudget', 'devicePlaytest', 'accessibilityReview', 'releaseSecurityReview'];
const evidence = Object.fromEntries(keys.map(key => [key, { status: 'passed', reference: 'qa/' + key + '.json', verifiedAt: '2026-12-01T10:00:00.000Z' }]));
const engine = { available: true, validated: true, runtime: 'unreal-5' };
test('production gate blocks the current Canvas 2D Afterfall manifest explicitly', () => {
  const result = gate.evaluate({ manifest: { id: 'afterfall', runtime: 'web-canvas-2d', status: 'alpha-playable', assets: ['/afterfall.js'] }, evidence: {}, engine: {} });
  assert.equal(result.decision, 'BLOCKED'); assert.equal(result.productionReady, false);
  assert.ok(result.findings.some(item => item.code === 'RUNTIME_NOT_PRODUCTION_ENGINE'));
  assert.ok(result.findings.some(item => item.code === 'ENGINE_BUILD_NOT_VERIFIED'));
  assert.ok(result.findings.some(item => item.code === 'RELEASE_EVIDENCE_INCOMPLETE'));
});
test('production gate passes only when engine, manifest and every evidence item are verified', () => {
  const result = gate.evaluate({ manifest, evidence, engine });
  assert.equal(result.decision, 'PASS'); assert.equal(result.productionReady, true); assert.equal(result.blockerCount, 0); assert.equal(result.findings.length, 0);
});
test('production gate rejects unverified evidence references and invalid timestamps', () => {
  const incomplete = structuredClone(evidence); incomplete.devicePlaytest = { status: 'passed', reference: '', verifiedAt: 'not-a-date' };
  const result = gate.evaluate({ manifest, evidence: incomplete, engine });
  assert.equal(result.decision, 'BLOCKED');
  assert.deepEqual(result.findings.find(item => item.code === 'RELEASE_EVIDENCE_INCOMPLETE').missingEvidence, ['devicePlaytest']);
});
test('production gate blocks engine identity mismatch and non-candidate status', () => {
  const result = gate.evaluate({ manifest: { ...manifest, status: 'alpha-playable' }, evidence, engine: { ...engine, runtime: 'godot-4' } });
  assert.equal(result.decision, 'BLOCKED');
  assert.ok(result.findings.some(item => item.code === 'GAME_STATUS_NOT_RELEASE_CANDIDATE'));
  assert.ok(result.findings.some(item => item.code === 'ENGINE_BUILD_NOT_VERIFIED'));
});
test('production gate rejects malformed manifest identifiers', () => {
  assert.throws(() => gate.evaluate({ manifest: { ...manifest, id: '../afterfall' } }), /id is invalid/);
  assert.throws(() => gate.evaluate({ manifest: null }), /manifest is required/);
});
