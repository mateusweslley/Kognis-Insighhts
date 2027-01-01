import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workspace = readFileSync(new URL("./dashboard-workspace.tsx", import.meta.url), "utf8");
const manager = readFileSync(new URL("./dashboard-manager.tsx", import.meta.url), "utf8");
const surveys = readFileSync(new URL("../surveys/survey-manager.tsx", import.meta.url), "utf8");
const responses = readFileSync(new URL("../responses/responses-panel.tsx", import.meta.url), "utf8");
const surveyResponses = readFileSync(
  new URL("../responses/survey-responses-panel.tsx", import.meta.url),
  "utf8",
);
const widgetRenderer = readFileSync(new URL("./widget-renderer.tsx", import.meta.url), "utf8");

describe("Novo dashboard", () => {
  it("painel de criação fica montado mesmo enquanto a lista carrega/falha", () => {
    // Regressão: o painel só existia no ramo "dashboards carregados" e o
    // botão parecia morto se a lista travasse ou falhasse.
    const loadingBranch = workspace.indexOf("dashboards === null ?");
    const panel = workspace.indexOf("<FocusedPanel");
    expect(panel).toBeGreaterThan(loadingBranch);
    expect(workspace.slice(panel)).toContain('open={isCreating}');
    expect(workspace).toContain("onClick={openCreatePanel}");
    expect(workspace).toContain('aria-haspopup="dialog"');
  });

  it("falha ao carregar mostra feedback com tentar novamente", () => {
    expect(workspace).toContain("catch {");
    expect(workspace).toContain("Tentar novamente");
    expect(workspace).toContain('role="alert"');
  });

  it("DashboardManager também renderiza o painel antes de carregar", () => {
    expect(manager.match(/\{createPanel\}/g)).toHaveLength(2);
    expect(manager).toContain("onClick={openCreatePanel}");
  });
});

describe("overflow horizontal no mobile", () => {
  it("Pesquisas usa coluna minmax(0,1fr) e card contido", () => {
    expect(surveys).toContain("grid-cols-[minmax(0,1fr)]");
    expect(surveys).toContain("min-w-0 overflow-hidden");
    expect(surveys).toContain("flex min-w-0 items-center md:justify-end");
  });

  it("Respostas usa o mesmo padrão contido", () => {
    expect(responses).toContain("grid-cols-[minmax(0,1fr)]");
    expect(responses).toContain("min-w-0 overflow-hidden");
    expect(surveyResponses).toContain("grid-cols-[minmax(0,1fr)]");
    expect(surveyResponses).toContain("md:grid-cols-[150px_minmax(0,1fr)_auto]");
  });
});

describe("eixo X legível", () => {
  it("gráficos pulam rótulos que não cabem em vez de sobrepor", () => {
    expect(widgetRenderer).toContain('interval: "preserveStartEnd"');
    expect(widgetRenderer).toContain("minTickGap: 28");
    expect(widgetRenderer.match(/readableXAxisProps/g)?.length).toBeGreaterThanOrEqual(3);
    expect(widgetRenderer).not.toContain('<XAxis dataKey="name" />');
  });
});
