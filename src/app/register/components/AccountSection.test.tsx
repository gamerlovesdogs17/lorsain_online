// @vitest-environment happy-dom
import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AccountSection } from "./AccountSection";

afterEach(cleanup);
const formData = {
  email: "",
  username: "",
  password: "",
  confirmPassword: "",
  adminKey: "",
  referralCode: "",
  testSecret: "",
};

describe("local Lorsain registration form", () => {
  it("renders local credential fields without external provider buttons", () => {
    render(<AccountSection formData={formData} onChange={() => {}} />);
    expect(screen.getByLabelText("Email address")).toBeTruthy();
    expect(screen.getByLabelText("Username")).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
    for (const key of ["Apple", "Discord", "Google"]) {
      expect(screen.queryByRole("button", { name: new RegExp(key, "i") })).toBeNull();
    }
    expect(screen.queryByRole("checkbox", { name: /Discord/i })).toBeNull();
  });
});
