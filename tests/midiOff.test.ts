import { describe, expect, it } from "vitest";
import { parseNoteOff, parseNoteOn } from "../src/input/midi";

describe("MIDI Note aus", () => {
  it("erkennt Note aus (0x80) auf jedem Kanal", () => {
    expect(parseNoteOff([0x80, 60, 64])).toBe(60);
    expect(parseNoteOff([0x83, 36, 0])).toBe(36);
  });
  it("erkennt Note an mit Anschlagstärke 0 als Note aus (viele Geräte senden so)", () => {
    expect(parseNoteOff([0x90, 60, 0])).toBe(60);
    expect(parseNoteOn([0x90, 60, 0])).toBe(null); // und nicht als Note an
  });
  it("Note an, kurze Daten und andere Nachrichten sind keine Note aus", () => {
    expect(parseNoteOff([0x90, 60, 100])).toBe(null);
    expect(parseNoteOff([0x80, 60])).toBe(null);
    expect(parseNoteOff([0xb0, 7, 0])).toBe(null);
  });
});
