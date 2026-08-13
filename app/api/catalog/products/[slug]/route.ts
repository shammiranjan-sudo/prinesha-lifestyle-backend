import type { NextRequest } from "next/server";
import { ApiResponse } from "@/lib/http/api-response";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { ProductCatalogService } from "@/services/product-catalog.service";
import {
  productCatalogDetailQuerySchema,
  productCatalogSlugParamSchema,
} from "@/validators/product-catalog.validators";
import { validate, validateQuery } from "@/validators/validate";

const catalogService = new ProductCatalogService();

export const GET = withErrorHandling((request: NextRequest) => {
  const slug = request.nextUrl.pathname.split("/").slice(-1)[0];
  const validatedSlug = validate(productCatalogSlugParamSchema, slug);
  const query = validateQuery(productCatalogDetailQuerySchema, request.nextUrl.searchParams);

  return catalogService.getProductDetails(validatedSlug, query).then((product) => ApiResponse.success(product));
});
