const REQUIRED_EVIDENCE = Object.freeze([
  'engineBuild', '3dAssets', 'characterAnimation', 'combatValidation',
  'performanceBudget', 'devicePlaytest', 'accessibilityReview', 'releaseSecurityReview',
]);
const PRODUCTION_RUNTIMES = new Set(['unreal-5', 'godot-4', 'unity-6']);
const PRODUCTION_STATUSES = new Set(['production-candidate', 'release-candidate']);

function addFinding(findings, code, severity, message, details = {}) {
  findings.push({ code, severity, message, ...details });
}
function validEvidence(value) {
  return value && typeof value === 'object' && !Array.isArray(value) && value.status === 'passed' &&
    typeof value.reference === 'string' && value.reference.trim().length > 0 && value.reference.length <= 512 &&
    typeof value.verifiedAt === 'string' && Number.isFinite(Date.parse(value.verifiedAt));
}
export class GameProductionReadinessGate {
  evaluate({ manifest, evidence = {}, engine = {} } = {}) {
    const findings = [];
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new TypeError('A game manifest is required');
    if (typeof manifest.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(manifest.id)) throw new TypeError('Game manifest id is invalid');
    const runtime = typeof manifest.runtime === 'string' ? manifest.runtime : 'unknown';
    const status = typeof manifest.status === 'string' ? manifest.status : 'unknown';
    if (!PRODUCTION_RUNTIMES.has(runtime)) addFinding(findings, 'RUNTIME_NOT_PRODUCTION_ENGINE', 'blocker', 'The game runtime is not an approved production 3D engine.', { runtime });
    if (!PRODUCTION_STATUSES.has(status)) addFinding(findings, 'GAME_STATUS_NOT_RELEASE_CANDIDATE', 'blocker', 'The manifest does not identify a production or release candidate.', { status });
    if (engine.available !== true || engine.validated !== true || engine.runtime !== runtime) addFinding(findings, 'ENGINE_BUILD_NOT_VERIFIED', 'blocker', 'A matching installed engine and verified project build are required.', { expectedRuntime: runtime, available: engine.available === true, validated: engine.validated === true, actualRuntime: engine.runtime ?? null });
    if (!Array.isArray(manifest.assets) || manifest.assets.length === 0) addFinding(findings, 'PRODUCTION_ASSET_INVENTORY_MISSING', 'blocker', 'The game manifest must declare a non-empty production asset inventory.');
    const missingEvidence = REQUIRED_EVIDENCE.filter(key => !validEvidence(evidence[key]));
    if (missingEvidence.length) addFinding(findings, 'RELEASE_EVIDENCE_INCOMPLETE', 'blocker', 'Required production evidence is missing, stale in format, or not passed.', { missingEvidence });
    const blockers = findings.filter(item => item.severity === 'blocker').length;
    return Object.freeze({ gameId: manifest.id, decision: blockers === 0 ? 'PASS' : 'BLOCKED', productionReady: blockers === 0, blockerCount: blockers, findings: Object.freeze(findings.map(item => Object.freeze(item))), requiredEvidence: REQUIRED_EVIDENCE, evaluatedAt: new Date().toISOString(), policyVersion: '1.0.0' });
  }
}
export const gameProductionReadinessGate = new GameProductionReadinessGate();
