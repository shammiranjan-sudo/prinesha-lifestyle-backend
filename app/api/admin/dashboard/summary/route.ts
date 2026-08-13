import { ROLES } from '@/constants';
import { ApiResponse } from '@/lib/http/api-response';
import { withErrorHandling } from '@/middleware/with-error-handling';
import { withRoleGuard } from '@/lib/auth/rbac';
import { DashboardService } from '@/services/dashboard.service';
import type { NextRequest } from 'next/server';

const dashboardService = new DashboardService();

export const GET = withErrorHandling(
  withRoleGuard(ROLES.ADMIN, async (_request: NextRequest, _context: unknown, user) => {
    const summary = await dashboardService.getSummary(user);
    return ApiResponse.success(summary);
  })
);
