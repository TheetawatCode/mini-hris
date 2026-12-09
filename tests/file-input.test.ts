import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FileInput } from "@/components/file-input";

describe("FileInput", () => {
  const markup = renderToStaticMarkup(createElement(FileInput, { id: "f", name: "attachment", "aria-describedby": "hint" }));

  it("is a real, hidden-but-focusable file input with the field's id and name", () => {
    expect(markup).toMatch(/<input[^>]*type="file"/);
    expect(markup).toContain('id="f"');
    expect(markup).toContain('name="attachment"');
    expect(markup).toContain("sr-only");
    expect(markup).not.toMatch(/ hidden=/); // not display:none, so it stays focusable
  });

  it("says it in Thai: a button and 'no file chosen'", () => {
    expect(markup).toContain("เลือกไฟล์");
    expect(markup).toContain("ยังไม่ได้เลือกไฟล์");
  });

  it("keeps the field's description and adds the file status to it", () => {
    expect(markup).toMatch(/aria-describedby="hint [^"]+"/);
  });
});

describe("no bare file input in the pages", () => {
  const files = readdirSync("app", { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .map((file) => join("app", file));
  it.each(files)("%s", (file) => {
    // The browser's own control shows "Choose File / No file chosen" in English.
    expect(readFileSync(file, "utf8")).not.toMatch(/type="file"/);
  });
});
