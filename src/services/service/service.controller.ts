import { Request, Response } from 'express';
import httpStatus from 'http-status';
import { catchAsync } from '../../lib/catchAsync';
import { paginationFields } from '../../lib/pagination';
import { pick } from '../../lib/pick';
import { sendResponse } from '../../lib/sendResponse';
import { ServiceService } from './service.service';

const FILTER_FIELDS = [
  'searchTerm',
  'categoryId',
  'categorySlug',
  'providerId',
  'status',
  'minPrice',
  'maxPrice',
];

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await ServiceService.create(req.body, req.user!.userId);
  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: 'Service created successfully',
    data: result,
  });
});

const getAll = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query as Record<string, unknown>, FILTER_FIELDS);
  const options = pick(req.query as Record<string, unknown>, [...paginationFields]);
  const result = await ServiceService.getAll(filters, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Services retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getMyServices = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query as Record<string, unknown>, [...paginationFields]);
  const result = await ServiceService.getMyServices(req.user!.userId, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Your services retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const result = await ServiceService.getById(req.params.id);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Service retrieved successfully',
    data: result,
  });
});

const update = catchAsync(async (req: Request, res: Response) => {
  const result = await ServiceService.update(req.params.id, req.body, req.user!.userId, req.user!.role);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Service updated successfully',
    data: result,
  });
});

const remove = catchAsync(async (req: Request, res: Response) => {
  const result = await ServiceService.softDelete(req.params.id, req.user!.userId, req.user!.role);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Service deleted successfully',
    data: result,
  });
});

export const ServiceController = { create, getAll, getMyServices, getById, update, remove };
