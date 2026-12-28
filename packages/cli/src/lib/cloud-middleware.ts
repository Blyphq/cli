import { readFile, lstat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { existsSync } from "node:fs";
import type ts from "typescript";

const adapters: Record<string, [string, string]> = {
  hono: ["hono", "Hono"],
  express: ["express", "default"],
  fastify: ["fastify", "default"],
  elysia: ["elysia", "Elysia"],
  hyperjs: ["@hyper/core", "Hyper"],
};

// Only edit a single unambiguous top-level ESM server. Preserve comments, directives and formatting.
export async function instrument(cwd: string, frameworks: string[]) {
  const adapter =
    frameworks.length === 1 && frameworks[0]
      ? adapters[frameworks[0]]
      : undefined;
  const manual =
    "Manual integration required. Follow the framework guide and register logging before routes.";
  if (!adapter)
    return frameworks.length
      ? manual
      : "Use the @blyp/core logger in your server.";
  const [module, symbol] = adapter;
  const t = await import("typescript");
  const candidates = [];
  for (const dir of ["src", "."]) {
    const folder = join(cwd, dir);
    if (!existsSync(folder) || !(await lstat(folder)).isDirectory()) continue;
    for (const base of ["index", "app", "server", "main"]) {
      for (const ext of ["ts", "js", "mjs", "mts"]) {
        const path = join(dir, base + "." + ext);
        const file = join(cwd, path);
        if (!existsSync(file) || !(await lstat(file)).isFile()) continue;
        const text = await readFile(file, "utf8");
        if (text.includes("@blyp/core/") || text.includes("createBlypLogger"))
          return "Existing integration detected. Check middleware order.";
        const source = t.createSourceFile(
          path,
          text,
          t.ScriptTarget.Latest,
          true,
        );
        const decl = source.statements
          .filter(t.isImportDeclaration)
          .find(
            (i) =>
              t.isStringLiteral(i.moduleSpecifier) &&
              i.moduleSpecifier.text === module,
          );
        const clause = decl?.importClause;
        if (!decl || !clause || clause.isTypeOnly) continue;
        const bindings = clause.namedBindings;
        const name =
          symbol === "default"
            ? clause.name?.text
            : bindings &&
              t.isNamedImports(bindings) &&
              bindings.elements.find(
                (e) =>
                  !e.isTypeOnly && (e.propertyName ?? e.name).text === symbol,
              )?.name.text;
        if (!name) continue;
        const calls: (ts.CallExpression | ts.NewExpression)[] = [];
        function visit(node: ts.Node) {
          if (
            (t.isCallExpression(node) || t.isNewExpression(node)) &&
            t.isIdentifier(node.expression) &&
            node.expression.text === name
          ) {
            calls.push(node);
          }
          t.forEachChild(node, visit);
        }
        visit(source);
        if (calls.length > 1) return manual;
        const call = calls[0];
        if (!call || !call.arguments) continue;
        let root: ts.Node = call;
        while (
          t.isPropertyAccessExpression(root.parent) ||
          t.isCallExpression(root.parent)
        ) {
          if (root.parent.expression !== root) break;
          root = root.parent;
        }
        const variable =
          t.isVariableDeclaration(root.parent) &&
          t.isVariableDeclarationList(root.parent.parent) &&
          t.isVariableStatement(root.parent.parent.parent) &&
          root.parent.parent.parent.parent === source;
        if (
          !variable &&
          !(t.isExportAssignment(root.parent) && root.parent.parent === source)
        )
          return manual;
        const logger =
          "createBlypLogger({ clientLogging: false, logErrors: true })";
        let middleware =
          module === "hono"
            ? '.use("*", ' + logger + ")"
            : ".use(" + logger + ")";
        if (module === "fastify") {
          if (
            !variable ||
            !t.isVariableDeclaration(root.parent) ||
            !t.isIdentifier(root.parent.name) ||
            !t.isVariableDeclarationList(root.parent.parent) ||
            root.parent.parent.declarations.length !== 1 ||
            root !== call
          )
            return manual;
          middleware =
            ";\n" + root.parent.name.text + ".register(" + logger + ")";
        }
        const line =
          'import { createLogger as createBlypLogger } from "@blyp/core/' +
          frameworks[0] +
          '";\n';
        if (decl.getStart() > call.getStart()) return manual;
        const changed =
          text.slice(0, decl.getStart()) +
          line +
          text.slice(decl.getStart(), call.end) +
          middleware +
          text.slice(call.end);
        candidates.push({ file, path, text, changed });
      }
    }
  }
  const candidate = candidates[0];
  if (candidates.length !== 1 || !candidate) return manual;
  const checked = t.transpileModule(candidate.changed, {
    fileName: candidate.path,
    reportDiagnostics: true,
    compilerOptions: {
      target: t.ScriptTarget.ESNext,
      module: t.ModuleKind.ESNext,
    },
  });
  if (
    checked.diagnostics?.length ||
    (await readFile(candidate.file, "utf8")) !== candidate.text
  )
    return manual;
  await writeFile(candidate.file, candidate.changed);
  return "Registered request logging in " + candidate.path;
}
