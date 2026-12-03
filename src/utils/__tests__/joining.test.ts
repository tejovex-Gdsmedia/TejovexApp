import { cleanJoiningForm, isEmailDomain, joiningFormError, loginAddress } from "../../../supabase/functions/_shared/joining";

const valid = {
  fullName: " Asha Kulkarni ", personalEmail: "Asha@Mail.test", phone: "9000000000", dateOfBirth: "1998-04-12",
  gender: "female", maritalStatus: "single", address: "12 Test Road", emergencyName: "Ravi", emergencyRelation: "Father",
  emergencyPhone: "9000000001", pan: "abcde1234f", aadhaar: "1234 5678 9012", accountHolder: "Asha Kulkarni",
  accountNumber: "123456789012", ifsc: "hdfc0001234",
};

describe("loginAddress", () => {
  it("uses first and last name", () => {
    expect(loginAddress("Asha R. Kulkarni", "acme.test")).toBe("asha.kulkarni@acme.test");
    expect(loginAddress("José", "acme.test")).toBe("jose@acme.test");
  });
  it("numbers repeats and survives names with no Latin letters", () => {
    expect(loginAddress("Asha Kulkarni", "acme.test", 1)).toBe("asha.kulkarni2@acme.test");
    expect(loginAddress("आशा", "acme.test")).toBe("employee@acme.test");
  });
});

describe("joining form", () => {
  it("cleans and accepts a full form", () => {
    const form = cleanJoiningForm(valid);
    expect(form.pan).toBe("ABCDE1234F");
    expect(form.aadhaar).toBe("123456789012");
    expect(joiningFormError(form)).toBeNull();
  });
  it("rejects bad or missing values", () => {
    expect(joiningFormError(cleanJoiningForm({}))).toMatch(/name/);
    expect(joiningFormError(cleanJoiningForm({ ...valid, ifsc: "123" }))).toMatch(/IFSC/);
    expect(joiningFormError(cleanJoiningForm({ ...valid, dateOfBirth: "" }))).toMatch(/birth/);
  });
  it("checks domains", () => {
    expect(isEmailDomain("acme.co.in")).toBe(true);
    expect(isEmailDomain("a@acme.com")).toBe(false);
  });
});
