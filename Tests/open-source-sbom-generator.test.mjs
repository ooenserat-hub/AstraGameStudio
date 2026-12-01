import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { generateOpenSourceSbom } from '../Platform/Engines/open-source-sbom-generator.mjs';

test('SBOM emits CycloneDX 1.6 with explicit pin and runtime evidence', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-sbom-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const integrations = path.join(root, 'Integrations');
  const designer = path.join(integrations, 'OpenAIGamesDesigner', 'licenses');
  await mkdir(designer, { recursive: true });
  await mkdir(path.join(root, 'Docs'), { recursive: true });
  await writeFile(path.join(integrations, 'open-source-provenance.json'), JSON.stringify({
    schemaVersion: 1, reviewedAt: '2026-11-30',
    components: [
      { id:'godot', type:'application', name:'Godot Engine', version:'4.7.2', sourceTag:'4.7.2-stable', sourceCommit:'ed1daf0bf001b61586d9930840f2f1394092c079', repository:'https://github.com/godotengine/godot', license:'MIT', integrationMode:'adapter', runtimeStatus:'not-installed', sourcePinned:true, vendored:false, licenseAuditStatus:'pending' },
      { id:'krita', name:'Krita', version:'5.3.4.1', sourceCommit:null, repository:'https://invent.kde.org/graphics/krita', license:'GPL-3.0-or-later', integrationMode:'adapter', runtimeStatus:'not-installed', sourcePinned:false, vendored:false, licenseAuditStatus:'pending' },
      { id:'openaigamesdesigner', type:'library', name:'OpenAIGamesDesigner', sourceCommit:'bf30148e34f259ed8fbf8d1498cb0f8d6d7d4bd3', repository:'https://github.com/openaigames/OpenAIGamesDesigner', license:'MIT', integrationMode:'source', runtimeStatus:'catalog', sourcePinned:true, vendored:true, licenseAuditStatus:'retained' }
    ]
  }));
  await writeFile(path.join(designer, 'third-party-sources.json'), JSON.stringify({
    licenses: [
      { scope:'three', license_source_version:'0.186.0', license:'MIT', source:'https://registry.npmjs.org/three/-/three-0.186.0.tgz', file:'third-party/three-LICENSE', sha256_lf:'a'.repeat(64) },
      { scope:'example-lib', license_source_version:'1.2.3', license:'Apache-2.0 OR MIT', source:'https://registry.npmjs.org/example-lib/-/example-lib-1.2.3.tgz', file:'third-party/example-LICENSE', sha256_lf:'b'.repeat(64) },
      { scope:'@acme/asset', license_source_version:'1.0.0', license:'MIT', source:'https://registry.npmjs.org/@acme/asset/-/asset-1.0.0.tgz' },
      { scope:'acme-asset', license_source_version:'1.0.0', license:'MIT', source:'https://registry.npmjs.org/acme-asset/-/acme-asset-1.0.0.tgz' }
    ]
  }));

  const result = await generateOpenSourceSbom({ repositoryRoot: root, timestamp: '2026-11-30T00:00:00.000Z' });
  const bom = JSON.parse(await readFile(path.join(root, 'Docs', 'SBOM.cdx.json'), 'utf8'));
  assert.equal(bom.bomFormat, 'CycloneDX');
  assert.equal(bom.specVersion, '1.6');
  assert.equal(result.pinnedSourceCount, 2);
  assert.deepEqual(result.unpinnedSourceIds, ['krita']);
  assert.ok(bom.components.some(item => item.name === 'Krita' && item.properties.some(p => p.name === 'astra:source-pinned' && p.value === 'false')));
  assert.equal(bom.components.find(item => item.name === 'OpenAIGamesDesigner').type, 'library');
  assert.notEqual(
    bom.components.find(item => item.name === '@acme/asset')['bom-ref'],
    bom.components.find(item => item.name === 'acme-asset')['bom-ref']
  );
  assert.ok(bom.components.some(item => item.name === 'example-lib' && item.licenses.some(entry => entry.expression === 'Apache-2.0 OR MIT')));
  const noticeOnly = bom.components.find(item => item.name === 'example-lib');
  assert.equal(noticeOnly.scope, 'excluded');
  assert.ok(noticeOnly.properties.some(p => p.name === 'astra:third-party-notice-only' && p.value === 'true'));
  assert.equal(bom.dependencies.length, 1);
  assert.equal(bom.dependencies[0].dependsOn.length, 1);
  assert.equal(result.thirdPartyNoticeComponentCount, 4);
});

test('SBOM rejects invalid provenance manifest instead of emitting a partial inventory', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-sbom-invalid-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'Integrations'), { recursive: true });
  await writeFile(path.join(root, 'Integrations', 'open-source-provenance.json'), JSON.stringify({ schemaVersion: 2, components: [] }));
  await assert.rejects(() => generateOpenSourceSbom({ repositoryRoot: root }), /invalid open-source provenance manifest/);
});


test('SBOM refuses a source-pinned claim without a full 40-character commit', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-sbom-unpinned-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'Integrations'), { recursive: true });
  await writeFile(path.join(root, 'Integrations', 'open-source-provenance.json'), JSON.stringify({
    schemaVersion: 1,
    components: [{
      id: 'unverified-tool',
      name: 'Unverified Tool',
      license: 'MIT',
      repository: 'https://example.org/source',
      sourcePinned: true,
      sourceCommit: null,
      vendored: false,
      integrationMode: 'external-process-adapter',
      runtimeStatus: 'not-installed'
    }]
  }));
  await assert.rejects(
    () => generateOpenSourceSbom({ repositoryRoot: root }),
    /full 40-character commit/
  );
});
