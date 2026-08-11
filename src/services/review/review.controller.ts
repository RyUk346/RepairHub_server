import { Request, Response } from 'express';
import httpStatus from 'http-status';
import { catchAsync } from '../../lib/catchAsync';
import { paginationFields } from '../../lib/pagination';
import { pick } from '../../lib/pick';
import { sendResponse } from '../../lib/sendResponse';
import { ReviewService } from './review.service';

const FILTER_FIELDS = ['searchTerm', 'serviceId', 'providerId', 'customerId', 'rating', 'minRating'];

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await ReviewService.create(req.body, req.user!.userId);
  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: 'Review submitted successfully',
    data: result,
  });
});

const getAll = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query as Record<string, unknown>, FILTER_FIELDS);
  const options = pick(req.query as Record<string, unknown>, [...paginationFields]);
  const result = await ReviewService.getAll(filters, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Reviews retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const result = await ReviewService.getById(req.params.id);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Review retrieved successfully',
    data: result,
  });
});

const update = catchAsync(async (req: Request, res: Response) => {
  const result = await ReviewService.update(req.params.id, req.body, req.user!.userId, req.user!.role);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Review updated successfully',
    data: result,
  });
});

const remove = catchAsync(async (req: Request, res: Response) => {
  const result = await ReviewService.softDelete(req.params.id, req.user!.userId, req.user!.role);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Review deleted successfully',
    data: result,
  });
});

export const ReviewController = { create, getAll, getById, update, remove };
