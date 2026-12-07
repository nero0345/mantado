// Loads the OpenAPI contract. The server validates requests directly against its schemas,
// so the spec is the single source of truth for the shape of every request.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Ajv, type ValidateFunction } from 'ajv';
import addFormatsModule from 'ajv-formats';
import YAML from 'yaml';

export const SPEC_SCHEMA_ID = 'mantado';

export interface OpenApiDoc {
  paths: Record<string, Record<string, unknown>>;
  components: { schemas: Record<string, unknown> };
  [key: string]: unknown;
}

let cached: OpenApiDoc | null = null;

export function loadSpec(): OpenApiDoc {
  if (!cached) {
    const file = fileURLToPath(import.meta.resolve('@family-tasks/api-spec/openapi.yaml'));
    cached = YAML.parse(fs.readFileSync(file, 'utf8')) as OpenApiDoc;
  }
  return cached;
}

/** Schema document registered in Fastify/Ajv; components are referenced as `mantado#/components/schemas/X`. */
export function specSchemaDocument() {
  return { $id: SPEC_SCHEMA_ID, components: loadSpec().components };
}

export const ref = (name: string) => ({ $ref: `${SPEC_SCHEMA_ID}#/components/schemas/${name}` });

// ajv-formats ships as CJS with a default export
const addFormats = (addFormatsModule as unknown as { default?: typeof addFormatsModule }).default ?? addFormatsModule;

export function createAjv(): Ajv {
  const ajv = new Ajv({ strict: false, allErrors: true });
  (addFormats as unknown as (a: Ajv) => void)(ajv);
  ajv.addSchema(specSchemaDocument());
  return ajv;
}

export interface FieldValidators {
  task: ValidateFunction;
  topic: ValidateFunction;
  label: ValidateFunction;
  reminder: ValidateFunction;
  comment: ValidateFunction;
}

export function createFieldValidators(ajv: Ajv = createAjv()): FieldValidators {
  const get = (name: string) => {
    const fn = ajv.getSchema(`${SPEC_SCHEMA_ID}#/components/schemas/${name}`);
    if (!fn) throw new Error(`Schema ${name} missing in openapi.yaml`);
    return fn;
  };
  return { task: get('TaskFields'), topic: get('TopicFields'), label: get('LabelFields'), reminder: get('ReminderFields'), comment: get('CommentFields') };
}
