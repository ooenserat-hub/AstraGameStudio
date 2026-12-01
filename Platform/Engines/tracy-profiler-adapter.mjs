import { lstat, mkdir, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const SKIP_DIRECTORIES = new Set(['.git', 'node_modules', 'build', 'dist', 'out', '.cache', '.idea', '.vscode', '.astra', 'third_party', '3rdparty', 'external', 'tracy']);
const SOURCE_EXTENSIONS = new Set(['.c', '.cc', '.cpp', '.cxx', '.h', '.hh', '.hpp', '.hxx']);
const MAX_SCAN_FILES = 1200;
const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const MAX_SCAN_DEPTH = 12;

function fail(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function assertInside(root, candidate, label) {
  const relative = path.relative(root, candidate);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw fail(label + ' is outside the project workspace', 403);
  }
  return relative;
}

async function resolveProject(workspaceRoot, projectDirectory) {
  if (typeof projectDirectory !== 'string' || !projectDirectory.trim()) throw fail('projectDirectory is required');
  let workspace;
  let project;
  try {
    workspace = await realpath(workspaceRoot);
    project = await realpath(projectDirectory);
  } catch {
    throw fail('Workspace or project directory does not exist', 404);
  }
  assertInside(workspace, project, 'Tracy project');
  return project;
}

async function scanNativeProject(project) {
  const sourceFiles = [];
  const buildFiles = [];
  let scannedEntries = 0;
  let truncated = false;
  async function walk(directory, depth) {
    if (depth > MAX_SCAN_DEPTH || truncated) return;
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      scannedEntries += 1;
      if (scannedEntries > MAX_SCAN_FILES) { truncated = true; return; }
      if (entry.isSymbolicLink()) continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRECTORIES.has(entry.name)) await walk(absolute, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      const extension = path.extname(entry.name).toLowerCase();
      const relativePath = path.relative(project, absolute).split(path.sep).join('/');
      if (entry.name === 'CMakeLists.txt') buildFiles.push(relativePath);
      if (!SOURCE_EXTENSIONS.has(extension)) continue;
      const info = await lstat(absolute);
      if (info.size > MAX_SOURCE_BYTES) continue;
      sourceFiles.push({ absolute, relativePath, sizeBytes: info.size });
    }
  }
  await walk(project, 0);
  const markers = { tracyIncludes: 0, frameMarks: 0, scopedZones: 0, enableDefinitions: 0 };
  const inspectedFiles = [];
  for (const file of sourceFiles) {
    const source = await readFile(file.absolute, 'utf8');
    const counts = {
      tracyIncludes: (source.match(/#\s*include\s*[<"](?:tracy\/Tracy\.hpp|AstraTracy\.hpp)[>"]/g) || []).length,
      frameMarks: (source.match(/\b(?:FrameMark(?:Named)?|ASTRA_TRACY_FRAME_MARK)\s*(?:\(|;)/g) || []).length,
      scopedZones: (source.match(/\b(?:ZoneScoped(?:N|C|NC)?|ASTRA_TRACY_ZONE(?:_N)?)\s*(?:\(|;)/g) || []).length,
      enableDefinitions: (source.match(/\bTRACY_ENABLE\b/g) || []).length,
    };
    for (const key of Object.keys(markers)) markers[key] += counts[key];
    if (Object.values(counts).some(Boolean)) inspectedFiles.push({ path: file.relativePath, markers: counts });
  }
  const tracyCandidates = ['third_party/tracy', '3rdparty/tracy', 'external/tracy', 'tracy'];
  let tracySourceRoot = null;
  for (const relative of tracyCandidates) {
    const candidate = path.join(project, relative);
    try {
      const info = await lstat(candidate);
      if (info.isSymbolicLink() || !info.isDirectory()) continue;
      const resolved = await realpath(candidate);
      assertInside(project, resolved, 'Tracy source root');
      const [cmake, client] = await Promise.all([
        lstat(path.join(resolved, 'CMakeLists.txt')).then(x => x.isFile()).catch(() => false),
        lstat(path.join(resolved, 'public', 'TracyClient.cpp')).then(x => x.isFile()).catch(() => false),
      ]);
      if (cmake && client) { tracySourceRoot = relative; break; }
    } catch { /* optional source checkout */ }
  }
  return {
    nativeSourceCount: sourceFiles.filter(file => ['.c', '.cc', '.cpp', '.cxx'].includes(path.extname(file.relativePath).toLowerCase())).length,
    nativeHeaderCount: sourceFiles.filter(file => ['.h', '.hh', '.hpp', '.hxx'].includes(path.extname(file.relativePath).toLowerCase())).length,
    cmakeProject: buildFiles.length > 0,
    cmakeFiles: buildFiles.slice(0, 40),
    tracySourceRoot,
    tracySourcePresent: Boolean(tracySourceRoot),
    markers,
    instrumentedFiles: inspectedFiles.slice(0, 100),
    scan: { entries: Math.min(scannedEntries, MAX_SCAN_FILES), truncated, maxEntries: MAX_SCAN_FILES, maxDepth: MAX_SCAN_DEPTH, maxSourceBytes: MAX_SOURCE_BYTES },
  };
}

const HEADER_TEMPLATE = `#pragma once

// Astra's optional Tracy bridge. Include this header only in native C/C++ code.
// The macros compile to no-ops unless TRACY_ENABLE is defined project-wide.
#if defined(TRACY_ENABLE)
  #include <tracy/Tracy.hpp>
  #define ASTRA_TRACY_FRAME_MARK() FrameMark
  #define ASTRA_TRACY_ZONE() ZoneScoped
  #define ASTRA_TRACY_ZONE_N(name) ZoneScopedN(name)
  #define ASTRA_TRACY_MESSAGE(text) TracyMessageL(text)
#else
  #define ASTRA_TRACY_FRAME_MARK() ((void)0)
  #define ASTRA_TRACY_ZONE() ((void)0)
  #define ASTRA_TRACY_ZONE_N(name) ((void)0)
  #define ASTRA_TRACY_MESSAGE(text) ((void)0)
#endif
`;

function cmakeTemplate(targetName) {
  return `# Astra Tracy integration overlay.
# Set ASTRA_TRACY_ROOT to a pinned local wolfpld/tracy checkout before including this file.
# Set ASTRA_TRACY_TARGET to the existing CMake target that contains your instrumented C/C++ code.
if(NOT DEFINED ASTRA_TRACY_ROOT OR ASTRA_TRACY_ROOT STREQUAL "")
  message(FATAL_ERROR "Set ASTRA_TRACY_ROOT to the local Tracy source checkout")
endif()
if(NOT EXISTS "\${ASTRA_TRACY_ROOT}/CMakeLists.txt" OR NOT EXISTS "\${ASTRA_TRACY_ROOT}/public/TracyClient.cpp")
  message(FATAL_ERROR "ASTRA_TRACY_ROOT is not a valid Tracy source checkout")
endif()
if(NOT DEFINED ASTRA_TRACY_TARGET OR ASTRA_TRACY_TARGET STREQUAL "")
  set(ASTRA_TRACY_TARGET "${targetName}" CACHE STRING "CMake target to instrument with Tracy")
endif()
if(NOT TARGET "\${ASTRA_TRACY_TARGET}")
  message(FATAL_ERROR "ASTRA_TRACY_TARGET does not name an existing CMake target")
endif()

# Keep collection opt-in, private to the local machine, and quiet on the LAN.
option(TRACY_ENABLE "Enable Tracy instrumentation for this build" ON)
option(TRACY_ON_DEMAND "Collect Tracy data only while the viewer is connected" ON)
option(TRACY_NO_BROADCAST "Disable Tracy client broadcast discovery" ON)
option(TRACY_ONLY_LOCALHOST "Restrict Tracy client network access to localhost" ON)
option(TRACY_NO_CODE_TRANSFER "Disable executable/source code transfer to the viewer" ON)

add_subdirectory("\${ASTRA_TRACY_ROOT}" "\${CMAKE_BINARY_DIR}/_deps/astra_tracy" EXCLUDE_FROM_ALL)
target_link_libraries("\${ASTRA_TRACY_TARGET}" PUBLIC Tracy::TracyClient)
target_include_directories("\${ASTRA_TRACY_TARGET}" PRIVATE "\${CMAKE_CURRENT_LIST_DIR}")
`;
}

export class TracyProfilerAdapter {
  constructor({ workspaceRoot } = {}) {
    if (!workspaceRoot) throw new TypeError('workspaceRoot is required');
    this.workspaceRoot = path.resolve(workspaceRoot);
  }

  async inspectProject({ projectDirectory } = {}) {
    const project = await resolveProject(this.workspaceRoot, projectDirectory);
    const scan = await scanNativeProject(project);
    const ready = scan.nativeSourceCount > 0 && scan.cmakeProject && scan.tracySourcePresent &&
      scan.markers.tracyIncludes > 0 && scan.markers.frameMarks > 0 && scan.markers.scopedZones > 0;
    const missing = [];
    if (!scan.nativeSourceCount) missing.push('NATIVE_CPP_SOURCES');
    if (!scan.cmakeProject) missing.push('CMAKE_BUILD_SYSTEM');
    if (!scan.tracySourcePresent) missing.push('TRACY_SOURCE_CHECKOUT');
    if (!scan.markers.tracyIncludes) missing.push('TRACY_HEADER_INCLUDES');
    if (!scan.markers.frameMarks) missing.push('FRAME_MARKERS');
    if (!scan.markers.scopedZones) missing.push('SCOPED_ZONES');
    return {
      operation: 'inspect-project',
      passed: ready,
      status: ready ? 'instrumented' : 'needs-integration',
      projectDirectory: project,
      ...scan,
      missingRequirements: missing,
      recommendations: [
        'Keep TRACY_ENABLE enabled only in a dedicated profiling build configuration.',
        'Add ASTRA_TRACY_FRAME_MARK() once at the end of the actual render/frame loop.',
        'Add ASTRA_TRACY_ZONE() to selected CPU hot paths; avoid instrumenting every function.',
        'Build Tracy client into the same process as the native application, then connect the separate Tracy viewer.',
      ],
      inspectedAt: new Date().toISOString(),
    };
  }

  async generateIntegration({ projectDirectory, targetName = 'astra_game' } = {}) {
    const project = await resolveProject(this.workspaceRoot, projectDirectory);
    if (typeof targetName !== 'string' || !/^[A-Za-z_][A-Za-z0-9_.+-]{0,99}$/.test(targetName)) {
      throw fail('targetName must be a valid CMake target identifier');
    }
    const outputParent = path.join(project, 'AstraGenerated');
    try {
      const info = await lstat(outputParent);
      if (info.isSymbolicLink() || !info.isDirectory()) throw fail('AstraGenerated is not a safe project directory', 403);
      assertInside(project, await realpath(outputParent), 'Generated integration directory');
    } catch (error) {
      if (error?.status) throw error;
      if (error?.code !== 'ENOENT') throw error;
      await mkdir(outputParent);
    }
    const finalDirectory = path.join(outputParent, 'Tracy');
    try {
      await lstat(finalDirectory);
      throw fail('AstraGenerated/Tracy already exists; refusing to overwrite user data', 409);
    } catch (error) {
      if (error?.status) throw error;
      if (error?.code !== 'ENOENT') throw error;
    }
    const stageDirectory = path.join(outputParent, '.Tracy.' + randomUUID() + '.stage');
    await mkdir(stageDirectory);
    const files = {
      'AstraTracy.hpp': HEADER_TEMPLATE,
      'tracy-integration.cmake': cmakeTemplate(targetName),
      'README.md': [
        '# Astra Tracy Native Profiling Overlay',
        '',
        'This overlay is generated separately. It does not modify existing project source or CMakeLists.txt.',
        '',
        '## Integration',
        '',
        '1. Obtain and pin an official wolfpld/tracy source checkout in a project-owned third_party/tracy directory.',
        '2. Add the following lines to the project CMakeLists.txt after the native target is declared:',
        '',
        '   set(ASTRA_TRACY_ROOT "${CMAKE_SOURCE_DIR}/third_party/tracy")',
        '   set(ASTRA_TRACY_TARGET "' + targetName + '")',
        '   include("${CMAKE_SOURCE_DIR}/AstraGenerated/Tracy/tracy-integration.cmake")',
        '',
        '3. Include AstraTracy.hpp only in the C++ translation units you intend to profile.',
        '4. Add ASTRA_TRACY_FRAME_MARK() after the real frame is submitted/presented.',
        '5. Add ASTRA_TRACY_ZONE() to selected CPU hot paths and use ASTRA_TRACY_ZONE_N("name") for named scopes.',
        '6. Build a dedicated profiling configuration, launch the application, then connect the separate Tracy viewer.',
        '',
        'The generated CMake overlay defaults to on-demand capture, disables LAN broadcast, restricts client networking to localhost, and disables code transfer.',
        'Do not enable profiling in release builds unless explicitly intended.',
      ].join('\n') + '\n',
      'integration-manifest.json': JSON.stringify({
        schemaVersion: 1, tool: 'Tracy Profiler', upstream: 'https://github.com/wolfpld/tracy',
        license: 'BSD-3-Clause', targetName, generatedBy: 'AstraGameStudio',
        generatedFiles: ['AstraTracy.hpp', 'tracy-integration.cmake', 'README.md'],
        modifiesProjectSources: false, downloadsOrInstallsRuntime: false,
      }, null, 2) + '\n',
    };
    try {
      for (const [name, fileContent] of Object.entries(files)) {
        await writeFile(path.join(stageDirectory, name), fileContent, { encoding: 'utf8', flag: 'wx' });
      }
      await rename(stageDirectory, finalDirectory);
    } catch (error) {
      if (['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error?.code)) {
        throw fail('Tracy integration output was created concurrently; existing user data was preserved', 409);
      }
      throw error;
    } finally {
      await rm(stageDirectory, { recursive: true, force: true });
    }
    return {
      operation: 'generate-integration',
      passed: true,
      status: 'generated-not-applied',
      projectDirectory: project,
      outputDirectory: path.relative(project, finalDirectory).split(path.sep).join('/'),
      files: Object.keys(files),
      targetName,
      modifiesProjectSources: false,
      nextAction: 'Review the generated README and manually include the CMake overlay after the native target is declared.',
      generatedAt: new Date().toISOString(),
    };
  }
}
