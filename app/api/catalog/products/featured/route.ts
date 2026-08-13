import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { ProductCatalogService } from "@/services/product-catalog.service";
import { productCatalogListQuerySchema } from "@/validators/product-catalog.validators";
import { validateQuery } from "@/validators/validate";

const catalogService = new ProductCatalogService();

export const GET = withErrorHandling((request: NextRequest) => {
  const query = validateQuery(productCatalogListQuerySchema, request.nextUrl.searchParams);
  return catalogService.listFeaturedProducts(query).then((result) =>
    ApiResponse.success(result.items, { status: 200, meta: { ...result.meta } }),
  );
});
