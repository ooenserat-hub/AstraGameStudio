import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TracyProfilerAdapter } from '../Platform/Engines/tracy-profiler-adapter.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-tracy-'));
  const project = path.join(root, 'workspace', 'Demo');
  await mkdir(project, { recursive: true });
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, workspaceRoot: path.join(root, 'workspace'), project };
}

async function nativeFixture(project) {
  await writeFile(path.join(project, 'CMakeLists.txt'), 'cmake_minimum_required(VERSION 3.20)\nproject(Demo LANGUAGES CXX)\nadd_executable(astra_game main.cpp)\n');
  await writeFile(path.join(project, 'main.cpp'), '#include "AstraTracy.hpp"\nvoid render() { ASTRA_TRACY_ZONE(); }\nint main() { ASTRA_TRACY_FRAME_MARK(); }\n');
  const tracy = path.join(project, 'third_party', 'tracy');
  await mkdir(path.join(tracy, 'public', 'tracy'), { recursive: true });
  await writeFile(path.join(tracy, 'CMakeLists.txt'), 'project(tracy)\n');
  await writeFile(path.join(tracy, 'public', 'TracyClient.cpp'), '// fixture\n');
  await writeFile(path.join(tracy, 'public', 'tracy', 'Tracy.hpp'), '// fixture\n');
}

test('Tracy inspection reports missing native build and source requirements without claiming readiness', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new TracyProfilerAdapter({ workspaceRoot });
  const result = await adapter.inspectProject({ projectDirectory: project });
  assert.equal(result.passed, false);
  assert.equal(result.status, 'needs-integration');
  assert.deepEqual(result.missingRequirements, [
    'NATIVE_CPP_SOURCES', 'CMAKE_BUILD_SYSTEM', 'TRACY_SOURCE_CHECKOUT',
    'TRACY_HEADER_INCLUDES', 'FRAME_MARKERS', 'SCOPED_ZONES',
  ]);
});

test('Tracy inspection detects CMake, pinned local source layout and native instrumentation markers', async t => {
  const { workspaceRoot, project } = await fixture(t);
  await nativeFixture(project);
  const adapter = new TracyProfilerAdapter({ workspaceRoot });
  const result = await adapter.inspectProject({ projectDirectory: project });
  assert.equal(result.passed, true);
  assert.equal(result.status, 'instrumented');
  assert.equal(result.nativeSourceCount, 1);
  assert.equal(result.cmakeProject, true);
  assert.equal(result.tracySourceRoot, 'third_party/tracy');
  assert.equal(result.markers.tracyIncludes, 1);
  assert.equal(result.markers.frameMarks, 1);
  assert.equal(result.markers.scopedZones, 1);
  assert.deepEqual(result.missingRequirements, []);
});

test('Tracy inspection skips symbolic-link directories and bounds source scanning', async t => {
  const { workspaceRoot, project } = await fixture(t);
  await nativeFixture(project);
  const outside = path.join(workspaceRoot, 'outside');
  await mkdir(outside);
  await writeFile(path.join(outside, 'escape.cpp'), 'FrameMark; ZoneScoped;');
  await symlink(outside, path.join(project, 'linked'), 'junction');
  const adapter = new TracyProfilerAdapter({ workspaceRoot });
  const result = await adapter.inspectProject({ projectDirectory: project });
  assert.equal(result.nativeSourceCount, 1);
  assert.equal(result.markers.frameMarks, 1);
});

test('Tracy generator creates a separate opt-in overlay without changing project CMake or source files', async t => {
  const { workspaceRoot, project } = await fixture(t);
  await nativeFixture(project);
  const beforeCmake = await readFile(path.join(project, 'CMakeLists.txt'), 'utf8');
  const beforeSource = await readFile(path.join(project, 'main.cpp'), 'utf8');
  const adapter = new TracyProfilerAdapter({ workspaceRoot });
  const result = await adapter.generateIntegration({ projectDirectory: project, targetName: 'astra_game' });
  assert.equal(result.passed, true);
  assert.equal(result.status, 'generated-not-applied');
  assert.equal(result.modifiesProjectSources, false);
  assert.deepEqual(result.files, ['AstraTracy.hpp', 'tracy-integration.cmake', 'README.md', 'integration-manifest.json']);
  const output = path.join(project, 'AstraGenerated', 'Tracy');
  const header = await readFile(path.join(output, 'AstraTracy.hpp'), 'utf8');
  const cmake = await readFile(path.join(output, 'tracy-integration.cmake'), 'utf8');
  const readme = await readFile(path.join(output, 'README.md'), 'utf8');
  assert.match(header, /#if defined\(TRACY_ENABLE\)/);
  assert.match(header, /#define ASTRA_TRACY_FRAME_MARK\(\) FrameMark/);
  assert.match(header, /#define ASTRA_TRACY_ZONE\(\) ZoneScoped/);
  assert.match(cmake, /TRACY_ONLY_LOCALHOST/);
  assert.match(cmake, /TRACY_NO_BROADCAST/);
  assert.match(cmake, /Tracy::TracyClient/);
  assert.ok(cmake.includes('${ASTRA_TRACY_ROOT}'));
  assert.ok(cmake.includes('${CMAKE_BINARY_DIR}'));
  assert.ok(cmake.includes('${CMAKE_CURRENT_LIST_DIR}'));
  assert.match(readme, /does not modify existing project source or CMakeLists\.txt/);
  assert.equal(await readFile(path.join(project, 'CMakeLists.txt'), 'utf8'), beforeCmake);
  assert.equal(await readFile(path.join(project, 'main.cpp'), 'utf8'), beforeSource);
});

test('Tracy generator refuses to overwrite existing generated integration', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const existing = path.join(project, 'AstraGenerated', 'Tracy');
  await mkdir(existing, { recursive: true });
  await writeFile(path.join(existing, 'user.txt'), 'keep');
  const adapter = new TracyProfilerAdapter({ workspaceRoot });
  await assert.rejects(() => adapter.generateIntegration({ projectDirectory: project }), { status: 409 });
  assert.equal(await readFile(path.join(existing, 'user.txt'), 'utf8'), 'keep');
});

test('Tracy generator rejects invalid target names and project paths outside workspace', async t => {
  const { workspaceRoot, project, root } = await fixture(t);
  const adapter = new TracyProfilerAdapter({ workspaceRoot });
  await assert.rejects(() => adapter.generateIntegration({ projectDirectory: project, targetName: 'bad;execute()' }), /valid CMake target/);
  await assert.rejects(() => adapter.inspectProject({ projectDirectory: root }), { status: 403 });
  await assert.rejects(() => access(path.join(project, 'AstraGenerated')));
});

test('Tracy generator rejects a symlinked generated-output parent', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const outside = path.join(workspaceRoot, 'outside');
  await mkdir(outside);
  await symlink(outside, path.join(project, 'AstraGenerated'), 'junction');
  const adapter = new TracyProfilerAdapter({ workspaceRoot });
  await assert.rejects(() => adapter.generateIntegration({ projectDirectory: project }), /not a safe project directory/);
  await assert.rejects(() => access(path.join(outside, 'Tracy')));
});
