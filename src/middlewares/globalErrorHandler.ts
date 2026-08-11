import { Prisma } from '@prisma/client';
import { ErrorRequestHandler } from 'express';
import httpStatus from 'http-status';
import { JsonWebTokenError, TokenExpiredError } from 'jsonwebtoken';
import { ApiError } from '../lib/ApiError';
import { config } from '../lib/config';

type TErrorSource = { path: string; message: string };

/** Translates every thrown error into the project's standard response shape. */
export const globalErrorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  let statusCode: number = httpStatus.INTERNAL_SERVER_ERROR;
  let message = 'Something went wrong';
  let errorSources: TErrorSource[] = [];

  if (error instanceof ApiError) {
    statusCode = error.statusCode;
    message = error.message;
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      statusCode = httpStatus.CONFLICT;
      const target = (error.meta?.target as string[] | undefined)?.join(', ') ?? 'field';
      message = `Duplicate value: ${target} already exists`;
      errorSources = [{ path: target, message }];
    } else if (error.code === 'P2025') {
      statusCode = httpStatus.NOT_FOUND;
      message = 'The requested record was not found';
    } else if (error.code === 'P2003') {
      statusCode = httpStatus.BAD_REQUEST;
      message = 'Related record does not exist (foreign key constraint failed)';
    } else {
      statusCode = httpStatus.BAD_REQUEST;
      message = error.message.split('\n').pop() ?? message;
    }
  } else if (error instanceof Prisma.PrismaClientValidationError) {
    statusCode = httpStatus.BAD_REQUEST;
    message = 'Invalid data supplied to the database query';
  } else if (error instanceof TokenExpiredError) {
    statusCode = httpStatus.UNAUTHORIZED;
    message = 'Session expired, please log in again';
  } else if (error instanceof JsonWebTokenError) {
    statusCode = httpStatus.UNAUTHORIZED;
    message = 'Invalid authentication token';
  } else if (error instanceof Error) {
    message = error.message;
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(errorSources.length ? { errorSources } : {}),
    ...(config.env === 'development' && error instanceof Error ? { stack: error.stack } : {}),
  });
};

export default globalErrorHandler;
