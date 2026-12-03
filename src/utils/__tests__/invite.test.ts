import { parseInviteToken } from "../invite";

jest.mock("../../lib/supabase", () => ({ supabase: {} }));

describe("parseInviteToken", () => {
  it("keeps a bare token", () => {
    expect(parseInviteToken("  abc123 \n")).toBe("abc123");
  });

  it("takes the token out of a full link", () => {
    expect(parseInviteToken("https://tejovex.app/join?token=abc123")).toBe("abc123");
    expect(parseInviteToken("http://localhost:8082/join?email=a%40b.co&token=abc123#x")).toBe("abc123");
  });
});
