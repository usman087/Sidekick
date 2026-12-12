import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseAutomationFile } from "#/utils/automation-export";

const dir = path.resolve(__dirname, "../../factory/automations");
const files = readdirSync(dir).filter((f) => f.endsWith(".automation.json"));

describe("factory automation files", () => {
  it("has at least one automation", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s parses with the Agent Canvas import format", (file) => {
    const json = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
    const spec = parseAutomationFile(json);
    expect(spec.name).toMatch(/^Factory: /);
    expect(spec.repository).toBe("inspectnowai/Inspectai");
    expect(spec.trigger.type).toBe("cron");
  });
});
