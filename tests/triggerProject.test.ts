import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { copyPad } from "../src/model/padOps";
import { defaultPad } from "../src/model/banks";
import { summarizeBehavior } from "../src/model/padSummary";
import { ProjectError, buildProjectZip, parseProjectZip, resolveImport } from "../src/model/projectFormat";
import type { PadConfig } from "../src/storage/db";

const bank = { id: "b", name: "B", columns: 4, padCount: 3 };
const zip = (project: object) => zipSync({ "project.json": strToU8(JSON.stringify(project)) });
const base = { format: "sampler-project", name: "T", exportedAt: "x", sounds: [] };
const padEntry = (extra: object) => ({ index: 0, name: "P", color: "#000000", volume: 1, loop: false, soundId: null, ...extra });

describe("Auslöse-Modi im Projekt", () => {
  it("bleiben nach Export und Import erhalten, Toggle (Standard) wird nicht gespeichert", () => {
    const store = new Map<string, PadConfig>([
      ["b:0", { ...defaultPad("b:0"), triggerMode: "gate" }],
      ["b:1", { ...defaultPad("b:1"), triggerMode: "hold" }],
      ["b:2", defaultPad("b:2")],
    ]);
    const r = resolveImport(parseProjectZip(buildProjectZip("T", [bank], store, [])));
    const by = (id: string) => r.pads.find((p) => p.id === id);
    expect(by("b:0")?.triggerMode).toBe("gate");
    expect(by("b:1")?.triggerMode).toBe("hold");
    expect(by("b:2")?.triggerMode).toBeUndefined();
  });
  it("ältere Projekte ohne Auslöse-Modus importieren als Toggle (kein Eintrag)", () => {
    const old = { ...base, version: 5, banks: [{ ...bank, pads: [padEntry({})] }] };
    expect(resolveImport(parseProjectZip(zip(old))).pads[0].triggerMode).toBeUndefined();
  });
  it("lehnt einen ungültigen Auslöse-Modus ab", () => {
    const bad = { ...base, version: 11, banks: [{ ...bank, pads: [padEntry({ triggerMode: "dauerfeuer" })] }] };
    expect(() => parseProjectZip(zip(bad))).toThrow(ProjectError);
    const ok = { ...base, version: 11, banks: [{ ...bank, pads: [padEntry({ triggerMode: "oneshot" })] }] };
    expect(() => parseProjectZip(zip(ok))).not.toThrow();
  });
  it("Kopieren und Tauschen von Pads nimmt den Auslöse-Modus mit", () => {
    const s = new Map<string, PadConfig>([["a:0", { ...defaultPad("a:0"), triggerMode: "gate" }], ["a:1", defaultPad("a:1")]]);
    copyPad(s, "a:0", "a:1");
    expect(s.get("a:1")?.triggerMode).toBe("gate");
  });
  it("Kurzfassung im Pad-Dialog nennt den Modus, außer bei Toggle", () => {
    expect(summarizeBehavior("parallel", undefined, 0)).toBe("Parallel");
    expect(summarizeBehavior("parallel", undefined, 0, "toggle")).toBe("Parallel");
    expect(summarizeBehavior("parallel", undefined, 0, "gate")).toBe("Gate · Parallel");
    expect(summarizeBehavior("group", "Intros", 0, "oneshot")).toBe("One Shot · Gruppe exklusiv · Gruppe „Intros“");
  });
});
