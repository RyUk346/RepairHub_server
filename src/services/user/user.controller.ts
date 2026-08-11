import { Request, Response } from 'express';
import httpStatus from 'http-status';
import { catchAsync } from '../../lib/catchAsync';
import { paginationFields } from '../../lib/pagination';
import { pick } from '../../lib/pick';
import { sendResponse } from '../../lib/sendResponse';
import { UserService } from './user.service';

const FILTER_FIELDS = ['searchTerm', 'role', 'status'];

const getAll = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query as Record<string, unknown>, FILTER_FIELDS);
  const options = pick(req.query as Record<string, unknown>, [...paginationFields]);
  const result = await UserService.getAll(filters, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Users retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const result = await UserService.getById(req.params.id, req.user!.userId, req.user!.role);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'User retrieved successfully',
    data: result,
  });
});

const update = catchAsync(async (req: Request, res: Response) => {
  const result = await UserService.update(req.params.id, req.body, req.user!.userId, req.user!.role);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'User updated successfully',
    data: result,
  });
});

const remove = catchAsync(async (req: Request, res: Response) => {
  const result = await UserService.softDelete(req.params.id);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'User deleted successfully',
    data: result,
  });
});

export const UserController = { getAll, getById, update, remove };
