import { ApiResponse } from "@/lib/http/api-response";
import { withErrorHandling } from "@/middleware/with-error-handling";
import { ProductCatalogService } from "@/services/product-catalog.service";

const catalogService = new ProductCatalogService();

export const GET = withErrorHandling(() => {
  return catalogService.listCategories().then((categories) => ApiResponse.success(categories));
});
