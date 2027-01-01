import { describe, expect, it } from "vitest";
import {
  DEFAULT_BASE_URL,
  DEVELOPMENT_BASE_URL,
  PRODUCTION_BASE_URL,
  Traky,
  TrakyError,
} from "../src/index.js";

const organization = {
  id: "ent_1",
  name: "Demo",
  slug: "demo",
  enterpriseCode: "DM",
  countryCode: "EC",
  currency: "USD",
  organizationId: "org_1",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function requestedUrl(
  options: ConstructorParameters<typeof Traky>[0],
): Promise<string> {
  let url = "";
  const client = new Traky({
    ...options,
    fetch: async (input, init) => {
      url = new Request(input, init).url;
      return jsonResponse(organization);
    },
  });
  await client.organization.retrieve();
  return url;
}

describe("entorno del SDK", () => {
  it("sin environment usa producción", async () => {
    await expect(requestedUrl({ apiKey: "trk_test" })).resolves.toBe(
      `${PRODUCTION_BASE_URL}/org-api/v1/organization`,
    );
    expect(DEFAULT_BASE_URL).toBe("https://api.traky.app");
  });

  it("production apunta a api.traky.app", async () => {
    await expect(
      requestedUrl({ apiKey: "trk_test", environment: "production" }),
    ).resolves.toBe("https://api.traky.app/org-api/v1/organization");
  });

  it("development apunta a api.traky.dev", async () => {
    await expect(
      requestedUrl({ apiKey: "trk_test", environment: "development" }),
    ).resolves.toBe("https://api.traky.dev/org-api/v1/organization");
    expect(DEVELOPMENT_BASE_URL).toBe("https://api.traky.dev");
  });

  it("baseUrl pisa el environment", async () => {
    await expect(
      requestedUrl({
        apiKey: "trk_test",
        environment: "development",
        baseUrl: "http://localhost:4000/",
      }),
    ).resolves.toBe("http://localhost:4000/org-api/v1/organization");
  });

  it("rechaza un environment que no existe", () => {
    expect(
      () =>
        new Traky({
          apiKey: "trk_test",
          environment: "staging" as "production",
        }),
    ).toThrow(TrakyError);
  });
});
