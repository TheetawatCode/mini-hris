import { describe, expect, it } from "vitest";
import { sniffFileType } from "./file-type";

const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (text: string) => new TextEncoder().encode(text);

describe("sniffFileType: from the bytes, never the name or browser MIME", () => {
  it("recognises a PDF", () => {
    expect(sniffFileType(ascii("%PDF-1.7\n..."))).toEqual({ mime: "application/pdf", extension: "pdf" });
  });

  it("recognises a PNG", () => {
    expect(sniffFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0))).toEqual({
      mime: "image/png",
      extension: "png",
    });
  });

  it("recognises a JPEG", () => {
    expect(sniffFileType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toEqual({ mime: "image/jpeg", extension: "jpg" });
  });

  it.each([
    ["a Windows executable", bytes(0x4d, 0x5a, 0x90, 0x00, 0x03)],
    ["HTML", ascii("<!doctype html><script>")],
    ["an empty file", bytes()],
    ["a truncated PNG header", bytes(0x89, 0x50, 0x4e)],
    ["text that mentions %PDF later", ascii("hello %PDF-1.7")],
  ])("rejects %s", (_, content) => {
    expect(sniffFileType(content)).toBeNull();
  });
});
