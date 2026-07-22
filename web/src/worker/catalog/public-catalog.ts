import catalogJson from "../../../content/catalog.v1.json";

import { parseCatalog, type CatalogResponse } from "../../shared/catalog";

const publicCatalog = parseCatalog(catalogJson);

export function loadPublicCatalog(): CatalogResponse {
  return publicCatalog;
}
