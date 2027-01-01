import { describe, expect, it } from "vitest";
import { Traky, TrakyApiError } from "../src/index.js";
import type { Package, PackageCustomParameters } from "../src/index.js";

type Call = {
  method: string;
  url: string;
  body: string | null;
};

type StoredPackage = Package;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function packageFixture(
  overrides: Partial<StoredPackage> = {},
): StoredPackage {
  return {
    id: "pkg_1",
    packageType: "WR",
    serialNumber: 1204,
    receiptPackageIndex: 1,
    receiptNumber: "WR00001204",
    packageNumber: "WR00001204P1",
    trackingNumber: "1Z999",
    trackingNormalized: "1Z999",
    weight: 2,
    weightUnit: "kg",
    volumetricWeight: 2,
    chargeableWeight: 2,
    declaredValue: 10,
    height: 10,
    width: 10,
    length: 10,
    dimensionUnit: "cm",
    pieces: 1,
    comments: "Ropa",
    warehouseComments: null,
    customParameters: null,
    isConsolidated: false,
    isGrouped: false,
    guideId: null,
    saleId: null,
    rackCode: null,
    registrationDate: "2026-10-27T00:00:00.000Z",
    createdAt: "2026-10-27T00:00:00.000Z",
    updatedAt: "2026-10-27T00:00:00.000Z",
    itemStatus: { id: "st_1", name: "En bodega" },
    customer: null,
    shipper: null,
    location: { id: "loc_1", name: "Quito" },
    warehouse: null,
    ...overrides,
  };
}

function createStore() {
  const packages = new Map<string, StoredPackage>();
  let nextId = 1;

  return {
    packages,
    handle(request: Request, body: unknown): Response {
      const url = new URL(request.url);
      const path = url.pathname;

      if (request.method === "GET" && path === "/org-api/v1/packages") {
        const data = [...packages.values()];
        return jsonResponse({
          data,
          total: data.length,
          exportedAt: "2026-10-27T00:00:00.000Z",
        });
      }

      if (
        request.method === "GET" &&
        path === "/org-api/v1/marketplaces/misiil/packages"
      ) {
        const data = [...packages.values()].filter((pkg) =>
          pkg.receiptNumber?.startsWith("WHR"),
        );
        return jsonResponse({
          data,
          total: data.length,
          exportedAt: "2026-10-27T00:00:00.000Z",
          source: "misiil",
        });
      }

      const retrieve = path.match(/^\/org-api\/v1\/packages\/([^/]+)$/);
      if (retrieve) {
        const id = decodeURIComponent(retrieve[1] ?? "");
        const current = packages.get(id);
        if (!current) {
          return jsonResponse(
            {
              statusCode: 404,
              message: "Paquete no encontrado",
              error: "Not Found",
            },
            404,
          );
        }

        if (request.method === "GET") {
          return jsonResponse(current);
        }

        if (request.method === "PATCH") {
          const patch = (body ?? {}) as {
            customParameters?: PackageCustomParameters;
            warehouseComments?: string;
          };
          const updated = packageFixture({
            ...current,
            ...patch,
            customParameters:
              patch.customParameters === undefined
                ? current.customParameters
                : patch.customParameters,
            updatedAt: "2026-10-28T00:00:00.000Z",
          });
          packages.set(id, updated);
          return jsonResponse(updated);
        }

        if (request.method === "DELETE") {
          packages.delete(id);
          return jsonResponse({ id, deleted: true });
        }
      }

      if (request.method === "POST" && path === "/org-api/v1/packages") {
        const input = (body ?? {}) as {
          customParameters?: PackageCustomParameters;
          trackingNumber?: string;
        };
        const id = `pkg_${nextId}`;
        nextId += 1;
        const created = packageFixture({
          id,
          trackingNumber: input.trackingNumber ?? `SDK${nextId}`,
          trackingNormalized: input.trackingNumber ?? `SDK${nextId}`,
          customParameters: input.customParameters ?? null,
        });
        packages.set(id, created);
        return jsonResponse(created);
      }

      return jsonResponse(
        { statusCode: 404, message: "Ruta no encontrada", error: "Not Found" },
        404,
      );
    },
  };
}

function clientWithStore() {
  const store = createStore();
  const calls: Call[] = [];
  const client = new Traky({
    apiKey: "trk_test",
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const raw = init?.body ? String(init.body) : null;
      calls.push({
        method: request.method,
        url: new URL(request.url).pathname,
        body: raw,
      });
      return store.handle(request, raw ? JSON.parse(raw) : undefined);
    },
  });
  return { client, store, calls };
}

describe("customParameters de paquetes", () => {
  it("recorre el CRUD y conserva valores planos y el saco del recibo", async () => {
    const { client, calls } = clientWithStore();
    const createdParams: PackageCustomParameters = {
      fragile: true,
      color: "azul",
      receiptCustomParameters: { sello: "R-1", urgente: false },
    };

    const created = await client.packages.create({
      registrationDate: "2026-10-27T00:00:00.000Z",
      itemStatusId: "st_1",
      locationId: "loc_1",
      customParameters: createdParams,
    });
    expect(created.customParameters).toEqual(createdParams);

    const listed = await client.packages.list();
    expect(listed.total).toBe(1);
    expect(listed.data[0]?.customParameters).toEqual(createdParams);

    const retrieved = await client.packages.retrieve(created.id);
    expect(retrieved.customParameters).toEqual(createdParams);

    const updatedParams: PackageCustomParameters = {
      fragile: false,
      color: "rojo",
      receiptCustomParameters: { sello: "R-2" },
    };
    const updated = await client.packages.update(created.id, {
      customParameters: updatedParams,
    });
    expect(updated.customParameters).toEqual(updatedParams);

    const afterUpdate = await client.packages.retrieve(created.id);
    expect(afterUpdate.customParameters).toEqual(updatedParams);

    const removed = await client.packages.delete(created.id);
    expect(removed).toEqual({ id: created.id, deleted: true });
    await expect(client.packages.retrieve(created.id)).rejects.toBeInstanceOf(
      TrakyApiError,
    );

    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "POST /org-api/v1/packages",
      "GET /org-api/v1/packages",
      `GET /org-api/v1/packages/${created.id}`,
      `PATCH /org-api/v1/packages/${created.id}`,
      `GET /org-api/v1/packages/${created.id}`,
      `DELETE /org-api/v1/packages/${created.id}`,
      `GET /org-api/v1/packages/${created.id}`,
    ]);
    expect(JSON.parse(calls[0]?.body ?? "")).toMatchObject({
      customParameters: createdParams,
    });
    expect(JSON.parse(calls[3]?.body ?? "")).toEqual({
      customParameters: updatedParams,
    });
  });

  it("omite customParameters si el alta o el update no los envían", async () => {
    const { client, calls } = clientWithStore();

    const created = await client.packages.create({
      registrationDate: "2026-10-27T00:00:00.000Z",
      itemStatusId: "st_1",
      locationId: "loc_1",
    });
    expect(created.customParameters).toBeNull();
    expect(JSON.parse(calls[0]?.body ?? "")).not.toHaveProperty(
      "customParameters",
    );

    await client.packages.update(created.id, {
      warehouseComments: "Retener",
    });
    expect(JSON.parse(calls[1]?.body ?? "")).toEqual({
      warehouseComments: "Retener",
    });
    expect(JSON.parse(calls[1]?.body ?? "")).not.toHaveProperty(
      "customParameters",
    );
  });

  it("envía un objeto vacío y lee customParameters nulos", async () => {
    const { client, store } = clientWithStore();
    store.packages.set(
      "pkg_null",
      packageFixture({ id: "pkg_null", customParameters: null }),
    );

    const listed = await client.packages.list();
    expect(listed.data[0]?.customParameters).toBeNull();

    const created = await client.packages.create({
      registrationDate: "2026-10-27T00:00:00.000Z",
      itemStatusId: "st_1",
      locationId: "loc_1",
      customParameters: {},
    });
    expect(created.customParameters).toEqual({});

    const updated = await client.packages.update(created.id, {
      customParameters: {},
    });
    expect(updated.customParameters).toEqual({});
  });

  it("lista Misiil con customParameters y distingue cada paquete", async () => {
    const { client, store } = clientWithStore();
    store.packages.set(
      "pkg_wr",
      packageFixture({
        id: "pkg_wr",
        customParameters: { canal: "web" },
      }),
    );
    store.packages.set(
      "pkg_misiil",
      packageFixture({
        id: "pkg_misiil",
        receiptNumber: "WHR9988",
        packageNumber: "WHR9988P1",
        customParameters: {
          referencia: "Cajas",
          receiptCustomParameters: { nota: "Muelle 2" },
        },
      }),
    );

    const all = await client.packages.list();
    expect(all.data.map((pkg) => pkg.customParameters)).toEqual([
      { canal: "web" },
      {
        referencia: "Cajas",
        receiptCustomParameters: { nota: "Muelle 2" },
      },
    ]);

    const misiil = await client.packages.listFromMisiil();
    expect(misiil.source).toBe("misiil");
    expect(misiil.data).toHaveLength(1);
    expect(misiil.data[0]?.id).toBe("pkg_misiil");
    expect(misiil.data[0]?.customParameters).toEqual({
      referencia: "Cajas",
      receiptCustomParameters: { nota: "Muelle 2" },
    });
  });

  it("codifica el id al leer o actualizar customParameters", async () => {
    const { client, store, calls } = clientWithStore();
    store.packages.set(
      "pkg 1",
      packageFixture({
        id: "pkg 1",
        customParameters: { color: "azul" },
      }),
    );

    const retrieved = await client.packages.retrieve("pkg 1");
    expect(retrieved.customParameters).toEqual({ color: "azul" });

    const updated = await client.packages.update("pkg 1", {
      customParameters: { color: "verde" },
    });
    expect(updated.customParameters).toEqual({ color: "verde" });
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "GET /org-api/v1/packages/pkg%201",
      "PATCH /org-api/v1/packages/pkg%201",
    ]);
  });

  it("traduce el 400 cuando faltan campos personalizados obligatorios", async () => {
    const client = new Traky({
      apiKey: "trk_test",
      fetch: async () =>
        jsonResponse(
          {
            statusCode: 400,
            message: ["Falta el campo personalizado referencia"],
            error: "Bad Request",
          },
          400,
        ),
    });

    await expect(
      client.packages.create({
        registrationDate: "2026-10-27T00:00:00.000Z",
        itemStatusId: "st_1",
        locationId: "loc_1",
        customParameters: { color: "azul" },
      }),
    ).rejects.toMatchObject({
      name: "TrakyApiError",
      status: 400,
      message: "Falta el campo personalizado referencia",
    });
  });

  it("cancela retrieve y update de customParameters con AbortSignal", async () => {
    const client = new Traky({
      apiKey: "trk_test",
      fetch: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const error = new Error("The operation was aborted");
            error.name = "AbortError";
            reject(error);
          });
        }),
    });

    const retrieve = new AbortController();
    const pendingRetrieve = client.packages.retrieve("pkg_1", retrieve.signal);
    retrieve.abort();
    await expect(pendingRetrieve).rejects.toThrow(/No se pudo contactar|superó/);

    const update = new AbortController();
    const pendingUpdate = client.packages.update(
      "pkg_1",
      { customParameters: { color: "azul" } },
      update.signal,
    );
    update.abort();
    await expect(pendingUpdate).rejects.toThrow(/No se pudo contactar|superó/);
  });
});
