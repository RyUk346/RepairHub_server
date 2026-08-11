export type TPaginationQuery = {
  page?: string | number;
  limit?: string | number;
  sortBy?: string;
  sortOrder?: string;
};

export type TPaginationOptions = {
  page: number;
  limit: number;
  skip: number;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
};

export const paginationFields = ['page', 'limit', 'sortBy', 'sortOrder'] as const;

/** Normalises ?page &?limit &?sortBy &?sortOrder into safe Prisma arguments. */
export const calculatePagination = (
  query: TPaginationQuery,
  defaultSortBy = 'createdAt',
): TPaginationOptions => {
  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 100);
  const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';

  return {
    page,
    limit,
    skip: (page - 1) * limit,
    sortBy: query.sortBy?.trim() || defaultSortBy,
    sortOrder,
  };
};

export const buildMeta = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit) || 0,
});
