import { randomUUID } from 'node:crypto';

const STAGE_TYPES = new Set([
  'blender-export-glb',
  'krita-export-image',
  'material-maker-export',
  'godot-import',
  'godot-run',
  'godot-export',
]);

function invalid(message) {
  return Object.assign(new Error(message), { status: 400, code: 'ASSET_PIPELINE_PLAN_INVALID' });
}

function requiredString(value, field, max = 512) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw invalid(field + ' is required');
  return value.trim();
}

function validatePlan(stages) {
  if (!Array.isArray(stages) || stages.length < 1 || stages.length > 12) {
    throw invalid('Pipeline requires between 1 and 12 stages');
  }
  const ids = new Set();
  return stages.map((stage, index) => {
    if (!stage || typeof stage !== 'object' || Array.isArray(stage)) throw invalid('Each pipeline stage must be an object');
    const id = requiredString(stage.id, 'stage.id', 64);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(id) || ids.has(id)) throw invalid('Stage IDs must be unique safe identifiers');
    if (!STAGE_TYPES.has(stage.type)) throw invalid('Unsupported pipeline stage type: ' + String(stage.type));
    const dependsOn = stage.dependsOn === undefined
      ? (index === 0 ? [] : [stages[index - 1].id])
      : stage.dependsOn;
    if (!Array.isArray(dependsOn) || dependsOn.some(item => typeof item !== 'string' || !ids.has(item))) {
      throw invalid('Stage dependencies must reference earlier stage IDs');
    }
    const normalized = { ...stage, id, dependsOn: [...new Set(dependsOn)] };
    if (stage.type === 'blender-export-glb' || stage.type === 'krita-export-image') {
      normalized.inputPath = requiredString(stage.inputPath, 'stage.inputPath');
      normalized.outputPath = requiredString(stage.outputPath, 'stage.outputPath');
    } else if (stage.type === 'material-maker-export') {
      normalized.inputPath = requiredString(stage.inputPath, 'stage.inputPath');
      normalized.outputDirectory = requiredString(stage.outputDirectory, 'stage.outputDirectory');
      normalized.target = stage.target == null ? 'Godot' : requiredString(stage.target, 'stage.target', 100);
    } else if (stage.type === 'godot-export') {
      normalized.preset = requiredString(stage.preset, 'stage.preset', 80);
      normalized.outputPath = requiredString(stage.outputPath, 'stage.outputPath');
    }
    ids.add(id);
    return normalized;
  });
}

function outputPaths(stage, result) {
  if (['blender-export-glb', 'krita-export-image', 'godot-export'].includes(stage.type)) return [stage.outputPath];
  if (stage.type === 'material-maker-export') {
    return (result?.files || []).map(file => stage.outputDirectory + '/' + file.relativePath);
  }
  return [];
}

function sameManifest(expected, actual) {
  if (!Array.isArray(expected) || !Array.isArray(actual) || expected.length !== actual.length) return false;
  const byPath = new Map(actual.map(item => [item.relativePath, item]));
  return expected.every(item => {
    const found = byPath.get(item.relativePath);
    return found && found.sha256 === item.sha256 && found.sizeBytes === item.sizeBytes;
  });
}

export class UniversalAssetOrchestrator {
  constructor({
    blenderAdapter, kritaAdapter, materialMakerAdapter, godotAdapter,
    captureSource, persistTransformation, journal = null, captureOutputs = null,
  } = {}) {
    this.adapters = { blenderAdapter, kritaAdapter, materialMakerAdapter, godotAdapter };
    this.captureSource = captureSource;
    this.persistTransformation = persistTransformation;
    this.journal = journal;
    this.captureOutputs = captureOutputs;
    if (typeof captureSource !== 'function' || typeof persistTransformation !== 'function') {
      throw new TypeError('captureSource and persistTransformation callbacks are required');
    }
    if (journal && typeof captureOutputs !== 'function') {
      throw new TypeError('captureOutputs callback is required when a durable journal is configured');
    }
  }

  async run({ project, stages, runId = randomUUID(), resume = false, retryFailed = false } = {}) {
    if (!project || typeof project.directory !== 'string' || !project.directory.trim() ||
        typeof project.id !== 'string' || !project.id.trim()) throw invalid('A persisted project record is required');
    const plan = validatePlan(stages);
    const startedAt = new Date().toISOString();
    const results = [];
    const completed = new Set();
    let failedStageId = null;
    let persisted = null;
    const priorStages = new Map();

    if (this.journal) {
      persisted = this.journal.createOrGetRun({ runId, projectId: project.id, stages: plan });
      const hasHistory = persisted.status !== 'planned' || persisted.stages.some(stage => stage.status !== 'pending');
      if (persisted.status === 'running') {
        throw Object.assign(new Error('This pipeline run is already active in another execution'), {
          status: 409, code: 'PIPELINE_RUN_ACTIVE',
        });
      }
      if (hasHistory && !resume) {
        throw Object.assign(new Error('This pipeline run already exists; set resume=true to continue or inspect it'), {
          status: 409, code: 'PIPELINE_RESUME_REQUIRED',
        });
      }
      if (persisted.status !== 'completed') this.journal.claimRun(runId);
      for (const stage of persisted.stages) priorStages.set(stage.stage_key, stage);
    }

    const appendSkipped = (fromIndex, code = 'PIPELINE_STOPPED_AFTER_FAILURE') => {
      for (const remaining of plan.slice(fromIndex)) {
        const record = {
          id: remaining.id, type: remaining.type, status: 'skipped',
          error: { code, message: 'Pipeline stage was not executed because an earlier stage did not complete' },
        };
        results.push(record);
        if (this.journal) this.journal.markStageFailed(runId, remaining.id, 'skipped', record.error);
      }
    };

    for (let index = 0; index < plan.length; index++) {
      const stage = plan[index];
      const previous = priorStages.get(stage.id);
      if (previous?.status === 'passed') {
        let manifestValid = true;
        if (previous.outputManifest.length) {
          try {
            const current = await this.captureOutputs(project, previous.outputManifest.map(item => item.relativePath));
            manifestValid = sameManifest(previous.outputManifest, current);
          } catch {
            manifestValid = false;
          }
        }
        if (!manifestValid) {
          const error = { code: 'PIPELINE_OUTPUT_CHANGED_SINCE_COMPLETION', message: 'Previously completed output is missing or its SHA-256/size changed; refusing to skip or overwrite it' };
          const record = { id: stage.id, type: stage.type, status: 'blocked', error, result: previous.result };
          results.push(record);
          failedStageId = stage.id;
          this.journal.markStageFailed(runId, stage.id, 'blocked', error, { result: previous.result, outputManifest: previous.outputManifest });
          appendSkipped(index + 1);
          break;
        }
        results.push({
          id: stage.id, type: stage.type, status: 'passed', resumed: true,
          startedAt: previous.started_at, completedAt: previous.completed_at,
          result: previous.result, outputManifest: previous.outputManifest,
        });
        completed.add(stage.id);
        continue;
      }
      if (previous && ['interrupted', 'running'].includes(previous.status)) {
        const error = { code: 'PIPELINE_STAGE_RECONCILIATION_REQUIRED', message: 'Stage was interrupted before its completion record was committed; inspect any partial output and create a new run after reconciliation' };
        results.push({ id: stage.id, type: stage.type, status: 'blocked', error });
        failedStageId = stage.id;
        appendSkipped(index + 1);
        break;
      }
      if (previous && ['failed', 'blocked', 'skipped'].includes(previous.status) && !retryFailed) {
        const error = { code: 'PIPELINE_RETRY_REQUIRES_CONFIRMATION', message: 'Set retryFailed=true after reviewing the previous failure and any generated files' };
        results.push({ id: stage.id, type: stage.type, status: 'blocked', error, previousError: previous.error });
        failedStageId = stage.id;
        appendSkipped(index + 1);
        break;
      }

      const record = { id: stage.id, type: stage.type, status: 'running', startedAt: new Date().toISOString() };
      if (stage.dependsOn.some(dependency => !completed.has(dependency))) {
        record.status = 'blocked';
        record.error = { code: 'PIPELINE_DEPENDENCY_NOT_SATISFIED', message: 'A required earlier stage did not complete' };
        record.completedAt = new Date().toISOString();
        results.push(record);
        failedStageId ||= stage.id;
        if (this.journal) this.journal.markStageFailed(runId, stage.id, 'blocked', record.error);
        appendSkipped(index + 1);
        break;
      }

      try {
        if (this.journal) this.journal.markStageRunning(runId, stage.id);
        let result;
        let assetRegistration = null;
        if (stage.type === 'blender-export-glb') {
          const sourceSnapshot = await this.captureSource(project, stage.inputPath);
          result = await this.adapters.blenderAdapter?.exportGlb({
            projectDirectory: project.directory, inputPath: stage.inputPath, outputPath: stage.outputPath,
          });
          if (result?.passed) assetRegistration = await this.persistTransformation({
            project, sourcePath: stage.inputPath, sourceSnapshot, derivedPaths: [stage.outputPath],
            toolId: 'blender', toolVersion: result.version, transformation: 'blender-export-glb',
            metadata: { outputSizeBytes: result.outputSizeBytes, validation: result.validation || null },
          });
        } else if (stage.type === 'krita-export-image') {
          const sourceSnapshot = await this.captureSource(project, stage.inputPath);
          result = await this.adapters.kritaAdapter?.exportImage({
            projectDirectory: project.directory, inputPath: stage.inputPath, outputPath: stage.outputPath,
          });
          if (result?.passed) assetRegistration = await this.persistTransformation({
            project, sourcePath: stage.inputPath, sourceSnapshot, derivedPaths: [stage.outputPath],
            toolId: 'krita', toolVersion: result.version, transformation: 'krita-export-raster',
            metadata: { format: result.format || null, outputSizeBytes: result.outputSizeBytes },
          });
        } else if (stage.type === 'material-maker-export') {
          const sourceSnapshot = await this.captureSource(project, stage.inputPath);
          result = await this.adapters.materialMakerAdapter?.exportMaterial({
            projectDirectory: project.directory, inputPath: stage.inputPath,
            outputDirectory: stage.outputDirectory, target: stage.target,
          });
          if (result?.passed) {
            const derivedPaths = outputPaths(stage, result);
            assetRegistration = await this.persistTransformation({
              project, sourcePath: stage.inputPath, sourceSnapshot, derivedPaths,
              toolId: 'material-maker', toolVersion: result.version,
              transformation: 'material-maker-export-' + stage.target.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
              metadata: { target: stage.target, fileCount: result.fileCount, totalBytes: result.totalBytes },
            });
          }
        } else if (stage.type === 'godot-export') {
          const sourceSnapshot = await this.captureSource(project, 'project.godot');
          result = await this.adapters.godotAdapter?.executeProject({
            projectDirectory: project.directory, operation: 'export', preset: stage.preset, outputPath: stage.outputPath,
          });
          if (result?.passed) assetRegistration = await this.persistTransformation({
            project, sourcePath: 'project.godot', sourceSnapshot, derivedPaths: [stage.outputPath],
            toolId: 'godot', toolVersion: result.version || null, transformation: 'godot-project-export',
            metadata: { preset: stage.preset, outputPath: stage.outputPath },
          });
        } else {
          result = await this.adapters.godotAdapter?.executeProject({
            projectDirectory: project.directory, operation: stage.type === 'godot-import' ? 'import' : 'run',
          });
        }

        if (!result || result.passed !== true) {
          record.status = result?.blocked ? 'blocked' : 'failed';
          record.error = {
            code: result?.error || 'PIPELINE_STAGE_FAILED',
            message: String(result?.message || 'Stage did not pass its adapter quality gate').slice(0, 1000),
          };
          record.result = result || null;
          failedStageId = stage.id;
        } else {
          const paths = outputPaths(stage, result);
          record.outputManifest = paths.length && this.captureOutputs
            ? await this.captureOutputs(project, paths)
            : [];
          record.status = 'passed';
          record.result = result;
          if (assetRegistration) record.assetRegistration = assetRegistration;
          completed.add(stage.id);
        }
      } catch (error) {
        record.status = error?.status === 409 ? 'blocked' : 'failed';
        record.error = {
          code: typeof error?.code === 'string' ? error.code.slice(0, 100) : 'PIPELINE_STAGE_EXCEPTION',
          message: String(error?.message || 'Pipeline stage failed').slice(0, 1000),
        };
        failedStageId = stage.id;
      }

      record.completedAt = new Date().toISOString();
      if (record.status === 'passed' && this.journal) {
        this.journal.markStagePassed(runId, stage.id, { result: record, outputManifest: record.outputManifest || [] });
      } else if (this.journal) {
        this.journal.markStageFailed(runId, stage.id, record.status, record.error, { result: record.result || null });
      }
      results.push(record);

      if (record.status !== 'passed') {
        appendSkipped(index + 1);
        break;
      }
    }

    const completedAt = new Date().toISOString();
    const failedCount = results.filter(item => item.status === 'failed').length;
    const blockedCount = results.filter(item => item.status === 'blocked').length;
    const skippedCount = results.filter(item => item.status === 'skipped').length;
    const summary = {
      runId, projectId: project.id,
      status: failedCount ? 'failed' : (blockedCount || skippedCount ? 'blocked' : 'completed'),
      startedAt, completedAt,
      stageCount: plan.length,
      passedCount: completed.size,
      failedCount, blockedCount, skippedCount,
      failedStageId,
      stages: results,
    };
    if (this.journal) this.journal.markRunFinished(runId, summary.status, summary);
    return summary;
  }
}
