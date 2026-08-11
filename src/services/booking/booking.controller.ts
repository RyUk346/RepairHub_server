import { Request, Response } from 'express';
import httpStatus from 'http-status';
import { catchAsync } from '../../lib/catchAsync';
import { paginationFields } from '../../lib/pagination';
import { pick } from '../../lib/pick';
import { sendResponse } from '../../lib/sendResponse';
import { BookingService } from './booking.service';

const FILTER_FIELDS = [
  'searchTerm',
  'status',
  'urgency',
  'serviceId',
  'providerId',
  'customerId',
  'fromDate',
  'toDate',
];

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await BookingService.create(req.body, req.user!.userId);
  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: 'Booking request created successfully',
    data: result,
  });
});

const getAll = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query as Record<string, unknown>, FILTER_FIELDS);
  const options = pick(req.query as Record<string, unknown>, [...paginationFields]);
  const result = await BookingService.getAll(filters, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Bookings retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getMyBookings = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query as Record<string, unknown>, FILTER_FIELDS);
  const options = pick(req.query as Record<string, unknown>, [...paginationFields]);
  const result = await BookingService.getMyBookings(req.user!.userId, req.user!.role, filters, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Your bookings retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const result = await BookingService.getById(req.params.id, req.user!.userId, req.user!.role);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Booking retrieved successfully',
    data: result,
  });
});

const update = catchAsync(async (req: Request, res: Response) => {
  const result = await BookingService.update(req.params.id, req.body, req.user!.userId, req.user!.role);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Booking updated successfully',
    data: result,
  });
});

const updateStatus = catchAsync(async (req: Request, res: Response) => {
  const result = await BookingService.updateStatus(
    req.params.id,
    req.body?.status,
    req.user!.userId,
    req.user!.role,
  );
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `Booking status updated to ${result.status}`,
    data: result,
  });
});

const remove = catchAsync(async (req: Request, res: Response) => {
  const result = await BookingService.softDelete(req.params.id, req.user!.userId, req.user!.role);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Booking deleted successfully',
    data: result,
  });
});

export const BookingController = { create, getAll, getMyBookings, getById, update, updateStatus, remove };
