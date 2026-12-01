import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ENTRY = path.resolve(HERE, '../../Integrations/KhronosGLTFValidator/package/index.js');
const require = createRequire(import.meta.url);
const validator = require(PACKAGE_ENTRY);

export class GltfValidationEngine {
  get metadata() {
    return {
      id: 'khronos-gltf-validator',
      name: 'Khronos glTF Validator',
      version: validator.version(),
      license: 'Apache-2.0',
      sourceRepository: 'https://github.com/KhronosGroup/glTF-Validator',
      npmPackage: 'gltf-validator',
    };
  }

  async validate({ bytes, uri, format, externalResourceFunction }) {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
      throw new TypeError('glTF validation requires non-empty asset bytes');
    }
    if (typeof uri !== 'string' || !uri || uri.length > 1024) {
      throw new TypeError('glTF validation requires a bounded relative asset URI');
    }
    if (!['gltf', 'glb'].includes(format)) {
      throw new TypeError('glTF validation format must be gltf or glb');
    }
    if (externalResourceFunction !== undefined && typeof externalResourceFunction !== 'function') {
      throw new TypeError('externalResourceFunction must be a function');
    }

    const report = await validator.validateBytes(new Uint8Array(bytes), {
      uri,
      format,
      writeTimestamp: false,
      maxIssues: 100,
      ...(externalResourceFunction ? { externalResourceFunction } : {}),
    });
    const issues = report?.issues;
    if (!issues || !Number.isSafeInteger(issues.numErrors) || !Array.isArray(issues.messages)) {
      throw new Error('Khronos validator returned an invalid report');
    }
    return {
      validator: this.metadata,
      passed: issues.numErrors === 0,
      issues: {
        errors: issues.numErrors,
        warnings: issues.numWarnings || 0,
        infos: issues.numInfos || 0,
        hints: issues.numHints || 0,
        truncated: issues.truncated === true,
      },
      messages: issues.messages.map(message => ({
        code: String(message.code || 'UNKNOWN'),
        message: String(message.message || ''),
        severity: Number.isInteger(message.severity) ? message.severity : null,
        pointer: typeof message.pointer === 'string' ? message.pointer : '',
      })),
      asset: report.asset || null,
    };
  }
}
