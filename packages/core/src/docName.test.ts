import { describe, expect, it } from "vitest";
import { docFileName, personSlug } from "./docName.js";

describe("docFileName", () => {
  it("FirstName_LastName_Resume.pdf / _Cover_Letter.pdf", () => {
    expect(docFileName("Aishwarya Ramakrishnan", "cv")).toBe("Aishwarya_Ramakrishnan_Resume.pdf");
    expect(docFileName("Aishwarya Ramakrishnan", "cover_letter")).toBe(
      "Aishwarya_Ramakrishnan_Cover_Letter.pdf",
    );
  });
  it("uses first and last name only, cleans accents and symbols", () => {
    expect(personSlug("  aishwarya  K.  ramakrishnan ")).toBe("Aishwarya_Ramakrishnan");
    expect(personSlug("José Núñez")).toBe("Jose_Nunez");
    expect(personSlug("Madonna")).toBe("Madonna");
  });
  it("falls back to Resume.pdf without a name", () => {
    expect(docFileName("", "cv")).toBe("Resume.pdf");
    expect(docFileName(null, "cover_letter")).toBe("Cover_Letter.pdf");
  });
});
