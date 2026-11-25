import { readFileSync } from "node:fs";
import Ajv2020, { type AnySchema, type ValidateFunction } from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { load } from "js-yaml";

type Schema = Record<string, unknown>;
type Reference = { $ref: string };
type JsonContent = { content?: { "application/json"?: { schema: Schema } } };
type Parameter = { in: "header" | "path" | "query"; name: string; required?: boolean; schema: Schema };
type Operation = {
  operationId?: string;
  parameters?: Array<Parameter | Reference>;
  requestBody?: JsonContent & { required?: boolean };
  responses: Record<string, JsonContent | Reference>;
};
type PathItem = { parameters?: Array<Parameter | Reference> } & Partial<Record<"get" | "post" | "put", Operation>>;
type Document = { openapi: string; paths: Record<string, PathItem>; components: { schemas: Record<string, Schema> } };

export const guardianOperations = [
  "listFinancialImports", "createFinancialImport", "saveImportMappings", "validateFinancialImport",
  "confirmFinancialImport", "rollbackFinancialImport", "listFinancialSnapshots", "runFinancialControls",
  "getControlRun", "listControlFindings", "transitionControlFinding", "revalidateControlFinding",
  "createAgentRun", "getAgentRun", "cancelAgentRun",
] as const;
export type GuardianOperationId = typeof guardianOperations[number];

export class ContractViolation extends Error {
  constructor(readonly location: string, readonly issues: string[]) {
    super(`${location}: ${issues.join("; ")}`);
    this.name = "ContractViolation";
  }
}

function assertValid(validator: ValidateFunction, data: unknown, location: string) {
  if (!validator(data)) {
    throw new ContractViolation(location, (validator.errors ?? []).map(error => `${error.instancePath || "/"} ${error.message}`));
  }
}

export function createGuardianContract() {
  const document = load(readFileSync(new URL("../../contracts/openapi.yaml", import.meta.url), "utf8")) as Document;
  if (!document.openapi.startsWith("3.1.")) throw new Error("Guardian validates OpenAPI 3.1 with JSON Schema 2020-12.");
  const ajv = new Ajv2020({ allErrors: true, strict: false, ownProperties: true });
  addFormats(ajv);
  const schemaCache = new Map<Schema, ValidateFunction>();

  function resolve<T>(value: T | Reference): T {
    if (!value || typeof value !== "object" || !("$ref" in value)) return value as T;
    const reference = value.$ref;
    if (typeof reference !== "string" || !reference.startsWith("#/")) throw new Error("Only local OpenAPI references are supported.");
    const target = reference.slice(2).split("/").map(part => part.replaceAll("~1", "/").replaceAll("~0", "~"))
      .reduce<unknown>((node, key) => node && typeof node === "object" && Object.hasOwn(node, key) ? (node as Record<string, unknown>)[key] : undefined, document);
    if (!target) throw new Error(`Unresolved OpenAPI reference ${reference}`);
    return target as T;
  }

  function compile(schema: Schema) {
    const cached = schemaCache.get(schema);
    if (cached) return cached;
    const validate = ajv.compile({ ...schema, components: { schemas: document.components.schemas } } as AnySchema);
    schemaCache.set(schema, validate);
    return validate;
  }

  const routes = Object.entries(document.paths).flatMap(([path, item]) =>
    (["get", "post", "put"] as const).flatMap(method => {
      const operation = item[method];
      const operationId = guardianOperations.find(name => name === operation?.operationId);
      if (!operation || !operationId) return [];
      const pathParameters = [...path.matchAll(/\{(\w+)\}/gu)].map(match => match[1]);
      const pathPattern = new RegExp(`^/api/v1${path.replace(/\{\w+\}/gu, "([^/]+)")}$`, "u");
      const params = [...(item.parameters ?? []), ...(operation.parameters ?? [])].map(parameter => {
        const definition = resolve<Parameter>(parameter);
        return { ...definition, validate: compile(definition.schema) };
      });
      const requestSchema = operation.requestBody?.content?.["application/json"]?.schema;
      const responses = new Map(Object.entries(operation.responses).map(([code, description]) => {
        const schema = resolve<JsonContent>(description).content?.["application/json"]?.schema;
        if (!schema) throw new Error(`${operationId} has no JSON schema for ${code}`);
        return [Number(code), compile(schema)];
      }));
      return [{
        method: method.toUpperCase(), operationId, pathPattern, pathParameters, params, responses,
        body: requestSchema && compile(requestSchema), requireBody: operation.requestBody?.required ?? false,
      }];
    }));

  if (routes.length !== guardianOperations.length || new Set(routes.map(route => route.operationId)).size !== guardianOperations.length) {
    throw new Error("OpenAPI must declare all Guardian operations exactly once.");
  }

  function match(method: string, pathname: string) {
    for (const route of routes) {
      const matches = route.method === method && route.pathPattern.exec(pathname);
      if (!matches) continue;
      try {
        const path = Object.fromEntries(route.pathParameters.map((parameter, index) => [parameter, decodeURIComponent(matches[index + 1])]));
        return { route, path };
      } catch {
        throw new ContractViolation("path", ["Invalid path parameter encoding"]);
      }
    }
  }

  function validateRequest(target: NonNullable<ReturnType<typeof match>>, searchParams: URLSearchParams, headers: Record<string, string | undefined>, body: unknown) {
    const { route, path } = target;
    const query: Record<string, string | number> = {};
    for (const name of new Set(searchParams.keys())) {
      if (!route.params.some(param => param.in === "query" && param.name === name) || searchParams.getAll(name).length !== 1) {
        throw new ContractViolation("query", [`Undocumented or repeated parameter ${name}`]);
      }
    }
    for (const param of route.params) {
      const key = param.in === "header" ? param.name.toLowerCase() : param.name;
      const raw = param.in === "path" ? path[key] : param.in === "header" ? headers[key] : searchParams.get(key) ?? undefined;
      if (raw === undefined && !param.required) continue;
      if (raw === undefined) throw new ContractViolation(param.in, [`Missing required ${param.name}`]);
      const value = param.in === "query" && param.schema.type === "integer" && /^\d+$/u.test(raw) ? Number(raw) : raw;
      assertValid(param.validate, value, `${param.in} ${param.name}`);
      if (param.in === "query") query[key] = value;
    }
    if (route.requireBody || body !== undefined) {
      if (!route.body) throw new ContractViolation("body", ["This operation has no request body"]);
      assertValid(route.body, body, "body");
    }
    return query;
  }

  function validateResponse(target: NonNullable<ReturnType<typeof match>>, status: number, payload: unknown) {
    const validate = target.route.responses.get(status);
    if (!validate) throw new ContractViolation("response", [`Status ${status} is not documented for ${target.route.operationId}`]);
    assertValid(validate, payload, `response ${status}`);
  }

  return { match, validateRequest, validateResponse, validateError: (payload: unknown) => assertValid(compile(document.components.schemas.ApiError), payload, "error envelope") };
}

export type GuardianContract = ReturnType<typeof createGuardianContract>;
