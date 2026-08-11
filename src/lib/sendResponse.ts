import { Response } from 'express';

export type TMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type TResponse<T> = {
  statusCode: number;
  success: boolean;
  message: string;
  meta?: TMeta;
  data: T;
};

/** Single place that shapes every successful API response. */
export const sendResponse = <T>(res: Response, payload: TResponse<T>): void => {
  const body: Record<string, unknown> = {
    success: payload.success,
    message: payload.message,
  };
  if (payload.meta) body.meta = payload.meta;
  body.data = payload.data;

  res.status(payload.statusCode).json(body);
};

export default sendResponse;
