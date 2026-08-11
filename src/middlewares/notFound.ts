import { Request, Response } from 'express';
import httpStatus from 'http-status';

export const notFound = (req: Request, res: Response): void => {
  res.status(httpStatus.NOT_FOUND).json({
    success: false,
    message: 'Route not found',
    error: `Cannot ${req.method} ${req.originalUrl}`,
  });
};

export default notFound;
