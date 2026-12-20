import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import ActionsPage from "./page";

vi.mock("./ActionsClient", () => ({
  default: () => <div data-actions-client>Campaign operations</div>,
}));

it("renders the actions client without server-side era artwork", () => {
  const html = renderToStaticMarkup(<ActionsPage />);
  expect(html).toContain("data-actions-client");
  expect(html).not.toContain("/static/actions/");
});
