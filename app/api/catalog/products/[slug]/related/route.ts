import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { ProductCatalogService } from "@/services/product-catalog.service";
import {
  productCatalogRelatedQuerySchema,
  productCatalogSlugParamSchema,
} from "@/validators/product-catalog.validators";
import { validate, validateQuery } from "@/validators/validate";

const catalogService = new ProductCatalogService();

export const GET = withErrorHandling((request: NextRequest) => {
  const slug = request.nextUrl.pathname.split("/").slice(-2)[0];
  const validatedSlug = validate(productCatalogSlugParamSchema, slug);
  const query = validateQuery(productCatalogRelatedQuerySchema, request.nextUrl.searchParams);

  return catalogService.listRelatedProducts(validatedSlug, query).then((result) =>
    ApiResponse.success(result.items, { status: 200, meta: { ...result.meta } }),
  );
});
