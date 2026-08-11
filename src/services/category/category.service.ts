import { Prisma } from '@prisma/client';
import httpStatus from 'http-status';
import { buildMeta, calculatePagination, TPaginationQuery } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { assert, requireFields } from '../../lib/validate';

export type TCategoryPayload = {
  name: string;
  description?: string;
  icon?: string;
  imageUrl?: string;
};

export type TCategoryFilters = { searchTerm?: string };

const slugify = (value: string): string =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');

const buildWhere = (filters: TCategoryFilters): Prisma.ServiceCategoryWhereInput => {
  const conditions: Prisma.ServiceCategoryWhereInput[] = [{ isDeleted: false }];

  if (filters.searchTerm) {
    conditions.push({
      OR: [
        { name: { contains: filters.searchTerm, mode: 'insensitive' } },
        { description: { contains: filters.searchTerm, mode: 'insensitive' } },
      ],
    });
  }

  return { AND: conditions };
};

const create = async (payload: TCategoryPayload) => {
  requireFields(payload as unknown as Record<string, unknown>, ['name']);

  const slug = slugify(payload.name);
  const existing = await prisma.serviceCategory.findFirst({
    where: { OR: [{ name: payload.name.trim() }, { slug }] },
  });
  assert(!existing, 'A category with this name already exists', httpStatus.CONFLICT);

  return prisma.serviceCategory.create({
    data: {
      name: payload.name.trim(),
      slug,
      description: payload.description,
      icon: payload.icon,
      imageUrl: payload.imageUrl,
    },
  });
};

const getAll = async (filters: TCategoryFilters, query: TPaginationQuery) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(query, 'name');
  const where = buildWhere(filters);

  const [data, total] = await Promise.all([
    prisma.serviceCategory.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: { _count: { select: { services: { where: { isDeleted: false } } } } },
    }),
    prisma.serviceCategory.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

const getById = async (id: string) => {
  const category = await prisma.serviceCategory.findFirst({
    where: { id, isDeleted: false },
    include: { _count: { select: { services: { where: { isDeleted: false } } } } },
  });
  assert(category, 'Category not found', httpStatus.NOT_FOUND);
  return category;
};

const update = async (id: string, payload: Partial<TCategoryPayload>) => {
  await getById(id);

  const data: Prisma.ServiceCategoryUpdateInput = {
    description: payload.description,
    icon: payload.icon,
    imageUrl: payload.imageUrl,
  };

  if (payload.name) {
    const slug = slugify(payload.name);
    const clash = await prisma.serviceCategory.findFirst({
      where: { id: { not: id }, OR: [{ name: payload.name.trim() }, { slug }] },
    });
    assert(!clash, 'A category with this name already exists', httpStatus.CONFLICT);
    data.name = payload.name.trim();
    data.slug = slug;
  }

  return prisma.serviceCategory.update({ where: { id }, data });
};

/** Soft delete cascades to the services inside the category. */
const softDelete = async (id: string) => {
  await getById(id);

  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.service.updateMany({ where: { categoryId: id }, data: { isDeleted: true } });
    return tx.serviceCategory.update({ where: { id }, data: { isDeleted: true } });
  });
};

export const CategoryService = { create, getAll, getById, update, softDelete };
