import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(MODULE_DIR, '../..');
const SPDX_IDS = new Set([
  '0BSD', 'Apache-1.1', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause',
  'CC0-1.0', 'EPL-1.0', 'EPL-2.0', 'GPL-2.0-only', 'GPL-2.0-or-later',
  'GPL-3.0-only', 'GPL-3.0-or-later', 'ISC', 'MIT', 'MPL-2.0', 'OFL-1.1',
  'Python-2.0', 'Unlicense', 'Zlib', 'W3C-20150513'
]);

function componentRef(name, version = 'unknown') {
  const encodedName = encodeURIComponent(String(name).trim()).replace(/@/g, '%40');
  const encodedVersion = encodeURIComponent(String(version));
  return 'pkg:generic/' + encodedName + '@' + encodedVersion;
}

function licenseChoice(value) {
  const license = String(value || 'NOASSERTION').trim();
  const normalized = license.replace(/\s*\/\s*/g, ' OR ').replace(/^\((.*)\)$/, '$1');
  const tokens = normalized.split(/\s+(?:AND|OR|WITH)\s+|[()]/).filter(Boolean);
  if (tokens.length && tokens.every(token => SPDX_IDS.has(token.trim()))) return { expression: normalized };
  if (SPDX_IDS.has(normalized)) return { license: { id: normalized } };
  return { license: { name: license } };
}

function properties(entries) {
  return entries.filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([name, value]) => ({ name: 'astra:' + name, value: String(value) }));
}

function rootComponent(item) {
  const sourcePinned = item.sourcePinned === true && /^[a-f0-9]{40}$/i.test(item.sourceCommit || '');
  const bomRef = componentRef(item.name, item.version || item.sourceCommit || 'snapshot');
  const component = {
    type: item.type || 'application',
    'bom-ref': bomRef,
    name: item.name,
    ...(item.version ? { version: item.version } : {}),
    scope: item.vendored ? 'required' : 'optional',
    licenses: [licenseChoice(item.license)],
    externalReferences: item.repository ? [{ type: 'vcs', url: item.repository }] : [],
    properties: properties([
      ['integration-id', item.id],
      ['integration-mode', item.integrationMode],
      ['runtime-status', item.runtimeStatus],
      ['source-pinned', sourcePinned],
      ['source-tag', item.sourceTag],
      ['source-tag-object', item.sourceTagObject],
      ['source-version', item.sourceVersion],
      ['source-commit', item.sourceCommit],
      ['license-audit-status', item.licenseAuditStatus],
      ['release-channel', item.releaseChannel],
      ['vendored-in-project', item.vendored],
      ['pin-note', item.pinNote],
      ['host-compatibility-notes', item.hostCompatibilityNotes],
      ['package-integrity', item.packageIntegrity]
    ])
  };
  if (item.packageSha256) component.hashes = [{ alg: 'SHA-256', content: item.packageSha256 }];
  if (item.releaseUrl) component.externalReferences.push({ type: 'website', url: item.releaseUrl });
  return component;
}

function thirdPartyComponents(sourceManifest) {
  const grouped = new Map();
  const records = Array.isArray(sourceManifest?.licenses) ? sourceManifest.licenses : [];
  for (const entry of records) {
    if (!entry || typeof entry.scope !== 'string' || typeof entry.license !== 'string') continue;
    const name = entry.scope.trim();
    if (!name) continue;
    const version = entry.license_source_version || 'unknown';
    const key = name.toLowerCase() + '@' + version;
    let item = grouped.get(key);
    if (!item) {
      item = { name, version, licenses: new Map(), sources: new Set(), files: [] };
      grouped.set(key, item);
    }
    const choice = licenseChoice(entry.license);
    item.licenses.set(JSON.stringify(choice), choice);
    if (entry.source) item.sources.add(entry.source);
    if (entry.file && entry.sha256_lf) item.files.push({ file: entry.file, sha256: entry.sha256_lf });
  }

  const vendor = sourceManifest?.vendor;
  if (vendor?.component && vendor?.version) {
    const key = vendor.component.toLowerCase() + '@' + vendor.version;
    if (!grouped.has(key)) grouped.set(key, {
      name: vendor.component, version: vendor.version,
      licenses: new Map([['MIT', { license: { id: 'MIT' } }]]),
      sources: new Set(vendor.source ? [vendor.source] : []), files: []
    });
  }

  const components = [];
  for (const item of grouped.values()) {
    components.push({
      type: 'library',
      'bom-ref': componentRef(item.name, item.version),
      name: item.name,
      ...(item.version !== 'unknown' ? { version: item.version } : {}),
      scope: 'excluded',
      licenses: [...item.licenses.values()],
      externalReferences: [...item.sources].map(url => ({
        type: url.includes('registry.npmjs.org') || url.includes('crates.io') ? 'distribution' : 'vcs',
        url
      })),
      properties: properties([
        ['third-party-notice-source', 'Integrations/OpenAIGamesDesigner/licenses/third-party-sources.json'],
        ['third-party-notice-only', true],
        ['actual-code-vendoring-verified', false],
        ['license-notice-file-count', item.files.length],
        ...item.files.flatMap((file, index) => [
          ['license-notice-file-' + (index + 1), file.file],
          ['license-notice-sha256-lf-' + (index + 1), file.sha256]
        ])
      ])
    });
  }
  return components;
}

function validateProvenanceManifest(manifest) {
  if (manifest?.schemaVersion !== 1 || !Array.isArray(manifest.components)) {
    throw new Error('Unsupported or invalid open-source provenance manifest');
  }
  const ids = new Set();
  for (const item of manifest.components) {
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        typeof item.id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(item.id) || ids.has(item.id) ||
        typeof item.name !== 'string' || !item.name.trim() ||
        typeof item.license !== 'string' || !item.license.trim() ||
        typeof item.sourcePinned !== 'boolean' || typeof item.vendored !== 'boolean' ||
        (item.type !== undefined && !['application','framework','library','container','platform','operating-system','device','device-driver','firmware','file','machine-learning-model','data','cryptographic-asset'].includes(item.type)) ||
        typeof item.integrationMode !== 'string' || !item.integrationMode.trim() ||
        typeof item.runtimeStatus !== 'string' || !item.runtimeStatus.trim() ||
        typeof item.repository !== 'string' || !item.repository.startsWith('https://')) {
      throw new Error('Invalid or duplicate component in open-source provenance manifest');
    }
    ids.add(item.id);
    if (item.sourceCommit !== null && item.sourceCommit !== undefined && !/^[a-f0-9]{40}$/i.test(item.sourceCommit)) {
      throw new Error('Invalid source commit for provenance component: ' + item.id);
    }
    if (item.sourcePinned && !/^[a-f0-9]{40}$/i.test(item.sourceCommit || '')) {
      throw new Error('Source-pinned component must have a full 40-character commit: ' + item.id);
    }
    if (item.version !== null && item.version !== undefined && (typeof item.version !== 'string' || !item.version.trim())) {
      throw new Error('Invalid version for provenance component: ' + item.id);
    }
  }
  return true;
}

export async function generateOpenSourceSbom({
  repositoryRoot = DEFAULT_ROOT,
  outputPath = path.join(repositoryRoot, 'Docs', 'SBOM.cdx.json'),
  timestamp = new Date().toISOString()
} = {}) {
  const root = path.resolve(repositoryRoot);
  const manifestPath = path.join(root, 'Integrations', 'open-source-provenance.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  validateProvenanceManifest(manifest);

  const thirdPartyPath = path.join(root, 'Integrations', 'OpenAIGamesDesigner', 'licenses', 'third-party-sources.json');
  let thirdParty = null;
  try { thirdParty = JSON.parse(await readFile(thirdPartyPath, 'utf8')); }
  catch (error) { if (error?.code !== 'ENOENT') throw error; }

  const components = manifest.components.map(rootComponent);
  const thirdPartyItems = thirdPartyComponents(thirdParty);
  const knownRefs = new Set(components.map(item => item['bom-ref']));
  for (const item of thirdPartyItems) {
    if (knownRefs.has(item['bom-ref'])) {
      throw new Error('Duplicate CycloneDX bom-ref across registered and notice-only components: ' + item['bom-ref']);
    }
    knownRefs.add(item['bom-ref']);
    components.push(item);
  }

  const appRef = componentRef('AstraGameStudio', 'unreleased');
  const directDependencies = manifest.components.filter(item => item.vendored).map(item =>
    componentRef(item.name, item.version || item.sourceCommit || 'snapshot'));
  const bom = {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    serialNumber: 'urn:uuid:' + randomUUID(),
    version: 1,
    metadata: {
      timestamp,
      tools: { components: [{ type: 'application', name: 'AstraGameStudio SBOM Generator', version: '1.0.0' }] },
      component: {
        type: 'application',
        'bom-ref': appRef,
        name: 'AstraGameStudio',
        properties: [
          { name: 'astra:inventory-reviewed-at', value: manifest.reviewedAt || 'unknown' },
          { name: 'astra:sbom-scope', value: 'registered open-source integrations, vendored runtimes, and declared OpenAIGamesDesigner third-party license inventory' }
        ]
      }
    },
    components,
    dependencies: [
      { ref: appRef, dependsOn: directDependencies }
    ]
  };

  const destination = path.resolve(outputPath);
  await mkdir(path.dirname(destination), { recursive: true });
  const temporary = destination + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify(bom, null, 2) + '\n', { flag: 'wx' });
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return {
    outputPath: destination,
    componentCount: components.length,
    pinnedSourceCount: manifest.components.filter(item => item.sourcePinned && /^[a-f0-9]{40}$/i.test(item.sourceCommit || '')).length,
    unpinnedSourceIds: manifest.components.filter(item => !item.sourcePinned).map(item => item.id),
    thirdPartyNoticeComponentCount: thirdPartyItems.length
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const result = await generateOpenSourceSbom();
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}
