import { TrakyHttp } from "./http.js";
import { ContactsResource } from "./resources/contacts.js";
import { CustomersResource } from "./resources/customers.js";
import { OrganizationResource } from "./resources/organization.js";
import { OfficesResource } from "./resources/offices.js";
import { PackagesResource } from "./resources/packages.js";
import { ReceiptsResource } from "./resources/receipts.js";
import { StatusesResource } from "./resources/statuses.js";
import { WarehousesResource } from "./resources/warehouses.js";
import type { TrakyClientOptions } from "./types.js";

/**
 * Cliente de la API de organización (`/org-api/v1`).
 *
 * ```ts
 * const traky = new Traky({ apiKey: process.env.TRAKY_API_KEY! });
 * const org = await traky.organization.retrieve();
 * ```
 */
export class Traky {
  /** Organización dueña de la API key. */
  readonly organization: OrganizationResource;
  /** Estados de paquete, envío, otro y flota. */
  readonly statuses: StatusesResource;
  /** Offices. `type` es `office` o `warehouse`. */
  readonly offices: OfficesResource;
  /** Bodegas. Atajo de `offices.list({ type: "warehouse" })`. */
  readonly warehouses: WarehousesResource;
  /** Paquetes de la organización. */
  readonly packages: PackagesResource;
  /** Recibos: grupos de paquetes con el mismo código. */
  readonly receipts: ReceiptsResource;
  /** Clientes con portal. Alta y actualización. Sin borrado. */
  readonly customers: CustomersResource;
  /** Contactos comerciales. El rol se envía en `ContactWrite.types`. */
  readonly contacts: ContactsResource;

  readonly #http: TrakyHttp;

  /**
   * @param options - `apiKey` con prefijo `trk_`. `environment` elige producción o desarrollo. `baseUrl` pisa esa URL.
   */
  constructor(options: TrakyClientOptions) {
    this.#http = new TrakyHttp(options);
    this.organization = new OrganizationResource(this.#http);
    this.statuses = new StatusesResource(this.#http);
    this.offices = new OfficesResource(this.#http);
    this.warehouses = new WarehousesResource(this.#http);
    this.packages = new PackagesResource(this.#http);
    this.receipts = new ReceiptsResource(this.#http);
    this.customers = new CustomersResource(this.#http);
    this.contacts = new ContactsResource(this.#http);
  }
}
