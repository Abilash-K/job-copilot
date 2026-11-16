// Ported from ai-job-search tests/test_job_key.py (MIT, © 2026 Mads Lorentzen).
// Only the cases for the pure key functions are ported; the audit / migrate CLI
// tests have no TypeScript counterpart. CLI-driven cases (CompanyFallbackCLI)
// call makeKey directly with the same arguments the CLI would pass.
import { describe, expect, it } from "vitest";
import { isCanonical, isLegacyShape, makeKey, slugify } from "./jobKey.js";

const LATIN_FOLD: Record<string, string> = {
  ø: "o",
  Ø: "O",
  æ: "ae",
  Æ: "AE",
  œ: "oe",
  Œ: "OE",
  ß: "ss",
  ẞ: "SS",
  þ: "th",
  Þ: "TH",
  ð: "d",
  Ð: "D",
  đ: "d",
  Đ: "D",
  ł: "l",
  Ł: "L",
  ı: "i",
  ħ: "h",
  Ħ: "H",
  ĸ: "k",
  ŋ: "ng",
  Ŋ: "NG",
  ŧ: "t",
  Ŧ: "T",
};

describe("slugify", () => {
  it("basic", () => {
    expect(slugify("Acme Corp")).toBe("acme-corp");
  });
  it("strips punctuation that breaks paths", () => {
    expect(slugify("Ops Consulting, LLC")).toBe("ops-consulting-llc");
    expect(slugify("Penetration Tester / Red Teamer")).toBe("penetration-tester-red-teamer");
    expect(slugify("Junior Cybersecurity Analyst (OT/IoT)")).toBe(
      "junior-cybersecurity-analyst-ot-iot",
    );
  });
  it("non-Latin script reduces to empty", () => {
    expect(slugify("시큐리온")).toBe("");
    expect(slugify("Код Безопасности")).toBe("");
  });
});

describe("makeKey", () => {
  it("shape", () => {
    const key = makeKey("Acme Corp", "SOC Analyst (L2)");
    expect(key).toBe("acme-corp_soc-analyst-l2");
    expect(isCanonical(key)).toBe(true);
  });
  it("is deterministic across calls", () => {
    const title = "Cyber Intelligence Center Security Analyst with an unusually long title";
    expect(makeKey("Deloitte", title)).toBe(makeKey("Deloitte", title));
  });
  it("long titles never collide after truncation", () => {
    const a = makeKey(
      "Deloitte",
      "Cyber Intelligence Center Security Analyst with trailing text A",
    );
    const b = makeKey(
      "Deloitte",
      "Cyber Intelligence Center Security Analyst with trailing text B",
    );
    expect(a).not.toBe(b);
  });
  it("non-Latin title falls back to the portal job id", () => {
    const key = makeKey(
      "SecuriON",
      "안드로이드 앱(악성코드) 분석가 채용",
      "https://kr.linkedin.com/jobs/view/x-4461771225",
    );
    expect(key).toBe("securion_4461771225");
  });
  it("non-Latin title with no url id still produces a canonical key", () => {
    const key = makeKey("SecuriON", "안드로이드 앱 분석가", "");
    expect(isCanonical(key)).toBe(true);
    expect(key).not.toBe("securion_");
  });
  it("non-Latin company falls back without producing a bare prefix", () => {
    const key = makeKey("Код Безопасности", "Malware Analytic", "");
    expect(isCanonical(key)).toBe(true);
    expect(key.startsWith("_")).toBe(false);
  });
  it("one url keeps one key when a non-Latin title is re-listed", () => {
    const url = "https://freehire.me/jobs/inzhener-ooo-chen-hlk3qjfg";
    const company = "ООО Чен";
    const first = makeKey(company, "Инженер", url);
    expect(isCanonical(first)).toBe(true);
    expect(makeKey(company, "инженер", url)).toBe(first);
    expect(makeKey(company, "Инженер-механик", url)).toBe(first);
  });
  it("distinct urls still get distinct keys", () => {
    const company = "ООО Чен";
    const a = makeKey(company, "Инженер", "https://freehire.me/jobs/inzhener-ooo-chen-hlk3qjfg");
    const b = makeKey(
      company,
      "Инженер",
      "https://freehire.me/jobs/inzhener-mup-g-khabarovska-tep",
    );
    expect(a).not.toBe(b);
  });
});

describe("mixed-script names keep their identity", () => {
  it("titles sharing a digit fragment get distinct keys", () => {
    const a = makeKey("Яндекс", "Программист 1С", "https://freehire.me/jobs/programmist-1s-aaa");
    const b = makeKey("Яндекс", "Аналитик 1С", "https://freehire.me/jobs/analitik-1s-bbb");
    expect(a).not.toBe(b);
    expect(isCanonical(a) && isCanonical(b)).toBe(true);
  });
  it("titles sharing a Latin word get distinct keys", () => {
    const a = makeKey(
      "ООО Чен",
      "Python-разработчик",
      "https://freehire.me/jobs/python-razrabotchik-x1",
    );
    const b = makeKey("ООО Чен", "Python-аналитик", "https://freehire.me/jobs/python-analitik-x2");
    expect(a).not.toBe(b);
    expect(a.split("_").slice(1).join("_").startsWith("python-")).toBe(true);
  });
  it("lossy title prefers the portal numeric id", () => {
    expect(
      makeKey("Acme", "Инженер 1 категории", "https://kr.linkedin.com/jobs/view/x-4461771225"),
    ).toBe("acme_1-4461771225");
  });
  it("companies sharing a Latin word get distinct keys", () => {
    const a = makeKey("Сбер AI", "ML Engineer", "https://example.com/1");
    const b = makeKey("Яндекс AI", "ML Engineer", "https://example.com/2");
    expect(a).not.toBe(b);
    expect(a.startsWith("ai-") && b.startsWith("ai-")).toBe(true);
    expect(isCanonical(a) && isCanonical(b)).toBe(true);
  });
  it("lossy company is stable across case and urls", () => {
    const a = makeKey("Сбер AI", "ML Engineer", "https://example.com/1");
    const b = makeKey("сбер ai", "ML Engineer", "https://example.com/2");
    expect(a.split("_")[0]).toBe(b.split("_")[0]);
  });
  it("empty title with a non-numeric url keeps its pre-fragment key", () => {
    expect(makeKey("Acme", "", "https://example.com/jobs/abc-xyz")).toBe(
      "acme_https-example-com-jobs-abc-xyz",
    );
    expect(makeKey("Acme", "", "").startsWith("acme_untitled-")).toBe(true);
  });
  it("Latin names with accents and ligatures are not lossy", () => {
    expect(makeKey("Zürich Versicherung", "Ingénieur ﬁnance")).toBe(
      "zurich-versicherung_ingenieur-finance",
    );
  });
  it("Latin letters without a decomposition are folded", () => {
    expect(makeKey("Ørsted A/S", "Senior Engineer")).toBe("orsted-a-s_senior-engineer");
    expect(makeKey("Mærsk", "Søfarende")).toBe("maersk_sofarende");
  });
  it("ærø and rø no longer collide", () => {
    expect(makeKey("Ærø", "Pilot")).not.toBe(makeKey("Rø", "Pilot"));
    expect(slugify("Ærø")).toBe("aero");
  });
  it("unchanged letters keep their keys", () => {
    expect(slugify("Århus")).toBe("arhus");
    expect(slugify("é")).toBe("e");
  });
  it.each(Object.entries(LATIN_FOLD))("every table character folds: %s", (ch, folded) => {
    expect(slugify(`x${ch}y`)).toBe(`x${folded.toLowerCase()}y`);
  });
  it.each([
    ["ı", "i"],
    ["ħ", "h"],
    ["Ħ", "h"],
    ["ĸ", "k"],
    ["ŋ", "ng"],
    ["Ŋ", "ng"],
    ["ŧ", "t"],
    ["Ŧ", "t"],
  ])("Latin Extended-A letter folds: %s", (ch, folded) => {
    expect(slugify(`x${ch}y`)).toBe(`x${folded}y`);
  });
  it("Turkish dotless i keeps its letters", () => {
    expect(slugify("Kılıç")).toBe("kilic");
  });
  it("fold applies to decomposed input too", () => {
    expect(slugify("Århus")).toBe("arhus");
    expect(slugify("Århus")).toBe("arhus");
  });
  it("a letter that decomposes into a table letter is folded", () => {
    expect(slugify("ǿ")).toBe("o");
    expect(slugify("Ǿ")).toBe("o");
  });
});

describe("company fallback (upstream CLI cases)", () => {
  const keyFor = (company: string, url = "https://example.com/jobs/123456") =>
    makeKey(company, "Software Engineer", url);

  it("distinct non-Latin companies have distinct keys", () => {
    const keys = ["腾讯", "阿里巴巴", ""].map((c) => keyFor(c));
    expect(new Set(keys).size).toBe(3);
    expect(keys.every(isCanonical)).toBe(true);
  });
  it.each([
    ["КОМПАНИЯ", "компания"],
    ["ガンホー", "ガンホー"],
  ])("company fallback is stable across case/normalization and urls: %s", (first, second) => {
    expect(keyFor(first)).toBe(keyFor(second, "https://example.com/jobs/654321"));
  });
  it("missing company and existing ASCII keys are unchanged", () => {
    expect(keyFor("")).toBe("unknown-company_software-engineer");
    expect(keyFor("  ")).toBe("unknown-company_software-engineer");
    expect(keyFor("Acme Corp")).toBe("acme-corp_software-engineer");
  });
});

describe("isCanonical / isLegacyShape", () => {
  it("canonical accepts company_title", () => {
    expect(isCanonical("acme-corp_soc-analyst")).toBe(true);
  });
  it.each([
    "deloitte_junior-cybersecurity-analyst-(ot/iot)",
    "neverhack-estonia_penetration-tester-/-red-teamer",
    "ops-consulting,-llc_malware-analyst",
    "",
    "securion_",
  ])("canonical rejects path-breaking key %j", (bad) => {
    expect(isCanonical(bad)).toBe(false);
  });
  it("legacy three-part shape is flagged separately from malformed", () => {
    expect(isLegacyShape("nviso-security_soc-analyst_athens")).toBe(true);
    expect(isCanonical("nviso-security_soc-analyst_athens")).toBe(false);
    expect(isLegacyShape("deloitte_junior-cybersecurity-analyst-(ot/iot)")).toBe(false);
  });
});
